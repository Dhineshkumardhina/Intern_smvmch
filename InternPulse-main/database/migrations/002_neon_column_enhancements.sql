-- ==============================================================================
-- 002: Additional compatibility columns and reporting views on Neon Postgres
-- ==============================================================================

ALTER TABLE public.location_verifications
    ADD COLUMN IF NOT EXISTS verification_result VARCHAR(40),
    ADD COLUMN IF NOT EXISTS within_monitoring_window BOOLEAN DEFAULT true,
    ADD COLUMN IF NOT EXISTS consent_verified BOOLEAN DEFAULT true;

CREATE INDEX IF NOT EXISTS idx_verifications_result ON public.location_verifications(verification_result);

CREATE OR REPLACE VIEW public.attendance_records AS
SELECT
    s.id,
    s.assignment_id,
    s.student_id,
    s.session_date AS date,
    s.check_in_at,
    s.check_out_at,
    s.total_hours,
    s.status,
    s.is_verified,
    s.notes,
    s.created_at,
    s.updated_at
FROM public.attendance_sessions s;

CREATE OR REPLACE VIEW public.verification_logs AS
SELECT
    v.id,
    v.session_id,
    v.assignment_id,
    v.student_id,
    v.location_id,
    v.event_type,
    v.requested_at,
    v.responded_at,
    v.captured_latitude,
    v.captured_longitude,
    v.accuracy_meters,
    v.distance_to_center_meters,
    v.is_within_geofence,
    v.is_mock_location,
    v.status,
    v.verification_result,
    v.remarks,
    v.verified_at,
    v.created_at
FROM public.location_verifications v;
