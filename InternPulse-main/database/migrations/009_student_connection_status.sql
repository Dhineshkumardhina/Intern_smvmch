-- ==============================================================================
-- 009: Student Permission & Connection Telemetry
-- Tracks real student Location & GPS readiness in Neon Postgres so Admin/HOD/Mentor
-- panels show "Connected" only when required permissions are enabled, else "Offline".
-- ==============================================================================

ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS location_permission_granted BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS gps_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS notifications_permission_granted BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS permissions_updated_at TIMESTAMPTZ;

CREATE OR REPLACE FUNCTION public.report_student_connection_status(
    p_location_granted BOOLEAN DEFAULT FALSE,
    p_gps_enabled BOOLEAN DEFAULT FALSE,
    p_notifications_granted BOOLEAN DEFAULT FALSE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_is_connected BOOLEAN := COALESCE(p_location_granted, FALSE) AND COALESCE(p_gps_enabled, FALSE);
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'UNAUTHORIZED: Authentication required.';
    END IF;

    UPDATE public.profiles
    SET
        location_permission_granted = COALESCE(p_location_granted, FALSE),
        gps_enabled = COALESCE(p_gps_enabled, FALSE),
        notifications_permission_granted = COALESCE(p_notifications_granted, FALSE),
        permissions_updated_at = v_now,
        updated_at = v_now
    WHERE id = v_uid;

    RETURN jsonb_build_object(
        'success', TRUE,
        'is_connected', v_is_connected,
        'location_permission_granted', COALESCE(p_location_granted, FALSE),
        'gps_enabled', COALESCE(p_gps_enabled, FALSE),
        'notifications_permission_granted', COALESCE(p_notifications_granted, FALSE),
        'permissions_updated_at', v_now
    );
END;
$$;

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
            'is_connected', (COALESCE(sp.location_permission_granted, FALSE) AND COALESCE(sp.gps_enabled, FALSE)),
            'location_permission_granted', COALESCE(sp.location_permission_granted, FALSE),
            'gps_enabled', COALESCE(sp.gps_enabled, FALSE),
            'notifications_permission_granted', COALESCE(sp.notifications_permission_granted, FALSE),
            'permissions_updated_at', sp.permissions_updated_at,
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
