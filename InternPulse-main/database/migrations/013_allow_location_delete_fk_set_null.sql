-- =============================================================================
-- Migration 013: Allow FK ON DELETE SET NULL on location_verifications.location_id
-- =============================================================================
-- Preserves full immutability of location_verifications telemetry/results while
-- allowing non-permanent internship_locations to be deleted cleanly when
-- PostgreSQL cascades ON DELETE SET NULL to location_verifications.location_id.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.fn_protect_location_verifications_immutable()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'UPDATE'
       AND OLD.location_id IS NOT NULL
       AND NEW.location_id IS NULL
       AND NEW.student_id IS NOT DISTINCT FROM OLD.student_id
       AND NEW.session_id IS NOT DISTINCT FROM OLD.session_id
       AND NEW.event_type IS NOT DISTINCT FROM OLD.event_type
       AND NEW.captured_latitude IS NOT DISTINCT FROM OLD.captured_latitude
       AND NEW.captured_longitude IS NOT DISTINCT FROM OLD.captured_longitude
       AND NEW.distance_to_center_meters IS NOT DISTINCT FROM OLD.distance_to_center_meters
       AND NEW.is_within_geofence IS NOT DISTINCT FROM OLD.is_within_geofence
       AND NEW.status IS NOT DISTINCT FROM OLD.status
       AND NEW.verification_result IS NOT DISTINCT FROM OLD.verification_result
       AND NEW.remarks IS NOT DISTINCT FROM OLD.remarks
       AND NEW.verified_at IS NOT DISTINCT FROM OLD.verified_at THEN
        RETURN NEW;
    END IF;

    RAISE EXCEPTION 'IMMUTABLE_VERIFICATION_LOG: Location verification records are immutable and cannot be modified or deleted.';
END;
$$ LANGUAGE plpgsql;
