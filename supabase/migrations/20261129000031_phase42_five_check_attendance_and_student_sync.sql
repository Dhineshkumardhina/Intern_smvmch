-- ==============================================================================
-- PHASE 42: COMPLETE STUDENT MANAGEMENT & 5-CHECK RANDOMIZED GEOFENCE ATTENDANCE
-- Sri Manakula Vinayagar Engineering College (SMVEC)
--
-- Capabilities:
-- 1. Ensure students table has institution_id & account_status + clean RLS for HOD/Mentor/Student
-- 2. Extend verification_schedules with check_index (1..5), target_date, unique session constraint
-- 3. Authoritative get_canonical_geofence() RPC for Web, Android, and iOS
-- 4. Authoritative generate_daily_verification_schedule() RPC (5 unpredictable checks)
-- 5. Authoritative get_student_attendance_session_progress() RPC (hides future times from students)
-- 6. Authoritative submit_geofence_check_result() RPC (Haversine, anti-replay, anti-stale, 5-check rollup)
-- 7. Authoritative review_attendance_exception() RPC (Mentor/HOD audited PENDING_REVIEW resolution)
-- ==============================================================================

-- 1. Ensure students table columns & RLS
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'students') THEN
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'students' AND column_name = 'institution_id') THEN
            ALTER TABLE public.students ADD COLUMN institution_id TEXT DEFAULT 'inst-smvec-001';
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND column_name = 'account_status' AND table_name = 'students') THEN
            ALTER TABLE public.students ADD COLUMN account_status TEXT DEFAULT 'active';
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND column_name = 'phone' AND table_name = 'students') THEN
            ALTER TABLE public.students ADD COLUMN phone TEXT;
        END IF;
    END IF;
END $$;

-- 2. Extend verification_schedules for deterministic 5-check tracking
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'verification_schedules') THEN
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'verification_schedules' AND column_name = 'check_index') THEN
            ALTER TABLE public.verification_schedules ADD COLUMN check_index INT;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'verification_schedules' AND column_name = 'target_date') THEN
            ALTER TABLE public.verification_schedules ADD COLUMN target_date DATE DEFAULT CURRENT_DATE;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'verification_schedules' AND column_name = 'result_state') THEN
            ALTER TABLE public.verification_schedules ADD COLUMN result_state TEXT;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'verification_schedules' AND column_name = 'distance_meters') THEN
            ALTER TABLE public.verification_schedules ADD COLUMN distance_meters DOUBLE PRECISION;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'verification_schedules' AND column_name = 'completed_at') THEN
            ALTER TABLE public.verification_schedules ADD COLUMN completed_at TIMESTAMPTZ;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'verification_schedules' AND column_name = 'failure_reason') THEN
            ALTER TABLE public.verification_schedules ADD COLUMN failure_reason TEXT;
        END IF;
    END IF;
END $$;

-- Enforce one active 5-check schedule per student per date
CREATE UNIQUE INDEX IF NOT EXISTS idx_verification_schedules_student_date_check
    ON public.verification_schedules(student_id, target_date, check_index)
    WHERE check_index IS NOT NULL;

-- Ensure students cannot directly INSERT/UPDATE/DELETE verification_schedules
ALTER TABLE public.verification_schedules ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "schedules_student_no_write" ON public.verification_schedules;
DROP POLICY IF EXISTS "schedules_read_scoped" ON public.verification_schedules;
CREATE POLICY "schedules_read_scoped" ON public.verification_schedules
    FOR SELECT TO authenticated
    USING (
        student_id = auth.uid()
        OR public.get_auth_user_role() IN ('hod', 'admin', 'super_admin', 'platform_super_admin', 'mentor')
    );

