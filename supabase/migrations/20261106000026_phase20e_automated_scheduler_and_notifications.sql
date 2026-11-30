-- ==============================================================================
-- PHASE 20E: AUTOMATED ATTENDANCE SCHEDULER & NOTIFICATION ENGINE MIGRATION
-- Sri Manakula Vinayagar Engineering College (SMVEC)
--
-- Capabilities:
-- 1. Automated Attendance-Window Transitions (SCHEDULED -> OPEN -> MISSED)
-- 2. Concurrency Safety: FOR UPDATE SKIP LOCKED row locking
-- 3. Idempotent Notification Dispatch with unique deduplication_key
-- 4. Multi-Role Notification Routing (Student, Mentor, HOD escalation)
-- 5. Transition Audit Logging Table (window_transition_logs)
-- 6. pg_cron Scheduled Job Setup (1-minute execution cadence)
-- ==============================================================================

-- 1. Create Window Transition Audit Log Table
CREATE TABLE IF NOT EXISTS public.window_transition_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    executed_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    windows_opened INT NOT NULL DEFAULT 0,
    windows_marked_missed INT NOT NULL DEFAULT 0,
    notifications_dispatched INT NOT NULL DEFAULT 0,
    execution_duration_ms INT NOT NULL DEFAULT 0,
    status VARCHAR(20) NOT NULL DEFAULT 'SUCCESS',
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_window_transition_logs_executed 
    ON public.window_transition_logs(executed_at DESC);

-- Enable RLS on audit table
ALTER TABLE public.window_transition_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "transition_logs_admin_hod_audit" ON public.window_transition_logs;
CREATE POLICY "transition_logs_admin_hod_audit" ON public.window_transition_logs
    FOR SELECT TO authenticated
    USING (
        public.get_auth_user_role() IN ('admin', 'super_admin', 'hod', 'platform_super_admin')
    );

-- 2. Upgraded Stored Procedure: process_window_transitions
CREATE OR REPLACE FUNCTION public.process_window_transitions(
    p_current_timestamp TIMESTAMPTZ DEFAULT timezone('utc'::text, now())
)
RETURNS JSONB AS $$
DECLARE
    v_start_time TIMESTAMPTZ;
    v_end_time TIMESTAMPTZ;
    v_duration_ms INT := 0;
    v_opened_count INT := 0;
    v_missed_count INT := 0;
    v_notif_count INT := 0;
    v_rec RECORD;
    v_mentor_id UUID;
    v_hod_id UUID;
    v_dept_code VARCHAR(50);
    v_missed_total INT := 0;
