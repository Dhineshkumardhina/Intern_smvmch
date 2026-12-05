-- ==============================================================================
-- 006: Student Internship Session Management with Exactly 3 Random Geofence Checks
-- Sri Manakula Vinayagar Medical College & Hospital (SMVMCH)
-- Replaces 5-check-per-shift scheduling with authoritative 3-check-per-session
-- server-side scheduling, immutable verification audit trail, notifications, and RLS.
-- ==============================================================================

-- 1. Session Lifecycle & Summary Columns on public.attendance_sessions
ALTER TABLE public.attendance_sessions
    ADD COLUMN IF NOT EXISTS session_status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    ADD COLUMN IF NOT EXISTS started_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS ended_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS start_distance_meters DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS end_distance_meters DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS checks_total INT NOT NULL DEFAULT 3,
    ADD COLUMN IF NOT EXISTS checks_completed INT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS checks_passed INT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS checks_outside INT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS checks_failed INT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS checks_missed INT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS summary_json JSONB NOT NULL DEFAULT '{}'::jsonb;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_attendance_session_status') THEN
        ALTER TABLE public.attendance_sessions
        ADD CONSTRAINT chk_attendance_session_status
        CHECK (session_status IN ('ACTIVE', 'COMPLETED'));
    END IF;
END $$;

UPDATE public.attendance_sessions
SET session_status = CASE WHEN check_out_at IS NOT NULL THEN 'COMPLETED' ELSE 'ACTIVE' END,
    started_at = COALESCE(started_at, check_in_at, created_at),
    ended_at = COALESCE(ended_at, check_out_at),
    checks_total = 3
WHERE started_at IS NULL OR (check_out_at IS NOT NULL AND session_status <> 'COMPLETED');

CREATE UNIQUE INDEX IF NOT EXISTS uq_one_active_session_per_student
    ON public.attendance_sessions(student_id)
    WHERE session_status = 'ACTIVE';

