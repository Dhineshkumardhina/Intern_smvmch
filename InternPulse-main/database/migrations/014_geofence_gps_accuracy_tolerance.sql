-- =============================================================================
-- Migration 014: GPS Accuracy-Aware Geofence Tolerance (Capped at 50m)
-- =============================================================================
-- Indoor hospital / Wi-Fi / mobile GPS fixes typically have 15m-50m horizontal
-- uncertainty. Without accounting for reported GPS accuracy (p_accuracy_meters),
-- a student standing inside the campus boundary can be falsely flagged as
-- OUTSIDE_GEOFENCE due to normal GPS jitter.
--
-- This migration applies a conservative, capped accuracy tolerance:
--   effective_radius = geofence_radius_meters + LEAST(GREATEST(accuracy, 0), 50)
-- so genuine indoor GPS drift does not falsely reject inside students, while
-- coarse/spoofed fixes far away remain strictly OUTSIDE_GEOFENCE.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.start_internship_session(
    p_latitude DOUBLE PRECISION,
    p_longitude DOUBLE PRECISION,
    p_accuracy_meters DOUBLE PRECISION DEFAULT 15.0,
    p_gps_available BOOLEAN DEFAULT true,
    p_permission_granted BOOLEAN DEFAULT true,
    p_is_mock_location BOOLEAN DEFAULT false,
    p_connectivity_status TEXT DEFAULT 'WIFI',
    p_duration_minutes INT DEFAULT 480,
    p_failure_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_today DATE := (v_now AT TIME ZONE 'Asia/Kolkata')::DATE;
    v_profile RECORD;
    v_assignment RECORD;
    v_existing RECORD;
    v_geofence JSONB;
    v_loc_id UUID;
    v_loc_name TEXT;
    v_target_lat DOUBLE PRECISION;
    v_target_lng DOUBLE PRECISION;
    v_radius DOUBLE PRECISION := 150.0;
    v_accuracy_buffer DOUBLE PRECISION := 0.0;
    v_effective_radius DOUBLE PRECISION := 150.0;
    v_mon_start TIME := '08:00:00'::TIME;
    v_mon_end TIME := '18:00:00'::TIME;
    v_distance DOUBLE PRECISION := NULL;
    v_dlat DOUBLE PRECISION;
    v_dlon DOUBLE PRECISION;
    v_a DOUBLE PRECISION;
    v_session public.attendance_sessions;
    v_duration INT;
    v_lead_minutes INT;
    v_usable_minutes INT;
    v_stratum_minutes DOUBLE PRECISION;
    v_min_gap_minutes DOUBLE PRECISION;
    v_window_minutes INT;
    v_prev_end DOUBLE PRECISION := 0;
    v_stratum_start DOUBLE PRECISION;
    v_earliest DOUBLE PRECISION;
    v_latest DOUBLE PRECISION;
    v_chosen_start DOUBLE PRECISION;
    v_sched_ts TIMESTAMPTZ;
    v_end_ts TIMESTAMPTZ;
    v_i INT;
    v_checks JSONB;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'UNAUTHORIZED: Authentication required to start internship session.';
    END IF;

    SELECT id, role, full_name, department_code, institution_id, mentor_id, is_active
    INTO v_profile
    FROM public.profiles
    WHERE id = v_uid
    LIMIT 1;

    IF NOT FOUND OR NOT v_profile.is_active THEN
        RAISE EXCEPTION 'FORBIDDEN: Active institutional profile is required.';
    END IF;

    SELECT id, session_status, session_date, started_at, ended_at
    INTO v_existing
    FROM public.attendance_sessions
    WHERE student_id = v_uid
      AND (session_status = 'ACTIVE' OR session_date = v_today)
    ORDER BY (session_status = 'ACTIVE') DESC, created_at DESC
    LIMIT 1;

    IF FOUND THEN
        IF v_existing.session_status = 'ACTIVE' THEN
            RAISE EXCEPTION 'ACTIVE_SESSION_EXISTS: An active internship session is already running.';
        ELSIF v_existing.session_status = 'COMPLETED' AND v_existing.session_date = v_today THEN
            RAISE EXCEPTION 'SESSION_ALREADY_COMPLETED: Today''s internship session is already completed and cannot be restarted.';
        END IF;
    END IF;

    v_geofence := public.get_student_geofence(v_uid);
    v_loc_id := COALESCE((v_geofence->>'id')::UUID, 'c0000000-0000-0000-0000-000000000099'::uuid);
    v_loc_name := COALESCE(v_geofence->>'location_name', 'Sri Manakula Vinayagar Medical College and Hospital (SMVMCH)');
    v_target_lat := COALESCE((v_geofence->>'latitude')::DOUBLE PRECISION, 11.9213856);
    v_target_lng := COALESCE((v_geofence->>'longitude')::DOUBLE PRECISION, 79.6282350);
    v_radius := COALESCE((v_geofence->>'geofence_radius_meters')::DOUBLE PRECISION, 150.0);
    v_accuracy_buffer := LEAST(GREATEST(COALESCE(p_accuracy_meters, 0.0), 0.0), 50.0);
    v_effective_radius := v_radius + v_accuracy_buffer;
    v_mon_start := COALESCE((v_geofence->>'monitoring_start_time')::TIME, '08:00:00'::TIME);
    v_mon_end := COALESCE((v_geofence->>'monitoring_end_time')::TIME, '18:00:00'::TIME);

    SELECT id, location_id
    INTO v_assignment
    FROM public.internship_assignments
    WHERE student_id = v_uid AND status = 'active'
    ORDER BY created_at DESC
    LIMIT 1;

    IF NOT COALESCE(p_permission_granted, false) THEN
        INSERT INTO public.location_verifications (
            assignment_id, student_id, location_id, event_type,
            requested_at, responded_at, is_within_geofence, is_mock_location,
            status, verification_result, connectivity_status, remarks, verified_at
        ) VALUES (
            v_assignment.id, v_uid, v_loc_id,
            'session_start_denied', v_now, v_now, NULL, false,
            'pending', 'PERMISSION_DENIED', COALESCE(p_connectivity_status, 'WIFI'),
            COALESCE(p_failure_reason, 'Location permission denied when attempting to start session.'), v_now
        );
        PERFORM public._notify_student_supervisors(
            v_uid, v_profile.institution_id, 'permission_denied', 'TECHNICAL_FAILURE',
            'Session Start Permission Denied: ' || v_profile.full_name,
            v_profile.full_name || ' attempted to start a session without location permission.',
            jsonb_build_object('result_state', 'PERMISSION_DENIED')
        );
        RETURN jsonb_build_object(
            'started', false,
            'rejected', true,
            'error_code', 'PERMISSION_DENIED',
            'message', 'PERMISSION_DENIED: Grant location permission and enable GPS to start your internship session.'
        );
    END IF;

    IF COALESCE(p_is_mock_location, false) THEN
        INSERT INTO public.location_verifications (
            assignment_id, student_id, location_id, event_type,
            requested_at, responded_at, is_within_geofence, is_mock_location,
            status, verification_result, connectivity_status, remarks, verified_at
        ) VALUES (
            v_assignment.id, v_uid, v_loc_id,
            'session_start_denied', v_now, v_now, NULL, true,
            'spoof_detected', 'GPS_UNAVAILABLE', COALESCE(p_connectivity_status, 'WIFI'),
            'Mock GPS provider rejected at session start.', v_now
        );
        RETURN jsonb_build_object(
            'started', false,
            'rejected', true,
            'error_code', 'MOCK_LOCATION_DETECTED',
            'message', 'MOCK_LOCATION_DETECTED: Physical device GPS is required to start your internship session.'
        );
    END IF;

    IF NOT COALESCE(p_gps_available, false) OR p_latitude IS NULL OR p_longitude IS NULL THEN
        INSERT INTO public.location_verifications (
            assignment_id, student_id, location_id, event_type,
            requested_at, responded_at, is_within_geofence, is_mock_location,
            status, verification_result, connectivity_status, remarks, verified_at
        ) VALUES (
            v_assignment.id, v_uid, v_loc_id,
            'session_start_denied', v_now, v_now, NULL, false,
            'pending', 'GPS_UNAVAILABLE', COALESCE(p_connectivity_status, 'WIFI'),
            COALESCE(p_failure_reason, 'GPS unavailable when attempting to start session.'), v_now
        );
        PERFORM public._notify_student_supervisors(
            v_uid, v_profile.institution_id, 'gps_disabled', 'TECHNICAL_FAILURE',
            'Session Start GPS Unavailable: ' || v_profile.full_name,
            v_profile.full_name || ' attempted to start a session with GPS disabled or unavailable.',
            jsonb_build_object('result_state', 'GPS_UNAVAILABLE')
        );
        RETURN jsonb_build_object(
            'started', false,
            'rejected', true,
            'error_code', 'GPS_UNAVAILABLE',
            'message', 'GPS_UNAVAILABLE: Enable GPS/Location services to start your internship session.'
        );
    END IF;

    v_dlat := radians(p_latitude - v_target_lat);
    v_dlon := radians(p_longitude - v_target_lng);
    v_a := sin(v_dlat / 2)^2 + cos(radians(v_target_lat)) * cos(radians(p_latitude)) * sin(v_dlon / 2)^2;
    v_distance := ROUND((6371000.0 * 2.0 * atan2(sqrt(LEAST(1.0, v_a)), sqrt(GREATEST(0.0, 1.0 - v_a))))::numeric, 2)::DOUBLE PRECISION;

    IF v_distance > v_effective_radius THEN
        INSERT INTO public.location_verifications (
            assignment_id, student_id, location_id, event_type,
            requested_at, responded_at, captured_latitude, captured_longitude,
            accuracy_meters, distance_to_center_meters, geofence_radius_meters,
            is_within_geofence, is_mock_location, status, verification_result,
            connectivity_status, remarks, verified_at
        ) VALUES (
            v_assignment.id, v_uid, v_loc_id,
            'session_start_denied', v_now, v_now, p_latitude, p_longitude,
            p_accuracy_meters, v_distance, v_radius,
            false, false, 'out_of_bounds', 'OUTSIDE_GEOFENCE',
            COALESCE(p_connectivity_status, 'WIFI'),
            'Start session blocked: ' || ROUND(v_distance)::TEXT || 'm from ' || v_loc_name || ' (limit ' || ROUND(v_radius)::TEXT || 'm, GPS ±' || ROUND(COALESCE(p_accuracy_meters, 0))::TEXT || 'm).',
            v_now
        );
        PERFORM public._notify_student_supervisors(
            v_uid, v_profile.institution_id, 'outside_geofence_start_attempt', 'VIOLATION',
            'Out-of-Bounds Start Blocked: ' || v_profile.full_name,
            v_profile.full_name || ' tried starting an internship session ' || ROUND(v_distance)::TEXT || 'm away from ' || v_loc_name || ' (allowed radius: ' || ROUND(v_radius)::TEXT || 'm).',
            jsonb_build_object('distance_meters', v_distance, 'radius_meters', v_radius, 'accuracy_meters', p_accuracy_meters, 'location_name', v_loc_name, 'result_state', 'OUTSIDE_GEOFENCE')
        );
        RETURN jsonb_build_object(
            'started', false,
            'rejected', true,
            'error_code', 'OUTSIDE_GEOFENCE',
            'distance_meters', v_distance,
            'radius_meters', v_radius,
            'accuracy_meters', p_accuracy_meters,
            'geofence', v_geofence,
            'message', 'OUTSIDE_GEOFENCE: You must be inside ' || v_loc_name || ' (' || ROUND(v_radius)::INT || ' m radius) to start a session. Current distance: ' || ROUND(v_distance)::INT || ' m (GPS ±' || ROUND(COALESCE(p_accuracy_meters, 0))::INT || ' m).'
        );
    END IF;

    INSERT INTO public.attendance_sessions (
        institution_id, assignment_id, student_id, student_name, department_code,
        session_date, check_in_at, started_at, scheduled_start_time, scheduled_end_time,
        check_in_location_id, location_name, status, session_status, is_verified,
        geofence_status, check_in_distance_meters, start_distance_meters,
        checks_total, checks_completed, checks_passed, checks_outside, checks_failed, checks_missed,
        created_by, updated_by
    ) VALUES (
        COALESCE(v_profile.institution_id, 'a0000000-0000-0000-0000-000000000001'::uuid),
        v_assignment.id,
        v_uid,
        v_profile.full_name,
        COALESCE(v_profile.department_code, 'ALLIED'),
        v_today,
        v_now,
        v_now,
        v_mon_start,
        v_mon_end,
        v_loc_id,
        v_loc_name,
        'present',
        'ACTIVE',
        true,
        'verified',
        v_distance,
        v_distance,
        3, 0, 0, 0, 0, 0,
        v_uid, v_uid
    )
    RETURNING * INTO v_session;

    INSERT INTO public.location_verifications (
        session_id, assignment_id, student_id, location_id, event_type,
        requested_at, responded_at, captured_latitude, captured_longitude,
        accuracy_meters, distance_to_center_meters, geofence_radius_meters,
        is_within_geofence, is_mock_location, status, verification_result,
        connectivity_status, remarks, verified_at
    ) VALUES (
        v_session.id, v_assignment.id, v_uid,
        v_loc_id,
        'session_start', v_now, v_now, p_latitude, p_longitude,
        p_accuracy_meters, v_distance, v_radius,
        true, false, 'verified', 'WITHIN_GEOFENCE',
        COALESCE(p_connectivity_status, 'WIFI'),
        'Internship session started inside ' || v_loc_name || ' (' || ROUND(v_distance)::TEXT || 'm, GPS ±' || ROUND(COALESCE(p_accuracy_meters, 0))::TEXT || 'm).',
        v_now
    );

    DELETE FROM public.verification_schedules
    WHERE student_id = v_uid AND target_date = v_today AND completed_at IS NULL;

    v_duration := GREATEST(45, LEAST(COALESCE(p_duration_minutes, 480), 720));
    v_window_minutes := CASE WHEN v_duration >= 120 THEN 15 ELSE 10 END;
    v_lead_minutes := GREATEST(3, LEAST(15, FLOOR(v_duration * 0.04)::INT));
    v_usable_minutes := GREATEST(30, v_duration - v_lead_minutes - v_window_minutes);
    v_stratum_minutes := v_usable_minutes::DOUBLE PRECISION / 3.0;
    v_min_gap_minutes := GREATEST(5.0, LEAST(25.0, v_stratum_minutes * 0.30));
    v_prev_end := v_lead_minutes::DOUBLE PRECISION;

    FOR v_i IN 1..3 LOOP
        v_stratum_start := v_lead_minutes::DOUBLE PRECISION + ((v_i - 1) * v_stratum_minutes);
        v_earliest := CASE WHEN v_i = 1 THEN v_stratum_start ELSE GREATEST(v_stratum_start, v_prev_end + v_min_gap_minutes) END;
        v_latest := LEAST(v_lead_minutes::DOUBLE PRECISION + (v_i * v_stratum_minutes) - v_window_minutes, (v_duration - v_window_minutes)::DOUBLE PRECISION);
        IF v_latest < v_earliest THEN
            v_latest := v_earliest;
        END IF;

        v_chosen_start := v_earliest + (random() * GREATEST(0.0, v_latest - v_earliest));
        v_prev_end := v_chosen_start + v_window_minutes;

        v_sched_ts := v_now + (FLOOR(v_chosen_start * 60)::INT || ' seconds')::INTERVAL + (FLOOR(random() * 45)::INT || ' seconds')::INTERVAL;
        v_end_ts := v_sched_ts + (v_window_minutes || ' minutes')::INTERVAL;

        INSERT INTO public.verification_schedules (
            id, session_id, assignment_id, student_id, target_date, check_index,
            scheduled_for, window_start, window_end, status, created_by
        ) VALUES (
            gen_random_uuid(), v_session.id, v_assignment.id, v_uid, v_today, v_i,
            v_sched_ts, v_sched_ts, v_end_ts, 'SCHEDULED', v_uid
        );
    END LOOP;

    INSERT INTO public.audit_logs (
        institution_id, actor_id, actor_role, action, resource_type, resource_id,
        entity_type, entity_id, new_values, status
    ) VALUES (
        v_session.institution_id, v_uid::TEXT, v_profile.role, 'INTERNSHIP_SESSION_STARTED',
        'AttendanceSession', v_session.id::TEXT, 'AttendanceSession', v_session.id::TEXT,
        jsonb_build_object('started_at', v_now, 'distance_meters', v_distance, 'accuracy_meters', p_accuracy_meters, 'location_id', v_loc_id, 'location_name', v_loc_name, 'checks_scheduled', 3),
        'SUCCESS'
    );

    SELECT COALESCE(jsonb_agg(
        jsonb_build_object(
            'id', vs.id,
            'check_index', vs.check_index,
            'status', vs.status,
            'result_state', vs.result_state,
            'distance_meters', vs.distance_meters,
            'completed_at', vs.completed_at,
            'failure_reason', vs.failure_reason,
            'window_start', NULL,
            'window_end', NULL
        ) ORDER BY vs.check_index ASC
    ), '[]'::jsonb)
    INTO v_checks
    FROM public.verification_schedules vs
    WHERE vs.session_id = v_session.id;

    RETURN jsonb_build_object(
        'started', true,
        'session', jsonb_build_object(
            'id', v_session.id,
            'student_id', v_session.student_id,
            'session_date', v_session.session_date,
            'session_status', v_session.session_status,
            'started_at', v_session.started_at,
            'ended_at', v_session.ended_at,
            'start_distance_meters', v_session.start_distance_meters,
            'checks_total', 3,
            'checks_completed', 0
        ),
        'geofence', v_geofence,
        'checks', v_checks
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_geofence_check_result(
    p_schedule_id UUID,
    p_captured_latitude DOUBLE PRECISION,
    p_captured_longitude DOUBLE PRECISION,
    p_accuracy_meters DOUBLE PRECISION,
    p_timestamp TIMESTAMPTZ DEFAULT timezone('utc'::text, now()),
    p_gps_available BOOLEAN DEFAULT true,
    p_permission_granted BOOLEAN DEFAULT true,
    p_is_mock_location BOOLEAN DEFAULT false,
    p_connectivity_status TEXT DEFAULT 'WIFI',
    p_failure_reason TEXT DEFAULT NULL,
    p_network_unavailable BOOLEAN DEFAULT false
)
RETURNS JSONB AS $$
DECLARE
    v_caller UUID := auth.uid();
    v_sched RECORD;
    v_session RECORD;
    v_profile RECORD;
    v_geofence JSONB;
    v_loc_id UUID;
    v_loc_name TEXT;
    v_target_lat DOUBLE PRECISION;
    v_target_lng DOUBLE PRECISION;
    v_distance_meters DOUBLE PRECISION := NULL;
    v_radius_meters DOUBLE PRECISION := 150.0;
    v_accuracy_buffer DOUBLE PRECISION := 0.0;
    v_effective_radius DOUBLE PRECISION := 150.0;
    v_result_state TEXT;
    v_status TEXT;
    v_ver_status TEXT;
    v_message TEXT;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_dlat DOUBLE PRECISION;
    v_dlon DOUBLE PRECISION;
    v_a DOUBLE PRECISION;
    v_ver_id UUID;
BEGIN
    IF v_caller IS NULL THEN
        RAISE EXCEPTION 'UNAUTHORIZED: Authentication required.';
    END IF;

    SELECT * INTO v_sched FROM public.verification_schedules WHERE id = p_schedule_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'NOT_FOUND: Verification check schedule not found.';
    END IF;
    IF v_sched.student_id <> v_caller THEN
        RAISE EXCEPTION 'FORBIDDEN: Cannot submit verification check for another student.';
    END IF;

    IF v_sched.status = 'CANCELLED' THEN
        RAISE EXCEPTION 'SESSION_ENDED: Verification check was cancelled when the internship session ended.';
    END IF;

    IF v_sched.session_id IS NOT NULL THEN
        SELECT * INTO v_session FROM public.attendance_sessions WHERE id = v_sched.session_id;
        IF FOUND AND v_session.session_status <> 'ACTIVE' THEN
            RAISE EXCEPTION 'SESSION_ENDED: Cannot submit verification checks on a completed session.';
        END IF;
    END IF;

    IF v_sched.result_state IS NOT NULL AND v_sched.completed_at IS NOT NULL THEN
        RETURN jsonb_build_object(
            'id', v_sched.id,
            'session_id', v_sched.session_id,
            'check_index', v_sched.check_index,
            'result_state', v_sched.result_state,
            'distance_meters', v_sched.distance_meters,
            'idempotent_replay', true,
            'message', 'Check already finalized; duplicate submission ignored.'
        );
    END IF;

    SELECT id, full_name, institution_id INTO v_profile FROM public.profiles WHERE id = v_caller LIMIT 1;

    v_geofence := public.get_student_geofence(v_caller);
    v_loc_id := COALESCE((v_geofence->>'id')::UUID, 'c0000000-0000-0000-0000-000000000099'::uuid);
    v_loc_name := COALESCE(v_geofence->>'location_name', 'SMVMCH geofence');
    v_target_lat := COALESCE((v_geofence->>'latitude')::DOUBLE PRECISION, 11.9213856);
    v_target_lng := COALESCE((v_geofence->>'longitude')::DOUBLE PRECISION, 79.6282350);
    v_radius_meters := COALESCE((v_geofence->>'geofence_radius_meters')::DOUBLE PRECISION, 150.0);
    v_accuracy_buffer := LEAST(GREATEST(COALESCE(p_accuracy_meters, 0.0), 0.0), 50.0);
    v_effective_radius := v_radius_meters + v_accuracy_buffer;

    IF COALESCE(p_network_unavailable, false) OR UPPER(COALESCE(p_connectivity_status, 'WIFI')) = 'OFFLINE' THEN
        v_result_state := 'NETWORK_UNAVAILABLE';
        v_status := 'TECHNICAL_FAILURE';
        v_ver_status := 'pending';
        v_message := COALESCE(p_failure_reason, 'Network connection unavailable during check window.');
    ELSIF p_timestamp > (v_now + INTERVAL '60 seconds') THEN
        v_result_state := 'GPS_UNAVAILABLE';
        v_status := 'LOCATION_UNAVAILABLE';
        v_ver_status := 'pending';
        v_message := 'Future-dated GPS timestamp rejected.';
    ELSIF p_timestamp < (v_now - INTERVAL '15 minutes') THEN
        v_result_state := 'GPS_UNAVAILABLE';
        v_status := 'LOCATION_UNAVAILABLE';
        v_ver_status := 'pending';
        v_message := 'Stale GPS timestamp rejected (exceeded freshness window).';
    ELSIF COALESCE(p_is_mock_location, false) THEN
        v_result_state := 'GPS_UNAVAILABLE';
        v_status := 'LOCATION_UNAVAILABLE';
        v_ver_status := 'spoof_detected';
        v_message := 'Mock location provider detected. Physical GPS required.';
    ELSIF NOT COALESCE(p_permission_granted, false) THEN
        v_result_state := 'PERMISSION_DENIED';
        v_status := 'TECHNICAL_FAILURE';
        v_ver_status := 'pending';
        v_message := COALESCE(p_failure_reason, 'Location permission not granted.');
    ELSIF NOT COALESCE(p_gps_available, false) OR p_captured_latitude IS NULL OR p_captured_longitude IS NULL THEN
        v_result_state := 'GPS_UNAVAILABLE';
        v_status := 'LOCATION_UNAVAILABLE';
        v_ver_status := 'pending';
        v_message := COALESCE(p_failure_reason, 'GPS location unavailable.');
    ELSE
        v_dlat := radians(p_captured_latitude - v_target_lat);
        v_dlon := radians(p_captured_longitude - v_target_lng);
        v_a := sin(v_dlat / 2)^2 + cos(radians(v_target_lat)) * cos(radians(p_captured_latitude)) * sin(v_dlon / 2)^2;
        v_distance_meters := ROUND((6371000.0 * 2.0 * atan2(sqrt(LEAST(1.0, v_a)), sqrt(GREATEST(0.0, 1.0 - v_a))))::numeric, 2)::DOUBLE PRECISION;

        IF v_distance_meters <= v_effective_radius THEN
            v_result_state := 'PASS';
            v_status := 'VERIFIED';
            v_ver_status := 'verified';
            v_message := 'PASS: Verified inside ' || v_loc_name || '.';
        ELSE
            v_result_state := 'OUTSIDE';
            v_status := 'VERIFIED';
            v_ver_status := 'out_of_bounds';
            v_message := 'OUTSIDE: Detected outside ' || v_loc_name || '.';
        END IF;
    END IF;

    INSERT INTO public.location_verifications (
        session_id, assignment_id, student_id, location_id, event_type,
        requested_at, responded_at,
        captured_latitude, captured_longitude, accuracy_meters,
        distance_to_center_meters, geofence_radius_meters,
        is_within_geofence, is_mock_location, status, verification_result,
        connectivity_status, remarks, verified_at
    ) VALUES (
        v_sched.session_id,
        v_sched.assignment_id,
        v_caller,
        v_loc_id,
        'random_check_' || COALESCE(v_sched.check_index::TEXT, '1'),
        COALESCE(v_sched.window_start, v_now),
        v_now,
        CASE WHEN v_result_state = 'PERMISSION_DENIED' THEN NULL ELSE p_captured_latitude END,
        CASE WHEN v_result_state = 'PERMISSION_DENIED' THEN NULL ELSE p_captured_longitude END,
        p_accuracy_meters,
        v_distance_meters,
        v_radius_meters,
        CASE WHEN v_result_state = 'PASS' THEN true WHEN v_result_state = 'OUTSIDE' THEN false ELSE NULL END,
        COALESCE(p_is_mock_location, false),
        v_ver_status,
        v_result_state,
        COALESCE(p_connectivity_status, 'WIFI'),
        v_message,
        v_now
    )
    RETURNING id INTO v_ver_id;

    UPDATE public.verification_schedules
    SET status = v_status,
        result_state = v_result_state,
        distance_meters = v_distance_meters,
        completed_at = v_now,
        verification_id = v_ver_id,
        connectivity_status = COALESCE(p_connectivity_status, 'WIFI'),
        failure_reason = CASE WHEN v_result_state IN ('PASS', 'OUTSIDE') THEN NULL ELSE v_message END,
        updated_at = v_now
    WHERE id = p_schedule_id;

    IF v_sched.session_id IS NOT NULL THEN
        UPDATE public.attendance_sessions
        SET checks_completed = (SELECT COUNT(*) FROM public.verification_schedules WHERE session_id = v_sched.session_id AND completed_at IS NOT NULL),
            checks_passed = (SELECT COUNT(*) FROM public.verification_schedules WHERE session_id = v_sched.session_id AND result_state IN ('PASS', 'WITHIN_GEOFENCE')),
            checks_outside = (SELECT COUNT(*) FROM public.verification_schedules WHERE session_id = v_sched.session_id AND result_state IN ('OUTSIDE', 'OUTSIDE_GEOFENCE')),
            checks_failed = (SELECT COUNT(*) FROM public.verification_schedules WHERE session_id = v_sched.session_id AND result_state IN ('GPS_UNAVAILABLE', 'LOCATION_UNAVAILABLE', 'PERMISSION_DENIED', 'NETWORK_UNAVAILABLE')),
            checks_missed = (SELECT COUNT(*) FROM public.verification_schedules WHERE session_id = v_sched.session_id AND result_state = 'MISSED'),
            updated_at = v_now
        WHERE id = v_sched.session_id;
    END IF;

    IF v_result_state = 'OUTSIDE' THEN
        PERFORM public._notify_student_supervisors(
            v_caller, v_profile.institution_id, 'confirmed_outside_geofence', 'VIOLATION',
            'Geofence Violation (Check #' || v_sched.check_index || '): ' || COALESCE(v_profile.full_name, 'Student'),
            COALESCE(v_profile.full_name, 'Student') || ' verified OUTSIDE ' || v_loc_name || ' (' || ROUND(v_distance_meters)::TEXT || 'm vs ' || ROUND(v_radius_meters)::TEXT || 'm limit).',
            jsonb_build_object('session_id', v_sched.session_id, 'schedule_id', v_sched.id, 'check_index', v_sched.check_index, 'distance_meters', v_distance_meters, 'radius_meters', v_radius_meters, 'accuracy_meters', p_accuracy_meters, 'location_name', v_loc_name)
        );
    ELSIF v_result_state IN ('GPS_UNAVAILABLE', 'PERMISSION_DENIED', 'NETWORK_UNAVAILABLE') THEN
        PERFORM public._notify_student_supervisors(
            v_caller,
            v_profile.institution_id,
            CASE WHEN v_result_state = 'PERMISSION_DENIED' THEN 'permission_denied' WHEN v_result_state = 'NETWORK_UNAVAILABLE' THEN 'network_unavailable' ELSE 'gps_disabled' END,
            'TECHNICAL_FAILURE',
            'Verification Alert (' || v_result_state || '): ' || COALESCE(v_profile.full_name, 'Student'),
            COALESCE(v_profile.full_name, 'Student') || ' encountered ' || v_result_state || ' on Check #' || v_sched.check_index || ': ' || v_message,
            jsonb_build_object('session_id', v_sched.session_id, 'schedule_id', v_sched.id, 'check_index', v_sched.check_index, 'result_state', v_result_state)
        );
    END IF;

    RETURN jsonb_build_object(
        'id', v_sched.id,
        'session_id', v_sched.session_id,
        'check_index', v_sched.check_index,
        'result_state', v_result_state,
        'distance_meters', v_distance_meters,
        'geofence_radius_meters', v_radius_meters,
        'verified_at', v_now,
        'idempotent_replay', false,
        'message', v_message
    );
END;
$$ LANGUAGE plpgsql;
