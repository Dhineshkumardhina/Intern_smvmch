-- =============================================================================
-- Migration 016: Preserve location_change_history on Custom Location Deletion
-- =============================================================================
-- Previously, location_change_history.location_id had ON DELETE CASCADE while
-- fn_protect_location_change_history_immutable() blocked all DELETEs, making it
-- impossible to delete any custom location that had a creation history row.
-- Changing the FK to ON DELETE SET NULL (and permitting only that nullification
-- in the immutability trigger) allows clean deletion of non-permanent locations
-- while keeping the audit history immutable.
-- =============================================================================

ALTER TABLE public.location_change_history
    ALTER COLUMN location_id DROP NOT NULL;

ALTER TABLE public.location_change_history
    DROP CONSTRAINT IF EXISTS location_change_history_location_id_fkey;

ALTER TABLE public.location_change_history
    ADD CONSTRAINT location_change_history_location_id_fkey
    FOREIGN KEY (location_id) REFERENCES public.internship_locations(id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION public.fn_protect_location_change_history_immutable()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'UPDATE'
       AND OLD.location_id IS NOT NULL
       AND NEW.location_id IS NULL
       AND NEW.change_type IS NOT DISTINCT FROM OLD.change_type
       AND NEW.previous_state IS NOT DISTINCT FROM OLD.previous_state
       AND NEW.new_state IS NOT DISTINCT FROM OLD.new_state
       AND NEW.remarks IS NOT DISTINCT FROM OLD.remarks
       AND NEW.changed_by IS NOT DISTINCT FROM OLD.changed_by THEN
        RETURN NEW;
    END IF;

    RAISE EXCEPTION 'IMMUTABLE_AUDIT_HISTORY: Location change history records cannot be modified or deleted.';
END;
$$ LANGUAGE plpgsql;