-- 2. 3-Check Verification Schedule Enhancements
ALTER TABLE public.verification_schedules
    ADD COLUMN IF NOT EXISTS session_id UUID REFERENCES public.attendance_sessions(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS scheduled_for TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS notification_dispatched BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS connectivity_status VARCHAR(20);

CREATE UNIQUE INDEX IF NOT EXISTS idx_verification_schedules_session_check
    ON public.verification_schedules(session_id, check_index)
    WHERE session_id IS NOT NULL AND check_index IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_verification_schedules_due_sweep
    ON public.verification_schedules(status, window_start, window_end)
    WHERE status IN ('SCHEDULED', 'OPEN');

-- Clean up any legacy pending 4th/5th checks from deprecated 5-check schedules
DELETE FROM public.verification_schedules
WHERE check_index > 3 AND completed_at IS NULL AND result_state IS NULL;

-- 3. Verification Audit Columns + Immutability Protections
ALTER TABLE public.location_verifications
    ADD COLUMN IF NOT EXISTS connectivity_status VARCHAR(20),
    ADD COLUMN IF NOT EXISTS battery_optimization_status VARCHAR(30),
    ADD COLUMN IF NOT EXISTS geofence_radius_meters DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS verification_result VARCHAR(40),
    ADD COLUMN IF NOT EXISTS within_monitoring_window BOOLEAN DEFAULT true,
    ADD COLUMN IF NOT EXISTS consent_verified BOOLEAN DEFAULT true;

CREATE OR REPLACE FUNCTION public.fn_protect_location_verifications_immutable()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'IMMUTABLE_VERIFICATION_LOG: Location verification records are immutable and cannot be modified or deleted.';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_protect_location_verifications_immutable ON public.location_verifications;
CREATE TRIGGER trg_protect_location_verifications_immutable
    BEFORE UPDATE OR DELETE ON public.location_verifications
    FOR EACH ROW EXECUTE FUNCTION public.fn_protect_location_verifications_immutable();

CREATE OR REPLACE FUNCTION public.fn_protect_verification_schedule_tampering()
RETURNS TRIGGER AS $$
BEGIN
    IF OLD.completed_at IS NOT NULL AND OLD.result_state IS NOT NULL THEN
        IF NEW.result_state IS DISTINCT FROM OLD.result_state
           OR NEW.completed_at IS DISTINCT FROM OLD.completed_at
           OR NEW.distance_meters IS DISTINCT FROM OLD.distance_meters
           OR NEW.verification_id IS DISTINCT FROM OLD.verification_id THEN
            RAISE EXCEPTION 'IMMUTABLE_CHECK_RESULT: Finalized verification check results cannot be manipulated or overwritten.';
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_protect_verification_schedule_tampering ON public.verification_schedules;
CREATE TRIGGER trg_protect_verification_schedule_tampering
    BEFORE UPDATE ON public.verification_schedules
    FOR EACH ROW EXECUTE FUNCTION public.fn_protect_verification_schedule_tampering();

-- 4. Row-Level Security Policies
ALTER TABLE public.attendance_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.verification_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.location_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS rls_attendance_sessions_select ON public.attendance_sessions;
CREATE POLICY rls_attendance_sessions_select ON public.attendance_sessions
    FOR SELECT USING (
        student_id = auth.uid()
        OR public.get_auth_user_role() IN ('hod', 'admin', 'super_admin', 'platform_super_admin')
        OR (
            public.get_auth_user_role() = 'mentor'
            AND EXISTS (
                SELECT 1 FROM public.profiles sp
                JOIN public.profiles mp ON mp.id = auth.uid()
                WHERE sp.id = public.attendance_sessions.student_id
                  AND (
                      (mp.mentor_id IS NOT NULL AND sp.mentor_id = mp.mentor_id)
                      OR EXISTS (
                          SELECT 1 FROM public.internship_assignments ia
                          WHERE ia.student_id = sp.id AND ia.mentor_id = auth.uid() AND ia.status = 'active'
                      )
                  )
            )
        )
    );

DROP POLICY IF EXISTS rls_attendance_sessions_student_insert ON public.attendance_sessions;
CREATE POLICY rls_attendance_sessions_student_insert ON public.attendance_sessions
    FOR INSERT WITH CHECK (
        student_id = auth.uid()
        OR public.get_auth_user_role() IN ('hod', 'admin', 'super_admin', 'platform_super_admin')
    );

DROP POLICY IF EXISTS rls_attendance_sessions_update ON public.attendance_sessions;
CREATE POLICY rls_attendance_sessions_update ON public.attendance_sessions
    FOR UPDATE USING (
        student_id = auth.uid()
        OR public.get_auth_user_role() IN ('hod', 'admin', 'super_admin', 'platform_super_admin', 'mentor')
    );

DROP POLICY IF EXISTS rls_verification_schedules_select ON public.verification_schedules;
CREATE POLICY rls_verification_schedules_select ON public.verification_schedules
    FOR SELECT USING (
        student_id = auth.uid()
        OR public.get_auth_user_role() IN ('hod', 'admin', 'super_admin', 'platform_super_admin')
        OR (
            public.get_auth_user_role() = 'mentor'
            AND EXISTS (
                SELECT 1 FROM public.profiles sp
                JOIN public.profiles mp ON mp.id = auth.uid()
                WHERE sp.id = public.verification_schedules.student_id
                  AND (
                      (mp.mentor_id IS NOT NULL AND sp.mentor_id = mp.mentor_id)
                      OR EXISTS (
                          SELECT 1 FROM public.internship_assignments ia
                          WHERE ia.student_id = sp.id AND ia.mentor_id = auth.uid() AND ia.status = 'active'
                      )
                  )
            )
        )
    );

DROP POLICY IF EXISTS rls_verification_schedules_mutate ON public.verification_schedules;
CREATE POLICY rls_verification_schedules_mutate ON public.verification_schedules
    FOR ALL USING (
        student_id = auth.uid()
        OR public.get_auth_user_role() IN ('hod', 'admin', 'super_admin', 'platform_super_admin')
    );

DROP POLICY IF EXISTS rls_location_verifications_select ON public.location_verifications;
CREATE POLICY rls_location_verifications_select ON public.location_verifications
    FOR SELECT USING (
        student_id = auth.uid()
        OR public.get_auth_user_role() IN ('hod', 'admin', 'super_admin', 'platform_super_admin')
        OR (
            public.get_auth_user_role() = 'mentor'
            AND EXISTS (
                SELECT 1 FROM public.profiles sp
                JOIN public.profiles mp ON mp.id = auth.uid()
                WHERE sp.id = public.location_verifications.student_id
                  AND (
                      (mp.mentor_id IS NOT NULL AND sp.mentor_id = mp.mentor_id)
                      OR EXISTS (
                          SELECT 1 FROM public.internship_assignments ia
                          WHERE ia.student_id = sp.id AND ia.mentor_id = auth.uid() AND ia.status = 'active'
                      )
                  )
            )
        )
    );

DROP POLICY IF EXISTS rls_location_verifications_insert ON public.location_verifications;
CREATE POLICY rls_location_verifications_insert ON public.location_verifications
    FOR INSERT WITH CHECK (
        student_id = auth.uid()
        OR public.get_auth_user_role() IN ('hod', 'admin', 'super_admin', 'platform_super_admin')
    );

DROP POLICY IF EXISTS rls_notifications_select ON public.notifications;
CREATE POLICY rls_notifications_select ON public.notifications
    FOR SELECT USING (
        recipient_id = auth.uid()
        OR sender_id = auth.uid()
        OR public.get_auth_user_role() IN ('hod', 'admin', 'super_admin', 'platform_super_admin')
    );

DROP POLICY IF EXISTS rls_notifications_insert ON public.notifications;
CREATE POLICY rls_notifications_insert ON public.notifications
    FOR INSERT WITH CHECK (
        auth.uid() IS NOT NULL
        OR public.get_auth_user_role() IN ('hod', 'admin', 'super_admin', 'platform_super_admin', 'system')
    );

DROP POLICY IF EXISTS rls_notifications_update ON public.notifications;
CREATE POLICY rls_notifications_update ON public.notifications
    FOR UPDATE USING (
        recipient_id = auth.uid()
        OR public.get_auth_user_role() IN ('hod', 'admin', 'super_admin', 'platform_super_admin')
    );

-- 5. Internal Helper: Notify Student's Assigned Mentor and HODs on Geofence / Hardware Events
CREATE OR REPLACE FUNCTION public._notify_student_supervisors(
    p_student_id UUID,
    p_institution_id UUID,
    p_notification_type TEXT,
    p_category TEXT,
    p_title TEXT,
    p_message TEXT,
    p_payload JSONB DEFAULT '{}'::jsonb
)
RETURNS INT
LANGUAGE plpgsql
AS $$
DECLARE
    v_recipient UUID;
    v_count INT := 0;
BEGIN
    FOR v_recipient IN (
        -- Assigned mentor(s) via internship_assignments or profile mentor_id code
        SELECT DISTINCT p.id
        FROM public.profiles p
        WHERE p.is_active = true
          AND (
              p.id IN (
                  SELECT ia.mentor_id FROM public.internship_assignments ia
                  WHERE ia.student_id = p_student_id AND ia.status = 'active' AND ia.mentor_id IS NOT NULL
              )
              OR (
                  p.role = 'mentor'
                  AND p.mentor_id IS NOT NULL
                  AND p.mentor_id = (SELECT sp.mentor_id FROM public.profiles sp WHERE sp.id = p_student_id LIMIT 1)
              )
              OR (
                  p.role IN ('hod', 'admin')
                  AND (
                      p_institution_id IS NULL
                      OR public.resolve_canonical_institution_id(p.institution_id::TEXT) = public.resolve_canonical_institution_id(p_institution_id::TEXT)
                  )
              )
          )
    ) LOOP
        INSERT INTO public.notifications (
            institution_id, recipient_id, sender_id, title, message,
            notification_type, category, payload
        ) VALUES (
            COALESCE(p_institution_id, 'a0000000-0000-0000-0000-000000000001'::uuid),
            v_recipient,
            p_student_id,
            p_title,
            p_message,
            p_notification_type,
            p_category,
            p_payload
        );
        v_count := v_count + 1;
    END LOOP;

    RETURN v_count;
END;
$$;

-- 6. Server-Side Transition Sweep: Opens Due Random Checks & Marks Expired Windows MISSED
CREATE OR REPLACE FUNCTION public.process_due_verification_checks(
    p_session_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
AS $$
DECLARE
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_opened INT := 0;
    v_missed INT := 0;
    v_row RECORD;
    v_student_name TEXT;
    v_inst_id UUID;
BEGIN
    -- A. Open scheduled checks whose random time has arrived on ACTIVE sessions
    FOR v_row IN (
        SELECT vs.id, vs.session_id, vs.student_id, vs.check_index, vs.window_start, vs.window_end,
               vs.notification_dispatched, s.institution_id, s.student_name
        FROM public.verification_schedules vs
        JOIN public.attendance_sessions s ON s.id = vs.session_id
        WHERE s.session_status = 'ACTIVE'
          AND vs.status = 'SCHEDULED'
          AND vs.completed_at IS NULL
          AND v_now >= vs.window_start
          AND v_now <= vs.window_end
          AND (p_session_id IS NULL OR vs.session_id = p_session_id)
        FOR UPDATE OF vs
    ) LOOP
        UPDATE public.verification_schedules
        SET status = 'OPEN',
            dispatched_at = COALESCE(dispatched_at, v_now),
            notification_dispatched = true,
            updated_at = v_now
        WHERE id = v_row.id;

        IF NOT v_row.notification_dispatched THEN
            INSERT INTO public.notifications (
                institution_id, recipient_id, sender_id, title, message,
                notification_type, category, payload
            ) VALUES (
                COALESCE(v_row.institution_id, 'a0000000-0000-0000-0000-000000000001'::uuid),
                v_row.student_id,
                NULL,
                'Location Verification Check #' || v_row.check_index,
                'A random geofence verification check is now open. Please confirm your location inside SMVMCH.',
                'verification_request',
                'ACTION_REQUIRED',
                jsonb_build_object(
                    'session_id', v_row.session_id,
                    'schedule_id', v_row.id,
                    'check_index', v_row.check_index
                )
            );
        END IF;

        v_opened := v_opened + 1;
    END LOOP;

    -- B. Expire unanswered checks past window_end (mark MISSED, NEVER OUTSIDE_GEOFENCE)
    FOR v_row IN (
        SELECT vs.id, vs.session_id, vs.student_id, vs.assignment_id, vs.check_index,
               s.institution_id, s.student_name
        FROM public.verification_schedules vs
        JOIN public.attendance_sessions s ON s.id = vs.session_id
        WHERE s.session_status = 'ACTIVE'
          AND vs.status IN ('SCHEDULED', 'OPEN')
          AND vs.completed_at IS NULL
          AND v_now > vs.window_end
          AND (p_session_id IS NULL OR vs.session_id = p_session_id)
        FOR UPDATE OF vs
    ) LOOP
        v_student_name := COALESCE(v_row.student_name, (SELECT full_name FROM public.profiles WHERE id = v_row.student_id LIMIT 1), 'Student');
        v_inst_id := COALESCE(v_row.institution_id, 'a0000000-0000-0000-0000-000000000001'::uuid);

        UPDATE public.verification_schedules
        SET status = 'MISSED',
            result_state = 'MISSED',
            completed_at = v_now,
            failure_reason = 'Verification check window expired without response.',
            updated_at = v_now
        WHERE id = v_row.id;

        INSERT INTO public.location_verifications (
            session_id, assignment_id, student_id, location_id,
            event_type, requested_at, responded_at, is_within_geofence,
            is_mock_location, status, verification_result, remarks, verified_at
        ) VALUES (
            v_row.session_id,
            v_row.assignment_id,
            v_row.student_id,
            'c0000000-0000-0000-0000-000000000099'::uuid,
            'random_check_' || v_row.check_index,
            v_now,
            v_now,
            NULL,
            false,
            'timeout',
            'MISSED',
            'Verification window expired before response (classified as MISSED, not outside geofence).',
            v_now
        );

        UPDATE public.attendance_sessions
        SET checks_completed = (SELECT COUNT(*) FROM public.verification_schedules WHERE session_id = v_row.session_id AND completed_at IS NOT NULL),
            checks_missed = (SELECT COUNT(*) FROM public.verification_schedules WHERE session_id = v_row.session_id AND result_state = 'MISSED'),
            updated_at = v_now
        WHERE id = v_row.session_id;

        PERFORM public._notify_student_supervisors(
            v_row.student_id,
            v_inst_id,
            'missed_verification',
            'TECHNICAL_FAILURE',
            'Missed Check #' || v_row.check_index || ': ' || v_student_name,
            v_student_name || ' missed random verification check #' || v_row.check_index || ' before window expiration.',
            jsonb_build_object(
                'session_id', v_row.session_id,
                'schedule_id', v_row.id,
                'check_index', v_row.check_index,
                'result_state', 'MISSED'
            )
        );

        v_missed := v_missed + 1;
    END LOOP;

    RETURN jsonb_build_object('opened_count', v_opened, 'missed_count', v_missed, 'processed_at', v_now);
END;
$$;

-- 7. Start Internship Session + Schedule Exactly 3 Random Checks Server-Side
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
    v_loc RECORD;
    v_radius DOUBLE PRECISION := 150.0;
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

    -- Prevent duplicate active sessions across dates and block restarting completed sessions today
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

    -- Retrieve authoritative permanent SMVMCH geofence
    SELECT id, location_name, latitude, longitude, geofence_radius_meters,
           monitoring_start_time, monitoring_end_time
    INTO v_loc
    FROM public.internship_locations
    WHERE id = 'c0000000-0000-0000-0000-000000000099'::uuid OR is_permanent_institutional = TRUE
    ORDER BY is_permanent_institutional DESC
    LIMIT 1;

    v_radius := COALESCE(v_loc.geofence_radius_meters, 150.0);

    SELECT id, location_id
    INTO v_assignment
    FROM public.internship_assignments
    WHERE student_id = v_uid AND status = 'active'
    ORDER BY created_at DESC
    LIMIT 1;

    -- Validate location permission, GPS fix, mock spoofing, and inside-geofence requirement
    IF NOT COALESCE(p_permission_granted, false) THEN
        INSERT INTO public.location_verifications (
            assignment_id, student_id, location_id, event_type,
            requested_at, responded_at, is_within_geofence, is_mock_location,
            status, verification_result, connectivity_status, remarks, verified_at
        ) VALUES (
            v_assignment.id, v_uid, COALESCE(v_loc.id, 'c0000000-0000-0000-0000-000000000099'::uuid),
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
            v_assignment.id, v_uid, COALESCE(v_loc.id, 'c0000000-0000-0000-0000-000000000099'::uuid),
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
            v_assignment.id, v_uid, COALESCE(v_loc.id, 'c0000000-0000-0000-0000-000000000099'::uuid),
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

    -- Compute Haversine distance against authoritative SMVMCH geofence center
    v_dlat := radians(p_latitude - 11.9213856);
    v_dlon := radians(p_longitude - 79.6282350);
    v_a := sin(v_dlat / 2)^2 + cos(radians(11.9213856)) * cos(radians(p_latitude)) * sin(v_dlon / 2)^2;
    v_distance := ROUND((6371000.0 * 2.0 * atan2(sqrt(v_a), sqrt(1.0 - v_a)))::numeric, 2)::DOUBLE PRECISION;

    IF v_distance > v_radius THEN
        INSERT INTO public.location_verifications (
            assignment_id, student_id, location_id, event_type,
            requested_at, responded_at, captured_latitude, captured_longitude,
            accuracy_meters, distance_to_center_meters, geofence_radius_meters,
            is_within_geofence, is_mock_location, status, verification_result,
            connectivity_status, remarks, verified_at
        ) VALUES (
            v_assignment.id, v_uid, COALESCE(v_loc.id, 'c0000000-0000-0000-0000-000000000099'::uuid),
            'session_start_denied', v_now, v_now, p_latitude, p_longitude,
            p_accuracy_meters, v_distance, v_radius,
            false, false, 'out_of_bounds', 'OUTSIDE_GEOFENCE',
            COALESCE(p_connectivity_status, 'WIFI'),
            'Start session blocked: ' || ROUND(v_distance)::TEXT || 'm from SMVMCH center (limit ' || ROUND(v_radius)::TEXT || 'm).',
            v_now
        );
        PERFORM public._notify_student_supervisors(
            v_uid, v_profile.institution_id, 'outside_geofence_start_attempt', 'VIOLATION',
            'Out-of-Bounds Start Blocked: ' || v_profile.full_name,
            v_profile.full_name || ' tried starting an internship session ' || ROUND(v_distance)::TEXT || 'm away (allowed radius: ' || ROUND(v_radius)::TEXT || 'm).',
            jsonb_build_object('distance_meters', v_distance, 'radius_meters', v_radius, 'result_state', 'OUTSIDE_GEOFENCE')
        );
        RETURN jsonb_build_object(
            'started', false,
            'rejected', true,
            'error_code', 'OUTSIDE_GEOFENCE',
            'distance_meters', v_distance,
            'radius_meters', v_radius,
            'message', 'OUTSIDE_GEOFENCE: You must be inside the SMVMCH geofence (' || ROUND(v_radius)::INT || ' m radius) to start a session. Current distance: ' || ROUND(v_distance)::INT || ' m.'
        );
    END IF;

    -- Student is verified inside SMVMCH geofence -> create ACTIVE session with server timestamp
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
        COALESCE(v_loc.monitoring_start_time, '08:00:00'::TIME),
        COALESCE(v_loc.monitoring_end_time, '18:00:00'::TIME),
        COALESCE(v_loc.id, 'c0000000-0000-0000-0000-000000000099'::uuid),
        COALESCE(v_loc.location_name, 'Sri Manakula Vinayagar Medical College and Hospital (SMVMCH)'),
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
        COALESCE(v_loc.id, 'c0000000-0000-0000-0000-000000000099'::uuid),
        'session_start', v_now, v_now, p_latitude, p_longitude,
        p_accuracy_meters, v_distance, v_radius,
        true, false, 'verified', 'WITHIN_GEOFENCE',
        COALESCE(p_connectivity_status, 'WIFI'),
        'Internship session started inside SMVMCH geofence (' || ROUND(v_distance)::TEXT || 'm).',
        v_now
    );

    -- Remove any stale schedules on today's date for safety, then generate EXACTLY 3 non-consecutive random checks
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
        jsonb_build_object('started_at', v_now, 'distance_meters', v_distance, 'checks_scheduled', 3),
        'SUCCESS'
    );

    -- Return student-safe progress (upcoming SCHEDULED timestamps masked as NULL)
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
        'geofence', public.get_canonical_geofence(),
        'checks', v_checks
    );
