-- =============================================================================
-- Migration 012: HOD-Initiated Schedule Check for Specific Students
-- =============================================================================
-- Allows an authorized HOD or Admin to immediately trigger (or schedule at a
-- chosen delay) a geofence verification check for a specific student.
-- - If the student has a pending SCHEDULED check in today's active session,
--   that check is moved to the HOD-requested window (OPEN immediately if delay=0).
-- - Otherwise, a new HOD-initiated spot check is inserted into
--   public.verification_schedules for today.
-- - Notifies the student and writes an immutable audit log entry.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.hod_trigger_student_check(
    p_student_identifier TEXT,
    p_delay_minutes INT DEFAULT 0,
    p_window_minutes INT DEFAULT 15,
    p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    v_caller UUID := auth.uid();
    v_caller_role TEXT;
    v_caller_profile RECORD;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_today DATE := (v_now AT TIME ZONE 'Asia/Kolkata')::DATE;
    v_clean_id TEXT := TRIM(COALESCE(p_student_identifier, ''));
    v_student_profile RECORD;
    v_session RECORD;
    v_has_active_session BOOLEAN := false;
    v_pending_sched_id UUID := NULL;
    v_sched public.verification_schedules;
    v_delay INT := GREATEST(0, LEAST(COALESCE(p_delay_minutes, 0), 240));
    v_window INT := GREATEST(5, LEAST(COALESCE(p_window_minutes, 15), 30));
    v_start TIMESTAMPTZ;
    v_end TIMESTAMPTZ;
    v_new_status TEXT;
    v_next_index INT;
    v_action_mode TEXT;
    v_reason_text TEXT;
BEGIN
    IF v_caller IS NULL THEN
        RAISE EXCEPTION 'UNAUTHORIZED: Authentication required.';
    END IF;

    v_caller_role := public.get_auth_user_role();
    IF v_caller_role NOT IN ('hod', 'admin', 'super_admin', 'platform_super_admin') THEN
        RAISE EXCEPTION 'FORBIDDEN: Only an authorized HOD or Admin can trigger a student schedule check.';
    END IF;

    IF v_clean_id = '' THEN
        RAISE EXCEPTION 'INVALID_INPUT: Student identifier is required.';
    END IF;

    SELECT id, full_name, role, institution_id, department_code
    INTO v_caller_profile
    FROM public.profiles
    WHERE id = v_caller
    LIMIT 1;

    -- Resolve target student profile by UUID, student_id, register_number, or email
    SELECT p.id, p.full_name, p.student_id, p.email, p.department_code, p.institution_id
    INTO v_student_profile
    FROM public.profiles p
    LEFT JOIN public.students s
      ON s.profile_id = p.id
      OR (p.student_id IS NOT NULL AND LOWER(COALESCE(s.student_id, '')) = LOWER(p.student_id))
      OR (p.email IS NOT NULL AND LOWER(COALESCE(s.email, '')) = LOWER(p.email))
    WHERE p.role = 'student'
      AND (
          p.id::TEXT = v_clean_id
          OR LOWER(COALESCE(p.student_id, '')) = LOWER(v_clean_id)
          OR LOWER(COALESCE(p.email, '')) = LOWER(v_clean_id)
          OR LOWER(COALESCE(s.student_id, '')) = LOWER(v_clean_id)
          OR LOWER(COALESCE(s.register_number, '')) = LOWER(v_clean_id)
      )
    LIMIT 1;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'STUDENT_NOT_FOUND: No active student profile found for "%".', v_clean_id;
    END IF;

    -- Check if student has an active session today
    SELECT *
    INTO v_session
    FROM public.attendance_sessions
    WHERE student_id = v_student_profile.id
      AND session_status = 'ACTIVE'
    ORDER BY created_at DESC
    LIMIT 1;
    v_has_active_session := FOUND;

    v_start := v_now + (v_delay || ' minutes')::INTERVAL;
    v_end := v_start + (v_window || ' minutes')::INTERVAL;
    v_new_status := CASE WHEN v_delay = 0 THEN 'OPEN' ELSE 'SCHEDULED' END;
    v_reason_text := NULLIF(TRIM(COALESCE(p_reason, '')), '');

    -- If the student has an existing pending SCHEDULED check in today's active session, pull/update it
    IF v_has_active_session THEN
        SELECT id
        INTO v_pending_sched_id
        FROM public.verification_schedules
        WHERE session_id = v_session.id
          AND status = 'SCHEDULED'
          AND completed_at IS NULL
        ORDER BY check_index ASC
        LIMIT 1
        FOR UPDATE;
    END IF;

    IF v_pending_sched_id IS NOT NULL THEN
        UPDATE public.verification_schedules
        SET scheduled_for = v_start,
            window_start = v_start,
            window_end = v_end,
            status = v_new_status,
            failure_reason = NULL,
            updated_at = v_now
        WHERE id = v_pending_sched_id
        RETURNING * INTO v_sched;

        v_action_mode := CASE WHEN v_delay = 0 THEN 'TRIGGERED_EXISTING_NOW' ELSE 'RESCHEDULED_EXISTING' END;
    ELSE
        SELECT COALESCE(MAX(check_index), 0) + 1
        INTO v_next_index
        FROM public.verification_schedules
        WHERE student_id = v_student_profile.id
          AND target_date = v_today;

        INSERT INTO public.verification_schedules (
            id, session_id, assignment_id, student_id, target_date, check_index,
            scheduled_for, window_start, window_end, status, created_by
        ) VALUES (
            gen_random_uuid(),
            CASE WHEN v_has_active_session THEN v_session.id ELSE NULL END,
            CASE WHEN v_has_active_session THEN v_session.assignment_id ELSE NULL END,
            v_student_profile.id,
            v_today,
            v_next_index,
            v_start,
            v_start,
            v_end,
            v_new_status,
            v_caller
        )
        RETURNING * INTO v_sched;

        IF v_has_active_session THEN
            UPDATE public.attendance_sessions
            SET checks_total = GREATEST(COALESCE(checks_total, 3), v_next_index),
                updated_at = v_now
            WHERE id = v_session.id;
        END IF;

        v_action_mode := CASE WHEN v_delay = 0 THEN 'CREATED_SPOT_CHECK_NOW' ELSE 'CREATED_SCHEDULED_CHECK' END;
    END IF;

    -- Notify the student
    INSERT INTO public.notifications (
        institution_id, recipient_id, sender_id, title, message,
        notification_type, category, payload
    ) VALUES (
        COALESCE(v_student_profile.institution_id, v_caller_profile.institution_id, 'a0000000-0000-0000-0000-000000000001'::uuid),
        v_student_profile.id,
        v_caller,
        CASE WHEN v_delay = 0 THEN 'HOD Geofence Check Active Now' ELSE 'HOD Geofence Check Scheduled' END,
        COALESCE(v_caller_profile.full_name, 'Your HOD') ||
            CASE WHEN v_delay = 0
                 THEN ' triggered an immediate geofence verification check (Check #' || v_sched.check_index || ', ' || v_window || ' min window).'
                 ELSE ' scheduled a geofence verification check (Check #' || v_sched.check_index || ') in ' || v_delay || ' min (' || v_window || ' min window).'
            END ||
            CASE WHEN v_reason_text IS NOT NULL THEN ' Note: ' || v_reason_text ELSE '' END,
        'hod_schedule_check',
        'attendance',
        jsonb_build_object(
            'schedule_id', v_sched.id,
            'check_index', v_sched.check_index,
            'action_mode', v_action_mode,
            'delay_minutes', v_delay,
            'window_minutes', v_window,
            'reason', v_reason_text
        )
    );

    -- Write immutable audit log
    INSERT INTO public.audit_logs (
        institution_id, actor_id, actor_role, action, resource_type, resource_id,
        entity_type, entity_id, new_values, status
    ) VALUES (
        COALESCE(v_student_profile.institution_id, v_caller_profile.institution_id, 'a0000000-0000-0000-0000-000000000001'::uuid),
        v_caller::TEXT,
        v_caller_role,
        'HOD_MANUAL_SCHEDULE_CHECK',
        'VerificationSchedule',
        v_sched.id::TEXT,
        'VerificationSchedule',
        v_sched.id::TEXT,
        jsonb_build_object(
            'student_profile_id', v_student_profile.id,
            'student_id', v_student_profile.student_id,
            'student_name', v_student_profile.full_name,
            'check_index', v_sched.check_index,
            'status', v_sched.status,
            'window_start', v_sched.window_start,
            'window_end', v_sched.window_end,
            'action_mode', v_action_mode,
            'reason', v_reason_text
        ),
        'SUCCESS'
    );

    RETURN jsonb_build_object(
        'triggered', true,
        'action_mode', v_action_mode,
        'student_profile_id', v_student_profile.id,
        'student_id', COALESCE(v_student_profile.student_id, v_clean_id),
        'student_name', v_student_profile.full_name,
        'schedule', jsonb_build_object(
            'id', v_sched.id,
            'session_id', v_sched.session_id,
            'check_index', v_sched.check_index,
            'status', v_sched.status,
            'window_start', v_sched.window_start,
            'window_end', v_sched.window_end
        ),
        'message', CASE WHEN v_delay = 0
            THEN 'Check #' || v_sched.check_index || ' is now OPEN for ' || v_student_profile.full_name || ' (' || v_window || ' min window).'
            ELSE 'Check #' || v_sched.check_index || ' scheduled for ' || v_student_profile.full_name || ' in ' || v_delay || ' min.'
        END
    );
END;
$$;

-- Ensure get_student_attendance_session_progress includes HOD-initiated spot checks (>3 or pre-session)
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
       OR (NOT v_has_session AND s.student_id = p_student_id AND s.target_date = p_target_date);

    IF NOT v_has_session THEN
        v_final_status := 'NOT_STARTED';
    ELSIF v_session.session_status = 'COMPLETED' THEN
        IF v_outside > 0 THEN v_final_status := 'ABSENT';
        ELSIF v_tech_fail > 0 OR v_missed > 0 THEN v_final_status := 'PENDING_REVIEW';
        ELSIF v_inside >= GREATEST(3, v_total) THEN v_final_status := 'PRESENT';
        ELSE v_final_status := 'COMPLETED';
        END IF;
    ELSE
        IF v_outside > 0 THEN v_final_status := 'ABSENT';
        ELSIF v_tech_fail > 0 OR v_missed > 0 THEN v_final_status := 'PENDING_REVIEW';
        ELSIF v_total >= 3 AND v_inside >= v_total THEN v_final_status := 'PRESENT';
        ELSE v_final_status := 'IN_PROGRESS';
        END IF;
    END IF;

    RETURN jsonb_build_object(
        'student_id', p_student_id,
        'target_date', p_target_date,
        'has_session', v_has_session,
        'session', CASE WHEN v_has_session THEN row_to_json(v_session)::jsonb ELSE NULL END,
        'geofence', public.get_student_geofence(p_student_id),
        'total_checks', CASE WHEN v_has_session THEN GREATEST(3, v_total) ELSE v_total END,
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
