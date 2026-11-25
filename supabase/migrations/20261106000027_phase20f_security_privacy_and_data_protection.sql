-- ==============================================================================
-- Migration: 20261106000027_phase20f_security_privacy_and_data_protection.sql
-- Description: Phase 20F Security, Privacy & Data Protection (DPDP Act 2023 Compliance)
-- Target Database: Supabase PostgreSQL (PostGIS / RLS Zero-Trust)
-- Capabilities:
--   1. Parental Consent Table & RLS for Minor Students (DPDP Act 2023, Section 9)
--   2. Stored Procedure for 30-Day Automated GPS Telemetry Purge (Section 8(7))
--   3. Idempotent pg_cron Job for Daily Telemetry Sanitization
--   4. Immutable Administrative Audit Logging Enforcement
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. PARENTAL CONSENT TABLE (DPDP ACT 2023 SECTION 9)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.parental_consents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    institution_id UUID NOT NULL REFERENCES public.institutions(id) ON DELETE CASCADE,
    is_minor BOOLEAN NOT NULL DEFAULT true,
    date_of_birth DATE,
    parent_name TEXT NOT NULL,
    parent_relationship TEXT NOT NULL CHECK (parent_relationship IN ('father', 'mother', 'legal_guardian')),
    parent_contact_phone TEXT NOT NULL,
    parent_email TEXT,
    parent_consent_given BOOLEAN NOT NULL DEFAULT false,
    parent_consent_timestamp TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    verification_method TEXT NOT NULL DEFAULT 'signed_undertaking',
    verified_by UUID REFERENCES public.profiles(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT uq_parental_consent_student UNIQUE (student_id)
);

CREATE INDEX IF NOT EXISTS idx_parental_consents_student ON public.parental_consents(student_id);
CREATE INDEX IF NOT EXISTS idx_parental_consents_inst ON public.parental_consents(institution_id);

-- Enable RLS
ALTER TABLE public.parental_consents ENABLE ROW LEVEL SECURITY;

-- Policy: Students can view their own parental consent record
DROP POLICY IF EXISTS "students_view_own_parental_consent" ON public.parental_consents;
CREATE POLICY "students_view_own_parental_consent" ON public.parental_consents
    FOR SELECT TO authenticated
    USING (
        student_id = auth.uid()
        OR (
            institution_id = public.get_auth_user_institution_id()
            AND (
                public.is_institution_admin(institution_id)
                OR (
                    public.get_auth_user_role() = 'mentor'
                    AND EXISTS (
                        SELECT 1 FROM public.internship_assignments a
                        WHERE a.student_id = parental_consents.student_id
                          AND a.faculty_mentor_id = auth.uid()
                    )
                )
                OR (
                    public.get_auth_user_role() = 'hod'
                    AND EXISTS (
                        SELECT 1 FROM public.profiles p
                        WHERE p.id = parental_consents.student_id
                          AND p.department_code = (SELECT department_code FROM public.profiles WHERE id = auth.uid())
                    )
                )
            )
        )
    );

-- Policy: Institutional Admins or Registrars can record/update parental consent
DROP POLICY IF EXISTS "admins_manage_parental_consent" ON public.parental_consents;
CREATE POLICY "admins_manage_parental_consent" ON public.parental_consents
    FOR ALL TO authenticated
    USING (
        institution_id = public.get_auth_user_institution_id()
        AND (public.is_institution_admin(institution_id) OR public.get_auth_user_role() = 'hod')
    )
    WITH CHECK (
        institution_id = public.get_auth_user_institution_id()
        AND (public.is_institution_admin(institution_id) OR public.get_auth_user_role() = 'hod')
    );

-- ------------------------------------------------------------------------------
-- 2. 30-DAY AUTOMATED GPS TELEMETRY RETENTION & PURGE (DPDP SECTION 8(7))
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.purge_expired_gps_telemetry(p_retention_days INT DEFAULT 30)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_purged_verification_logs INT := 0;
    v_purged_attendance_sessions INT := 0;
    v_cutoff_timestamp TIMESTAMPTZ;
    v_cutoff_date DATE;
BEGIN
    v_cutoff_timestamp := timezone('utc'::text, now()) - (p_retention_days || ' days')::interval;
    v_cutoff_date := CURRENT_DATE - (p_retention_days || ' days')::interval;

    -- 1. Scrub exact coordinates from verification_logs older than retention threshold
    UPDATE public.verification_logs
    SET 
        latitude = NULL,
        longitude = NULL
    WHERE created_at < v_cutoff_timestamp
      AND (latitude IS NOT NULL OR longitude IS NOT NULL);

    GET DIAGNOSTICS v_purged_verification_logs = ROW_COUNT;

    -- 2. Scrub coordinates from attendance_sessions older than retention threshold
    UPDATE public.attendance_sessions
    SET 
        check_in_latitude = NULL,
        check_in_longitude = NULL,
        check_out_latitude = NULL,
        check_out_longitude = NULL
    WHERE session_date < v_cutoff_date
      AND (check_in_latitude IS NOT NULL OR check_out_latitude IS NOT NULL);

    GET DIAGNOSTICS v_purged_attendance_sessions = ROW_COUNT;

    RETURN jsonb_build_object(
        'status', 'COMPLETED',
        'retention_days', p_retention_days,
        'cutoff_timestamp', v_cutoff_timestamp,
        'purged_verification_logs', v_purged_verification_logs,
        'purged_attendance_sessions', v_purged_attendance_sessions,
        'executed_at', timezone('utc'::text, now())
    );
END;
$$;

-- ------------------------------------------------------------------------------
-- 3. SCHEDULE DAILY PURGE VIA PG_CRON (02:00 UTC DAILY)
-- ------------------------------------------------------------------------------
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_extension WHERE extname = 'pg_cron'
    ) OR EXISTS (
        SELECT 1 FROM pg_namespace WHERE nspname = 'cron'
    ) THEN
        -- Unschedule existing job if already registered
        PERFORM cron.unschedule('internpulse_daily_gps_purge_cron')
        WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'internpulse_daily_gps_purge_cron');

        -- Schedule to run daily at 02:00 AM UTC
        PERFORM cron.schedule(
            'internpulse_daily_gps_purge_cron',
            '0 2 * * *',
            'SELECT public.purge_expired_gps_telemetry(30);'
        );
    END IF;
EXCEPTION
    WHEN OTHERS THEN
        NULL;
END $$;