END;
$$;

-- 8. Replace 5-check daily generator with 3-check compatibility wrapper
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
    v_session_id UUID;
    v_i INT;
BEGIN
    IF v_caller IS NULL THEN
        RAISE EXCEPTION 'UNAUTHORIZED: Authentication required.';
    END IF;

    v_caller_role := public.get_auth_user_role();
    IF v_caller <> p_student_id AND v_caller_role NOT IN ('hod', 'admin', 'super_admin', 'platform_super_admin', 'mentor') THEN
        RAISE EXCEPTION 'FORBIDDEN: Cannot generate verification schedule for another user.';
    END IF;

    SELECT id INTO v_session_id
    FROM public.attendance_sessions
    WHERE student_id = p_student_id AND session_date = p_target_date
    ORDER BY (session_status = 'ACTIVE') DESC, created_at DESC
    LIMIT 1;

    SELECT COUNT(*) INTO v_existing_count
    FROM public.verification_schedules
    WHERE student_id = p_student_id AND target_date = p_target_date AND check_index BETWEEN 1 AND 3;

    IF v_existing_count = 3 THEN
        RETURN jsonb_build_object('generated', false, 'existing', true, 'count', 3, 'target_date', p_target_date);
    END IF;

    DELETE FROM public.verification_schedules WHERE student_id = p_student_id AND target_date = p_target_date;

    v_total_minutes := GREATEST(90, EXTRACT(EPOCH FROM (p_end_time - p_start_time))::INT / 60);
    v_stratum_minutes := v_total_minutes / 3;

    FOR v_i IN 1..3 LOOP
        v_offset := ((v_i - 1) * v_stratum_minutes) + floor(random() * GREATEST(1, v_stratum_minutes - v_window_duration - 15))::INT;
        v_start_ts := ((p_target_date::TEXT || ' ' || p_start_time::TEXT)::TIMESTAMP AT TIME ZONE 'Asia/Kolkata') + (v_offset || ' minutes')::INTERVAL;
        v_end_ts := v_start_ts + (v_window_duration || ' minutes')::INTERVAL;

        INSERT INTO public.verification_schedules (
            id, session_id, student_id, assignment_id, target_date, check_index,
            scheduled_for, window_start, window_end, status, created_by
        ) VALUES (
            gen_random_uuid(), v_session_id, p_student_id, p_assignment_id, p_target_date, v_i,
            v_start_ts, v_start_ts, v_end_ts, 'SCHEDULED', v_caller
        );
    END LOOP;

    RETURN jsonb_build_object('generated', true, 'existing', false, 'count', 3, 'target_date', p_target_date);