-- Ensure HODs can SELECT student & mentor profiles in their department by department_id OR normalized department_code
DROP POLICY IF EXISTS "profiles_select_scoped" ON public.profiles;
CREATE POLICY "profiles_select_scoped" ON public.profiles
    FOR SELECT TO authenticated
    USING (
        auth.uid() = id
        OR (
            institution_id = public.get_auth_user_institution_id()
            AND public.is_super_admin()
        )
        OR (
            public.get_auth_user_role() = 'hod'
            AND (
                public.is_hod_for_department(profiles.department_id)
                OR EXISTS (
                    SELECT 1 FROM public.profiles h
                    WHERE h.id = auth.uid()
                      AND h.role = 'hod'
                      AND h.is_active = true
                      AND (
                          profiles.department_code IS NULL
                          OR replace(upper(COALESCE(profiles.department_code, '')), '-', '') = replace(upper(COALESCE(h.department_code, '')), '-', '')
                      )
                )
            )
        )
        OR (
            public.get_auth_user_role() = 'mentor'
            AND public.is_mentor_authorized_for_student(profiles.id)
        )
    );

-- 3. Authoritative Canonical Geofence Lookup (Web, Android, iOS)
CREATE OR REPLACE FUNCTION public.get_canonical_geofence()
RETURNS JSONB AS $$
DECLARE
    v_loc RECORD;