BEGIN
    v_start_time := clock_timestamp();

    -- A. Transition SCHEDULED windows to OPEN when window_start arrives
    FOR v_rec IN 
        SELECT s.id, s.student_id, s.assignment_id, s.window_start, s.window_end,
               a.mentor_id, a.department_code
        FROM public.verification_schedules s
        LEFT JOIN public.internship_assignments a ON a.id = s.assignment_id
        WHERE s.status IN ('SCHEDULED', 'pending')
          AND s.window_start <= p_current_timestamp
          AND s.window_end > p_current_timestamp
        FOR UPDATE OF s SKIP LOCKED
    LOOP
        -- Update schedule state to OPEN
        UPDATE public.verification_schedules
        SET status = 'OPEN',
            notification_dispatched_at = p_current_timestamp,
            updated_at = p_current_timestamp
        WHERE id = v_rec.id;

        -- Idempotently insert prompt notification for student
        INSERT INTO public.notifications (
            recipient_id,
            title,
            message,
            notification_type,
            category,
            priority,
            action_url,
            delivery_status,
            deduplication_key,
            payload
        ) VALUES (
            v_rec.student_id,
            'Internship Location Verification Prompt',
            'A 15-minute verification window is now open. Please submit your workplace location.',
            'verification_request',
            'ATTENDANCE_PROMPT',
            'NORMAL',
            '/student/attendance',
            'PENDING',
            'sched_open_' || v_rec.id::text,
            jsonb_build_object(
                'schedule_id', v_rec.id,
                'assignment_id', v_rec.assignment_id,
                'window_start', v_rec.window_start,
                'window_end', v_rec.window_end,
                'department_code', v_rec.department_code
            )
        )
        ON CONFLICT (recipient_id, deduplication_key) DO NOTHING;

        v_opened_count := v_opened_count + 1;
        v_notif_count := v_notif_count + 1;
    END LOOP;

    -- B. Transition unattended OPEN windows to MISSED when window_end expires
    FOR v_rec IN
        SELECT s.id, s.student_id, s.assignment_id, s.window_start, s.window_end,
               a.mentor_id, a.department_code
        FROM public.verification_schedules s
        LEFT JOIN public.internship_assignments a ON a.id = s.assignment_id
        WHERE s.status = 'OPEN'
          AND s.window_end <= p_current_timestamp
        FOR UPDATE OF s SKIP LOCKED
    LOOP
        -- Update schedule state to MISSED
        UPDATE public.verification_schedules
        SET status = 'MISSED',
            missed_reason = 'Student did not submit location telemetry during the open window.',
            updated_at = p_current_timestamp
        WHERE id = v_rec.id;

        -- 1. Notify student about missed window
        INSERT INTO public.notifications (
            recipient_id,
            title,
            message,
            notification_type,
            category,
            priority,
            action_url,
            delivery_status,
            deduplication_key,
            payload
        ) VALUES (
            v_rec.student_id,
            'Missed Verification Window',
            'A scheduled location verification window closed without telemetry submission. Please ensure your device is active during work hours.',
            'missed_verification',
            'ATTENDANCE_PROMPT',
            'NORMAL',
            '/student/attendance',
            'PENDING',
            'sched_missed_std_' || v_rec.id::text,
            jsonb_build_object(
                'schedule_id', v_rec.id,
                'assignment_id', v_rec.assignment_id,
                'window_start', v_rec.window_start,
                'window_end', v_rec.window_end,
                'department_code', v_rec.department_code
            )
        )
        ON CONFLICT (recipient_id, deduplication_key) DO NOTHING;
        v_notif_count := v_notif_count + 1;

        -- 2. Notify assigned faculty mentor
        IF v_rec.mentor_id IS NOT NULL THEN
            INSERT INTO public.notifications (
                recipient_id,
                title,
                message,
                notification_type,
                category,
                priority,
                action_url,
                delivery_status,
                deduplication_key,
                payload
            ) VALUES (
                v_rec.mentor_id,
                'Student Missed Verification Alert',
                'Your assigned student did not respond during a scheduled 15-minute verification window.',
                'missed_verification',
                'ATTENDANCE_PROMPT',
                'NORMAL',
                '/mentor/attendance',
                'PENDING',
                'sched_missed_mentor_' || v_rec.id::text,
                jsonb_build_object(
                    'schedule_id', v_rec.id,
                    'assignment_id', v_rec.assignment_id,
                    'student_id', v_rec.student_id,
                    'window_start', v_rec.window_start,
                    'window_end', v_rec.window_end,
                    'department_code', v_rec.department_code
                )
            )
            ON CONFLICT (recipient_id, deduplication_key) DO NOTHING;
            v_notif_count := v_notif_count + 1;
        END IF;

        -- 3. Check cumulative missed windows count for HOD escalation
        SELECT COUNT(*) INTO v_missed_total
        FROM public.verification_schedules
        WHERE student_id = v_rec.student_id
          AND status = 'MISSED'
          AND target_date = (p_current_timestamp AT TIME ZONE 'Asia/Kolkata')::date;

        -- Escalate to HOD if student has 3 or more missed windows today
        IF v_missed_total >= 3 AND v_rec.department_code IS NOT NULL THEN
            SELECT id INTO v_hod_id
            FROM public.profiles
            WHERE role = 'hod'
              AND is_active = true
              AND department_code = v_rec.department_code
            LIMIT 1;

            IF v_hod_id IS NOT NULL THEN
                INSERT INTO public.notifications (
                    recipient_id,
                    title,
                    message,
                    notification_type,
                    category,
                    priority,
                    action_url,
                    delivery_status,
                    deduplication_key,
                    payload
                ) VALUES (
                    v_hod_id,
                    'HOD Escalation: Repeated Missed Verifications',
                    format('A student in %s has missed %s verification windows today. Faculty intervention may be required.', v_rec.department_code, v_missed_total),
                    'missed_verification',
                    'VIOLATION',
                    'HIGH',
                    '/hod/analytics',
                    'PENDING',
                    'sched_missed_hod_escalate_' || v_rec.student_id::text || '_' || (p_current_timestamp AT TIME ZONE 'Asia/Kolkata')::date::text,
                    jsonb_build_object(
                        'student_id', v_rec.student_id,
                        'department_code', v_rec.department_code,
                        'missed_today_count', v_missed_total
                    )
                )
                ON CONFLICT (recipient_id, deduplication_key) DO NOTHING;
                v_notif_count := v_notif_count + 1;
            END IF;
        END IF;

        v_missed_count := v_missed_count + 1;
    END LOOP;

    v_end_time := clock_timestamp();
    v_duration_ms := EXTRACT(MILLISECONDS FROM (v_end_time - v_start_time))::INT;

    -- Record transition audit entry
    INSERT INTO public.window_transition_logs (
        executed_at,
        windows_opened,
        windows_marked_missed,
        notifications_dispatched,
        execution_duration_ms,
        status
    ) VALUES (
        p_current_timestamp,
        v_opened_count,
        v_missed_count,
        v_notif_count,
        v_duration_ms,
        'SUCCESS'
    );

    RETURN jsonb_build_object(
        'timestamp', p_current_timestamp,
        'windows_opened', v_opened_count,
        'windows_marked_missed', v_missed_count,
        'notifications_dispatched', v_notif_count,
        'duration_ms', v_duration_ms,
        'status', 'SUCCESS'
    );