END;
$$ LANGUAGE plpgsql;

-- 9. Submit Verification Check Result (With PASS / OUTSIDE / GPS_UNAVAILABLE / PERMISSION_DENIED / NETWORK_UNAVAILABLE + Alerts)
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
    v_distance_meters DOUBLE PRECISION := NULL;
    v_radius_meters DOUBLE PRECISION := 150.0;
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

    -- Idempotent duplicate prevention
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

    -- Fair, strict classification (hardware/network failures NEVER become OUTSIDE_GEOFENCE)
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
        SELECT geofence_radius_meters INTO v_radius_meters
        FROM public.internship_locations
        WHERE id = 'c0000000-0000-0000-0000-000000000099'::uuid OR is_permanent_institutional = TRUE
        ORDER BY is_permanent_institutional DESC LIMIT 1;
        v_radius_meters := COALESCE(v_radius_meters, 150.0);

        v_dlat := radians(p_captured_latitude - 11.9213856);
        v_dlon := radians(p_captured_longitude - 79.6282350);
        v_a := sin(v_dlat / 2)^2 + cos(radians(11.9213856)) * cos(radians(p_captured_latitude)) * sin(v_dlon / 2)^2;
        v_distance_meters := ROUND((6371000.0 * 2.0 * atan2(sqrt(v_a), sqrt(1.0 - v_a)))::numeric, 2)::DOUBLE PRECISION;

        IF v_distance_meters <= v_radius_meters THEN
            v_result_state := 'PASS';
            v_status := 'VERIFIED';
            v_ver_status := 'verified';
            v_message := 'PASS: Verified inside the authorized SMVMCH geofence.';
        ELSE
            v_result_state := 'OUTSIDE';
            v_status := 'VERIFIED';
            v_ver_status := 'out_of_bounds';
            v_message := 'OUTSIDE: Detected outside the authorized SMVMCH geofence.';
        END IF;
    END IF;

    -- Write immutable location verification audit entry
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
        'c0000000-0000-0000-0000-000000000099'::uuid,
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

    -- Refresh summary counters on parent session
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

    -- Dispatch immediate notifications to HOD and assigned Mentor for violations & failures
    IF v_result_state = 'OUTSIDE' THEN
        PERFORM public._notify_student_supervisors(
            v_caller, v_profile.institution_id, 'confirmed_outside_geofence', 'VIOLATION',
            'Geofence Violation (Check #' || v_sched.check_index || '): ' || COALESCE(v_profile.full_name, 'Student'),
            COALESCE(v_profile.full_name, 'Student') || ' verified OUTSIDE SMVMCH geofence (' || ROUND(v_distance_meters)::TEXT || 'm vs ' || ROUND(v_radius_meters)::TEXT || 'm limit).',
            jsonb_build_object('session_id', v_sched.session_id, 'schedule_id', v_sched.id, 'check_index', v_sched.check_index, 'distance_meters', v_distance_meters, 'radius_meters', v_radius_meters)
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

-- 10. End Internship Session + Cancel Remaining Checks + Generate Final Attendance Summary
CREATE OR REPLACE FUNCTION public.end_internship_session(
    p_session_id UUID DEFAULT NULL,
    p_latitude DOUBLE PRECISION DEFAULT NULL,
    p_longitude DOUBLE PRECISION DEFAULT NULL,
    p_gps_available BOOLEAN DEFAULT true,
    p_permission_granted BOOLEAN DEFAULT true
)
RETURNS JSONB
LANGUAGE plpgsql
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_role TEXT;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_session public.attendance_sessions;
    v_distance DOUBLE PRECISION := NULL;
    v_dlat DOUBLE PRECISION;
    v_dlon DOUBLE PRECISION;
    v_a DOUBLE PRECISION;
    v_cancelled INT := 0;
    v_passed INT := 0;
    v_outside INT := 0;
    v_failed INT := 0;
    v_missed INT := 0;
    v_hours NUMERIC(5,2);
    v_final_status TEXT;
    v_summary JSONB;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'UNAUTHORIZED: Authentication required.';
    END IF;
    v_role := public.get_auth_user_role();

    SELECT * INTO v_session
    FROM public.attendance_sessions
    WHERE (p_session_id IS NOT NULL AND id = p_session_id)
       OR (p_session_id IS NULL AND student_id = v_uid AND session_status = 'ACTIVE')
    ORDER BY created_at DESC
    LIMIT 1
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'NO_ACTIVE_SESSION: No internship session found to end.';
    END IF;

    IF v_session.student_id <> v_uid AND v_role NOT IN ('hod', 'admin', 'super_admin', 'platform_super_admin') THEN
        RAISE EXCEPTION 'FORBIDDEN: Cannot end another student''s internship session.';
    END IF;

    IF v_session.session_status = 'COMPLETED' THEN
        RAISE EXCEPTION 'SESSION_ALREADY_COMPLETED: Internship session has already ended.';
    END IF;

    IF p_latitude IS NOT NULL AND p_longitude IS NOT NULL AND p_gps_available AND p_permission_granted THEN
        v_dlat := radians(p_latitude - 11.9213856);
        v_dlon := radians(p_longitude - 79.6282350);
        v_a := sin(v_dlat / 2)^2 + cos(radians(11.9213856)) * cos(radians(p_latitude)) * sin(v_dlon / 2)^2;
        v_distance := ROUND((6371000.0 * 2.0 * atan2(sqrt(v_a), sqrt(1.0 - v_a)))::numeric, 2)::DOUBLE PRECISION;
    END IF;

    -- Cancel ALL remaining SCHEDULED or OPEN verification checks immediately
    WITH cancelled_rows AS (
        UPDATE public.verification_schedules
        SET status = 'CANCELLED',
            cancelled_at = v_now,
            failure_reason = 'Cancelled automatically upon student session end.',
            updated_at = v_now
        WHERE session_id = v_session.id
          AND status IN ('SCHEDULED', 'OPEN')
          AND completed_at IS NULL
        RETURNING id
    )
    SELECT COUNT(*) INTO v_cancelled FROM cancelled_rows;

    SELECT
        COUNT(*) FILTER (WHERE result_state IN ('PASS', 'WITHIN_GEOFENCE')),
        COUNT(*) FILTER (WHERE result_state IN ('OUTSIDE', 'OUTSIDE_GEOFENCE')),
        COUNT(*) FILTER (WHERE result_state IN ('GPS_UNAVAILABLE', 'LOCATION_UNAVAILABLE', 'PERMISSION_DENIED', 'NETWORK_UNAVAILABLE')),
        COUNT(*) FILTER (WHERE result_state = 'MISSED')
    INTO v_passed, v_outside, v_failed, v_missed
    FROM public.verification_schedules
    WHERE session_id = v_session.id;

    v_hours := ROUND(GREATEST(0.0, EXTRACT(EPOCH FROM (v_now - COALESCE(v_session.started_at, v_session.check_in_at, v_now))) / 3600.0)::numeric, 2);

    IF v_outside > 0 THEN
        v_final_status := 'absent';
    ELSIF v_failed > 0 OR v_missed > 0 THEN
        v_final_status := 'flagged';
    ELSIF v_passed = 3 THEN
        v_final_status := 'present';
    ELSE
        v_final_status := 'half_day';
    END IF;

    v_summary := jsonb_build_object(
        'session_status', 'COMPLETED',
        'attendance_outcome', UPPER(v_final_status),
        'started_at', COALESCE(v_session.started_at, v_session.check_in_at),
        'ended_at', v_now,
        'total_hours', v_hours,
        'checks_total', 3,
        'checks_completed', v_passed + v_outside + v_failed + v_missed,
        'passed_count', v_passed,
        'outside_count', v_outside,
        'failed_count', v_failed,
        'missed_count', v_missed,
        'cancelled_count', v_cancelled
    );

    UPDATE public.attendance_sessions
    SET session_status = 'COMPLETED',
        ended_at = v_now,
        check_out_at = v_now,
        check_out_location_id = 'c0000000-0000-0000-0000-000000000099'::uuid,
        end_distance_meters = v_distance,
        check_out_distance_meters = v_distance,
        total_hours = v_hours,
        status = v_final_status,
        checks_completed = v_passed + v_outside + v_failed + v_missed,
        checks_passed = v_passed,
        checks_outside = v_outside,
        checks_failed = v_failed,
        checks_missed = v_missed,
        summary_json = v_summary,
        updated_by = v_uid,
        updated_at = v_now
    WHERE id = v_session.id
    RETURNING * INTO v_session;

    INSERT INTO public.location_verifications (
        session_id, assignment_id, student_id, location_id, event_type,
        requested_at, responded_at, captured_latitude, captured_longitude,
        distance_to_center_meters, is_within_geofence, is_mock_location,
        status, verification_result, remarks, verified_at
    ) VALUES (
        v_session.id, v_session.assignment_id, v_session.student_id,
        'c0000000-0000-0000-0000-000000000099'::uuid,
        'session_end', v_now, v_now, p_latitude, p_longitude,
        v_distance,
        CASE WHEN v_distance IS NULL THEN NULL ELSE (v_distance <= 150.0) END,
        false, 'verified', 'SESSION_ENDED',
        'Session completed (' || v_hours::TEXT || 'h; passed=' || v_passed || ', cancelled=' || v_cancelled || ').',
        v_now
    );

    INSERT INTO public.audit_logs (
        institution_id, actor_id, actor_role, action, resource_type, resource_id,
        entity_type, entity_id, new_values, status
    ) VALUES (
        v_session.institution_id, v_uid::TEXT, v_role, 'INTERNSHIP_SESSION_ENDED',
        'AttendanceSession', v_session.id::TEXT, 'AttendanceSession', v_session.id::TEXT,
        v_summary, 'SUCCESS'
    );

    RETURN jsonb_build_object(
        'session', row_to_json(v_session),
        'summary', v_summary
    );
END;
$$;

-- 11. Student & Supervisor Session Progress RPC (3 Checks + Anti-Prediction Masking)
CREATE OR REPLACE FUNCTION public.get_student_attendance_session_progress(
    p_student_id UUID,
    p_target_date DATE DEFAULT CURRENT_DATE
)
RETURNS JSONB AS $$
DECLARE
    v_caller UUID := auth.uid();
    v_caller_role TEXT;
    v_is_student BOOLEAN;
    v_session public.attendance_sessions;
    v_has_session BOOLEAN := false;
    v_checks JSONB := '[]'::jsonb;
    v_total INT := 0;
    v_inside INT := 0;
    v_outside INT := 0;
    v_tech_fail INT := 0;
    v_missed INT := 0;
    v_cancelled INT := 0;
    v_final_status TEXT := 'NOT_STARTED';
BEGIN
    IF v_caller IS NULL THEN
        RAISE EXCEPTION 'UNAUTHORIZED: Authentication required.';
    END IF;

    v_caller_role := public.get_auth_user_role();
    v_is_student := (v_caller_role = 'student' OR (v_caller = p_student_id AND v_caller_role NOT IN ('mentor', 'hod', 'admin', 'super_admin', 'platform_super_admin')));

    IF v_caller <> p_student_id AND v_caller_role NOT IN ('mentor', 'hod', 'admin', 'super_admin', 'platform_super_admin') THEN
        RAISE EXCEPTION 'FORBIDDEN: Unauthorized access to student verification progress.';
    END IF;

    -- Find active session first, else session on p_target_date
    SELECT * INTO v_session
    FROM public.attendance_sessions
    WHERE student_id = p_student_id
      AND (session_status = 'ACTIVE' OR session_date = p_target_date)
    ORDER BY (session_status = 'ACTIVE') DESC, created_at DESC
    LIMIT 1;
    v_has_session := FOUND;

    IF v_has_session AND v_session.session_status = 'ACTIVE' THEN
        PERFORM public.process_due_verification_checks(v_session.id);
        SELECT * INTO v_session FROM public.attendance_sessions WHERE id = v_session.id;
    END IF;

    SELECT
        COALESCE(jsonb_agg(
            jsonb_build_object(
                'id', s.id,
                'session_id', s.session_id,
                'check_index', s.check_index,
                'status', s.status,
                'result_state', s.result_state,
                'distance_meters', s.distance_meters,
                'completed_at', s.completed_at,
                'cancelled_at', s.cancelled_at,
                'failure_reason', s.failure_reason,
                'window_start', CASE WHEN v_is_student AND s.status = 'SCHEDULED' THEN NULL ELSE s.window_start END,
                'window_end', CASE WHEN v_is_student AND s.status = 'SCHEDULED' THEN NULL ELSE s.window_end END
            )
            ORDER BY s.check_index ASC
        ), '[]'::jsonb),
        COUNT(*),
        COUNT(*) FILTER (WHERE s.result_state IN ('PASS', 'WITHIN_GEOFENCE')),
        COUNT(*) FILTER (WHERE s.result_state IN ('OUTSIDE', 'OUTSIDE_GEOFENCE')),
        COUNT(*) FILTER (WHERE s.result_state IN ('GPS_UNAVAILABLE', 'LOCATION_UNAVAILABLE', 'PERMISSION_DENIED', 'NETWORK_UNAVAILABLE')),
        COUNT(*) FILTER (WHERE s.result_state = 'MISSED'),
        COUNT(*) FILTER (WHERE s.status = 'CANCELLED')
    INTO v_checks, v_total, v_inside, v_outside, v_tech_fail, v_missed, v_cancelled
    FROM public.verification_schedules s
    WHERE (v_has_session AND s.session_id = v_session.id)
       OR (NOT v_has_session AND s.student_id = p_student_id AND s.target_date = p_target_date AND s.check_index BETWEEN 1 AND 3);

    IF NOT v_has_session THEN
        v_final_status := 'NOT_STARTED';
    ELSIF v_session.session_status = 'COMPLETED' THEN
        IF v_outside > 0 THEN v_final_status := 'ABSENT';
        ELSIF v_tech_fail > 0 OR v_missed > 0 THEN v_final_status := 'PENDING_REVIEW';
        ELSIF v_inside = 3 THEN v_final_status := 'PRESENT';
        ELSE v_final_status := 'COMPLETED';
        END IF;
    ELSE
        IF v_outside > 0 THEN v_final_status := 'ABSENT';
        ELSIF v_tech_fail > 0 OR v_missed > 0 THEN v_final_status := 'PENDING_REVIEW';
        ELSIF v_total = 3 AND v_inside = 3 THEN v_final_status := 'PRESENT';
        ELSE v_final_status := 'IN_PROGRESS';
        END IF;
    END IF;

    RETURN jsonb_build_object(
        'student_id', p_student_id,
        'target_date', p_target_date,
        'has_session', v_has_session,
        'session', CASE WHEN v_has_session THEN row_to_json(v_session)::jsonb ELSE NULL END,
        'geofence', public.get_canonical_geofence(),
        'total_checks', CASE WHEN v_has_session THEN 3 ELSE v_total END,
        'completed_checks', v_inside + v_outside + v_tech_fail + v_missed,
        'inside_count', v_inside,
        'outside_count', v_outside,
        'technical_failure_count', v_tech_fail,
        'missed_count', v_missed,
        'cancelled_count', v_cancelled,
        'attendance_status', v_final_status,
        'checks', v_checks
    );
END;
$$ LANGUAGE plpgsql;

-- 12. Supervisor Oversight RPC (HOD = Institution-Wide; Mentor = Assigned/Department Students Only)
CREATE OR REPLACE FUNCTION public.get_supervisor_session_oversight(
    p_department_code TEXT DEFAULT NULL,
    p_target_date DATE DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_role TEXT;
    v_caller_prof RECORD;
    v_sessions JSONB := '[]'::jsonb;
    v_alerts JSONB := '[]'::jsonb;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'UNAUTHORIZED: Authentication required.';
    END IF;
    v_role := public.get_auth_user_role();
    IF v_role NOT IN ('hod', 'admin', 'super_admin', 'platform_super_admin', 'mentor') THEN
        RAISE EXCEPTION 'FORBIDDEN: Supervisor privileges required.';
    END IF;

    SELECT id, mentor_id, department_code, institution_id INTO v_caller_prof
    FROM public.profiles WHERE id = v_uid LIMIT 1;

    -- Keep scheduled/expired windows synchronized server-side
    PERFORM public.process_due_verification_checks(NULL);

    SELECT COALESCE(jsonb_agg(
        jsonb_build_object(
            'id', s.id,
            'student_id', s.student_id,
            'register_number', sp.student_id,
            'student_name', COALESCE(sp.full_name, s.student_name, 'Student'),
            'department_code', COALESCE(sp.department_code, s.department_code),
            'mentor_id', sp.mentor_id,
            'session_date', s.session_date,
            'session_status', s.session_status,
            'status', s.status,
            'started_at', COALESCE(s.started_at, s.check_in_at),
            'ended_at', COALESCE(s.ended_at, s.check_out_at),
            'total_hours', s.total_hours,
            'start_distance_meters', COALESCE(s.start_distance_meters, s.check_in_distance_meters),
            'end_distance_meters', COALESCE(s.end_distance_meters, s.check_out_distance_meters),
            'checks_total', 3,
            'checks_completed', s.checks_completed,
            'checks_passed', s.checks_passed,
            'checks_outside', s.checks_outside,
            'checks_failed', s.checks_failed,
            'checks_missed', s.checks_missed,
            'summary_json', s.summary_json,
            'checks', COALESCE((
                SELECT jsonb_agg(
                    jsonb_build_object(
                        'id', vs.id,
                        'check_index', vs.check_index,
                        'status', vs.status,
                        'result_state', vs.result_state,
                        'distance_meters', vs.distance_meters,
                        'window_start', vs.window_start,
                        'window_end', vs.window_end,
                        'completed_at', vs.completed_at,
                        'cancelled_at', vs.cancelled_at,
                        'failure_reason', vs.failure_reason
                    ) ORDER BY vs.check_index ASC
                )
                FROM public.verification_schedules vs
                WHERE vs.session_id = s.id
                   OR (vs.session_id IS NULL AND vs.student_id = s.student_id AND vs.target_date = s.session_date AND vs.check_index BETWEEN 1 AND 3)
            ), '[]'::jsonb)
        )
        ORDER BY (s.session_status = 'ACTIVE') DESC, COALESCE(s.started_at, s.check_in_at, s.created_at) DESC
    ), '[]'::jsonb)
    INTO v_sessions
    FROM public.attendance_sessions s
    JOIN public.profiles sp ON sp.id = s.student_id
    WHERE (p_target_date IS NULL OR s.session_date = p_target_date)
      AND (p_department_code IS NULL OR p_department_code = 'ALL' OR sp.department_code = p_department_code)
      AND (
          v_role IN ('hod', 'admin', 'super_admin', 'platform_super_admin')
          OR (
              v_role = 'mentor'
              AND (
                  (v_caller_prof.mentor_id IS NOT NULL AND sp.mentor_id = v_caller_prof.mentor_id)
                  OR EXISTS (
                      SELECT 1 FROM public.internship_assignments ia
                      WHERE ia.student_id = sp.id AND ia.mentor_id = v_uid AND ia.status = 'active'
                  )
              )
          )
      );

    SELECT COALESCE(jsonb_agg(
        jsonb_build_object(
            'id', lv.id,
            'session_id', lv.session_id,
            'student_id', lv.student_id,
            'student_name', sp.full_name,
            'register_number', sp.student_id,
            'event_type', lv.event_type,
            'verification_result', lv.verification_result,
            'distance_meters', lv.distance_to_center_meters,
            'remarks', lv.remarks,
            'verified_at', COALESCE(lv.verified_at, lv.created_at)
        )
        ORDER BY COALESCE(lv.verified_at, lv.created_at) DESC
    ), '[]'::jsonb)
    INTO v_alerts
    FROM (
        SELECT * FROM public.location_verifications
        WHERE verification_result IN ('OUTSIDE_GEOFENCE', 'OUTSIDE', 'GPS_UNAVAILABLE', 'LOCATION_UNAVAILABLE', 'PERMISSION_DENIED', 'NETWORK_UNAVAILABLE', 'MISSED')
        ORDER BY COALESCE(verified_at, created_at) DESC
        LIMIT 50
    ) lv
    JOIN public.profiles sp ON sp.id = lv.student_id
    WHERE v_role IN ('hod', 'admin', 'super_admin', 'platform_super_admin')
       OR (
           v_role = 'mentor'
           AND (
               (v_caller_prof.mentor_id IS NOT NULL AND sp.mentor_id = v_caller_prof.mentor_id)
               OR EXISTS (
                   SELECT 1 FROM public.internship_assignments ia
                   WHERE ia.student_id = sp.id AND ia.mentor_id = v_uid AND ia.status = 'active'
               )
           )
       );

    RETURN jsonb_build_object(
        'sessions', v_sessions,
        'alerts', v_alerts,
        'geofence', public.get_canonical_geofence()
    );
END;
$$;