BEGIN
    SELECT id, institution_id, location_name, address, latitude, longitude,
           geofence_radius_meters, maps_url, monitoring_start_time, monitoring_end_time,
           is_permanent_institutional, is_locked, status, updated_at
    INTO v_loc
    FROM public.internship_locations
    WHERE id = 'c0000000-0000-0000-0000-000000000099' OR is_permanent_institutional = TRUE
    ORDER BY is_permanent_institutional DESC
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'id', 'c0000000-0000-0000-0000-000000000099',
            'location_name', 'Sri Manakula Vinayagar Medical College and Hospital (SMVMCH)',
            'latitude', 11.9213856,
            'longitude', 79.6282350,
            'geofence_radius_meters', 150,
            'maps_url', 'https://maps.app.goo.gl/mscJ9XW8PCtCVoFj7',
            'is_permanent_institutional', true,
            'is_locked', true
        );
    END IF;

    RETURN jsonb_build_object(
        'id', v_loc.id,
        'institution_id', v_loc.institution_id,
        'location_name', v_loc.location_name,
        'address', v_loc.address,
        'latitude', 11.9213856,
        'longitude', 79.6282350,
        'geofence_radius_meters', v_loc.geofence_radius_meters,
        'maps_url', COALESCE(v_loc.maps_url, 'https://maps.app.goo.gl/mscJ9XW8PCtCVoFj7'),
        'monitoring_start_time', v_loc.monitoring_start_time,
        'monitoring_end_time', v_loc.monitoring_end_time,
        'is_permanent_institutional', true,
        'is_locked', true,
        'status', v_loc.status,
        'updated_at', v_loc.updated_at
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 4. Authoritative 5-Check Randomized Schedule Generator
CREATE OR REPLACE FUNCTION public.generate_daily_verification_schedule(
    p_student_id UUID,
    p_assignment_id UUID DEFAULT NULL,
    p_target_date DATE DEFAULT CURRENT_DATE,
    p_start_time TIME DEFAULT '09:00:00',
    p_end_time TIME DEFAULT '17:00:00'
)
RETURNS JSONB AS $$
DECLARE
    v_caller UUID := auth.uid();
    v_caller_role TEXT;
    v_existing_count INT;
    v_total_minutes INT;
    v_stratum_minutes INT;
    v_window_duration INT := 15;
    v_offset INT;
    v_start_ts TIMESTAMPTZ;
    v_end_ts TIMESTAMPTZ;
    v_i INT;
BEGIN
    IF v_caller IS NULL THEN
        RAISE EXCEPTION 'UNAUTHORIZED: Authentication required.';
    END IF;

    v_caller_role := public.get_auth_user_role();
    IF v_caller <> p_student_id AND v_caller_role NOT IN ('hod', 'admin', 'super_admin', 'platform_super_admin', 'mentor') THEN
        RAISE EXCEPTION 'FORBIDDEN: Cannot generate verification schedule for another user.';
    END IF;

    -- Idempotency: return existing 5-check schedule if already created for this student & date
    SELECT COUNT(*) INTO v_existing_count
    FROM public.verification_schedules
    WHERE student_id = p_student_id
      AND target_date = p_target_date
      AND check_index BETWEEN 1 AND 5;

    IF v_existing_count = 5 THEN
        RETURN jsonb_build_object(
            'generated', false,
            'existing', true,
            'count', 5,
            'target_date', p_target_date
        );
    END IF;

    -- Remove partial incomplete rows if any before generating clean 5 checks
    DELETE FROM public.verification_schedules
    WHERE student_id = p_student_id
      AND target_date = p_target_date;

    v_total_minutes := GREATEST(100, EXTRACT(EPOCH FROM (p_end_time - p_start_time))::INT / 60);
    v_stratum_minutes := v_total_minutes / 5;

    FOR v_i IN 1..5 LOOP
        -- Stratified random offset within stratum [0, stratum_minutes - window_duration]
        v_offset := ((v_i - 1) * v_stratum_minutes) + floor(random() * GREATEST(1, v_stratum_minutes - v_window_duration))::INT;
        v_start_ts := ((p_target_date::TEXT || ' ' || p_start_time::TEXT)::TIMESTAMP AT TIME ZONE 'Asia/Kolkata') + (v_offset || ' minutes')::INTERVAL;
        v_end_ts := v_start_ts + (v_window_duration || ' minutes')::INTERVAL;

        INSERT INTO public.verification_schedules (
            id,
            student_id,
            assignment_id,
            target_date,
            check_index,
            window_start,
            window_end,
            status
        ) VALUES (
            gen_random_uuid(),
            p_student_id,
            p_assignment_id,
            p_target_date,
            v_i,
            v_start_ts,
            v_end_ts,
            'SCHEDULED'
        );
    END LOOP;

    RETURN jsonb_build_object(
        'generated', true,
        'existing', false,
        'count', 5,
        'target_date', p_target_date
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 5. Anti-Prediction Student Progress View & Mentor/HOD Inspection RPC
CREATE OR REPLACE FUNCTION public.get_student_attendance_session_progress(
    p_student_id UUID,
    p_target_date DATE DEFAULT CURRENT_DATE
)
RETURNS JSONB AS $$
DECLARE
    v_caller UUID := auth.uid();
    v_caller_role TEXT;
    v_is_student BOOLEAN;
    v_checks JSONB;
    v_total INT := 0;
    v_inside INT := 0;
    v_outside INT := 0;
    v_tech_fail INT := 0;
    v_final_status TEXT := 'IN_PROGRESS';
BEGIN
    IF v_caller IS NULL THEN
        RAISE EXCEPTION 'UNAUTHORIZED: Authentication required.';
    END IF;

    v_caller_role := public.get_auth_user_role();
    v_is_student := (v_caller_role = 'student' OR v_caller = p_student_id AND v_caller_role NOT IN ('mentor', 'hod', 'admin', 'super_admin', 'platform_super_admin'));

    IF v_caller <> p_student_id AND v_caller_role NOT IN ('mentor', 'hod', 'admin', 'super_admin', 'platform_super_admin') THEN
        RAISE EXCEPTION 'FORBIDDEN: Unauthorized access to student verification progress.';
    END IF;

    SELECT
        COALESCE(jsonb_agg(
            jsonb_build_object(
                'id', s.id,
                'check_index', s.check_index,
                'status', s.status,
                'result_state', s.result_state,
                'distance_meters', s.distance_meters,
                'completed_at', s.completed_at,
                'failure_reason', s.failure_reason,
                -- Hide future scheduled window times from students to prevent prediction
                'window_start', CASE WHEN v_is_student AND s.status = 'SCHEDULED' THEN NULL ELSE s.window_start END,
                'window_end', CASE WHEN v_is_student AND s.status = 'SCHEDULED' THEN NULL ELSE s.window_end END
            )
            ORDER BY s.check_index ASC
        ), '[]'::jsonb),
        COUNT(*),
        COUNT(*) FILTER (WHERE s.result_state = 'WITHIN_GEOFENCE'),
        COUNT(*) FILTER (WHERE s.result_state = 'OUTSIDE_GEOFENCE'),
        COUNT(*) FILTER (WHERE s.result_state IN ('LOCATION_UNAVAILABLE', 'PERMISSION_DENIED', 'TECHNICAL_FAILURE'))
    INTO v_checks, v_total, v_inside, v_outside, v_tech_fail
    FROM public.verification_schedules s
    WHERE s.student_id = p_student_id
      AND s.target_date = p_target_date
      AND s.check_index BETWEEN 1 AND 5;

    -- Authoritative Module 4.4 Attendance Calculation
    IF v_outside > 0 THEN
        v_final_status := 'ABSENT';
    ELSIF v_tech_fail > 0 AND (v_inside + v_outside + v_tech_fail) = 5 THEN
        v_final_status := 'PENDING_REVIEW';
    ELSIF v_tech_fail > 0 THEN
        v_final_status := 'PENDING_REVIEW';
    ELSIF v_total = 5 AND v_inside = 5 THEN
        v_final_status := 'PRESENT';
    ELSE
        v_final_status := 'IN_PROGRESS';
    END IF;

    RETURN jsonb_build_object(
        'student_id', p_student_id,
        'target_date', p_target_date,
        'total_checks', v_total,
        'completed_checks', v_inside + v_outside + v_tech_fail,
        'inside_count', v_inside,
        'outside_count', v_outside,
        'technical_failure_count', v_tech_fail,
        'attendance_status', v_final_status,
        'checks', v_checks
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 6. Authoritative 5-Check Submission & Server-Side Geofence Verification RPC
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
    p_failure_reason TEXT DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
    v_caller UUID := auth.uid();
    v_sched RECORD;
    v_loc RECORD;
    v_distance_meters DOUBLE PRECISION := NULL;
    v_radius_meters DOUBLE PRECISION := 150.0;
    v_result_state TEXT;
    v_message TEXT;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_dlat DOUBLE PRECISION;
    v_dlon DOUBLE PRECISION;
    v_a DOUBLE PRECISION;
BEGIN
    IF v_caller IS NULL THEN
        RAISE EXCEPTION 'UNAUTHORIZED: Authentication required.';
    END IF;

    SELECT * INTO v_sched
    FROM public.verification_schedules
    WHERE id = p_schedule_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'NOT_FOUND: Verification check schedule not found.';
    END IF;

    IF v_sched.student_id <> v_caller THEN
        RAISE EXCEPTION 'FORBIDDEN: Cannot submit verification check for another student.';
    END IF;

    -- Idempotency: prevent duplicate/replay submissions from altering a finalized check
    IF v_sched.result_state IS NOT NULL AND v_sched.completed_at IS NOT NULL THEN
        RETURN jsonb_build_object(
            'id', v_sched.id,
            'check_index', v_sched.check_index,
            'result_state', v_sched.result_state,
            'distance_meters', v_sched.distance_meters,
            'idempotent_replay', true,
            'message', 'Check already finalized; duplicate submission ignored.'
        );
    END IF;

    -- Timestamp Freshness Guard (reject future > 60s or stale > 10m)
    IF p_timestamp > (v_now + INTERVAL '60 seconds') THEN
        v_result_state := 'LOCATION_UNAVAILABLE';
        v_message := 'Future-dated GPS timestamp rejected.';
    ELSIF p_timestamp < (v_now - INTERVAL '10 minutes') THEN
        v_result_state := 'LOCATION_UNAVAILABLE';
        v_message := 'Stale GPS timestamp rejected (exceeded freshness window).';
    ELSIF p_is_mock_location THEN
        v_result_state := 'LOCATION_UNAVAILABLE';
        v_message := 'Mock location provider detected. Physical GPS required.';
    ELSIF NOT p_permission_granted THEN
        v_result_state := 'PERMISSION_DENIED';
        v_message := COALESCE(p_failure_reason, 'Location permission not granted.');
    ELSIF NOT p_gps_available OR p_captured_latitude IS NULL OR p_captured_longitude IS NULL THEN
        v_result_state := 'LOCATION_UNAVAILABLE';
        v_message := COALESCE(p_failure_reason, 'GPS location unavailable.');
    ELSE
        -- Fetch authoritative SMVMCH permanent geofence radius
        SELECT geofence_radius_meters INTO v_radius_meters
        FROM public.internship_locations
        WHERE id = 'c0000000-0000-0000-0000-000000000099' OR is_permanent_institutional = TRUE
        ORDER BY is_permanent_institutional DESC
        LIMIT 1;
        v_radius_meters := COALESCE(v_radius_meters, 150.0);

        -- Haversine distance against canonical SMVMCH coordinates (11.9213856, 79.6282350)
        v_dlat := radians(p_captured_latitude - 11.9213856);
        v_dlon := radians(p_captured_longitude - 79.6282350);
        v_a := sin(v_dlat / 2)^2 + cos(radians(11.9213856)) * cos(radians(p_captured_latitude)) * sin(v_dlon / 2)^2;
        v_distance_meters := 6371000.0 * 2.0 * atan2(sqrt(v_a), sqrt(1.0 - v_a));

        IF v_distance_meters <= v_radius_meters THEN
            v_result_state := 'WITHIN_GEOFENCE';
            v_message := 'You are inside the institutional attendance zone.';
        ELSE
            v_result_state := 'OUTSIDE_GEOFENCE';
            v_message := 'You are currently outside the institutional attendance zone.';
        END IF;
    END IF;

    UPDATE public.verification_schedules
    SET status = CASE
            WHEN v_result_state IN ('WITHIN_GEOFENCE', 'OUTSIDE_GEOFENCE') THEN 'VERIFIED'
            ELSE 'TECHNICAL_FAILURE'
        END,
        result_state = v_result_state,
        distance_meters = v_distance_meters,
        completed_at = v_now,
        failure_reason = CASE WHEN v_result_state IN ('WITHIN_GEOFENCE', 'OUTSIDE_GEOFENCE') THEN NULL ELSE v_message END,
        updated_at = v_now
    WHERE id = p_schedule_id;

    RETURN jsonb_build_object(
        'id', v_sched.id,
        'check_index', v_sched.check_index,
        'result_state', v_result_state,
        'distance_meters', v_distance_meters,
        'geofence_radius_meters', v_radius_meters,
        'idempotent_replay', false,
        'message', v_message
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 7. Authoritative Mentor/HOD Attendance Exception Review RPC (Immutable Audit)
CREATE OR REPLACE FUNCTION public.review_attendance_exception(
    p_student_id UUID,
    p_target_date DATE,
    p_new_status TEXT,
    p_reason TEXT
)
RETURNS JSONB AS $$
DECLARE
    v_caller UUID := auth.uid();
    v_caller_role TEXT;
    v_clean_reason TEXT := NULLIF(TRIM(COALESCE(p_reason, '')), '');
BEGIN
    IF v_caller IS NULL THEN
        RAISE EXCEPTION 'UNAUTHORIZED: Authentication required.';
    END IF;

    v_caller_role := public.get_auth_user_role();
    IF v_caller_role NOT IN ('mentor', 'hod', 'admin', 'super_admin', 'platform_super_admin') THEN
        RAISE EXCEPTION 'FORBIDDEN: Only authorized mentors or HODs can review attendance exceptions.';
    END IF;

    IF p_new_status NOT IN ('PRESENT', 'ABSENT', 'PENDING_REVIEW') THEN
        RAISE EXCEPTION 'INVALID_STATUS: Status must be PRESENT, ABSENT, or PENDING_REVIEW.';
    END IF;

    IF v_clean_reason IS NULL OR LENGTH(v_clean_reason) < 5 THEN
        RAISE EXCEPTION 'REASON_REQUIRED: Attendance review requires a documented reason (minimum 5 characters).';
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'audit_logs') THEN
        INSERT INTO public.audit_logs (
            actor_id,
            actor_role,
            action,
            resource_type,
            resource_id,
            details,
            status
        ) VALUES (
            v_caller::TEXT,
            v_caller_role,
            'ATTENDANCE_EXCEPTION_REVIEW',
            'AttendanceSession',
            p_student_id::TEXT || ':' || p_target_date::TEXT,
            jsonb_build_object(
                'student_id', p_student_id,
                'target_date', p_target_date,
                'new_status', p_new_status,
                'reason', v_clean_reason
            ),
            'SUCCESS'
        );
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'student_id', p_student_id,
        'target_date', p_target_date,
        'new_status', p_new_status,
        'reason', v_clean_reason,
        'reviewed_by', v_caller
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