EXCEPTION WHEN OTHERS THEN
    v_end_time := clock_timestamp();
    v_duration_ms := EXTRACT(MILLISECONDS FROM (v_end_time - v_start_time))::INT;

    INSERT INTO public.window_transition_logs (
        executed_at,
        windows_opened,
        windows_marked_missed,
        notifications_dispatched,
        execution_duration_ms,
        status,
        error_message
    ) VALUES (
        p_current_timestamp,
        v_opened_count,
        v_missed_count,
        v_notif_count,
        v_duration_ms,
        'FAILED',
        SQLERRM
    );

    RAISE EXCEPTION 'process_window_transitions execution failure: %', SQLERRM;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.process_window_transitions(TIMESTAMPTZ) TO authenticated;

-- 3. Configure pg_cron Schedule (1-Minute Cadence)
-- Uses safe conditional execution block so environments without pg_cron install smoothly
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_extension WHERE extname = 'pg_cron'
    ) OR EXISTS (
        SELECT 1 FROM pg_available_extensions WHERE name = 'pg_cron'
    ) THEN
        BEGIN
            CREATE EXTENSION IF NOT EXISTS pg_cron;

            -- Remove existing job if already scheduled to ensure idempotency
            PERFORM cron.unschedule('internpulse_window_transitions_cron')
            WHERE EXISTS (
                SELECT 1 FROM cron.job WHERE jobname = 'internpulse_window_transitions_cron'
            );

            -- Schedule process_window_transitions to execute every minute
            PERFORM cron.schedule(
                'internpulse_window_transitions_cron',
                '* * * * *',
                'SELECT public.process_window_transitions();'
            );

            RAISE NOTICE 'pg_cron schedule internpulse_window_transitions_cron configured successfully.';
        EXCEPTION WHEN OTHERS THEN
            RAISE NOTICE 'pg_cron extension or job registration notice: % (Fallback to application runner active)', SQLERRM;
        END;
    ELSE
        RAISE NOTICE 'pg_cron extension not installed in current database cluster. Application runner and scheduled edge workers active.';
    END IF;
END $$;
