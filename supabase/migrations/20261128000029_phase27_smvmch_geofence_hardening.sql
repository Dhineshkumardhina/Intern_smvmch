-- ==============================================================================
-- Migration: 20261128000029_phase27_smvmch_geofence_hardening.sql
-- Description: Phase 27 Database-Level Security Hardening for Permanent SMVMCH Geofence
-- Canonical Coordinates: Latitude 11.9213856, Longitude 79.6282350
-- Canonical Geofence ID: loc-smvmch-permanent-001
-- Canonical Maps URL: https://maps.app.goo.gl/mscJ9XW8PCtCVoFj7
-- ==============================================================================

-- 1. Harden Update Trigger: Enforce HOD-only radius updates, mandatory change reason,
--    direct SQL/API protection, and immutable canonical coordinates/identity/status.
CREATE OR REPLACE FUNCTION public.fn_protect_permanent_geofence_update()
RETURNS TRIGGER AS $$
DECLARE
  v_caller_uid UUID;
  v_caller_role TEXT;
  v_caller_inst UUID;
  v_reason TEXT;
BEGIN
  IF OLD.is_permanent_institutional = TRUE OR OLD.id = 'c0000000-0000-0000-0000-000000000099' THEN
    -- Block any mutation of canonical coordinates, identity, maps_url, or active status
    IF ABS(NEW.latitude - 11.9213856) > 0.0000001 OR
       ABS(NEW.longitude - 79.6282350) > 0.0000001 OR
       NEW.id IS DISTINCT FROM OLD.id OR
       NEW.institution_id IS DISTINCT FROM OLD.institution_id OR
       NEW.is_permanent_institutional IS DISTINCT FROM TRUE OR
       NEW.is_locked IS DISTINCT FROM TRUE OR
       NEW.maps_url IS DISTINCT FROM 'https://maps.app.goo.gl/mscJ9XW8PCtCVoFj7' OR
       NEW.location_name IS DISTINCT FROM OLD.location_name OR
       NEW.status IS DISTINCT FROM 'active' OR
       NEW.is_active IS DISTINCT FROM TRUE THEN
      RAISE EXCEPTION 'CANNOT_MODIFY_PERMANENT_COORDINATES: Canonical coordinates (11.9213856, 79.6282350), institutional identity, and active status of SMVMCH permanent geofence are immutable.';
    END IF;

    -- Radius change protection (both direct SQL and PostgREST API)
    IF NEW.geofence_radius_meters IS DISTINCT FROM OLD.geofence_radius_meters THEN
      -- Enforce bounds [50m, 1000m]
      IF NEW.geofence_radius_meters IS NULL OR
         NEW.geofence_radius_meters < 50.0 OR
         NEW.geofence_radius_meters > 1000.0 THEN
        RAISE EXCEPTION 'INVALID_GEOFENCE_RADIUS: Geofence radius for permanent institutional site must be between 50 meters and 1000 meters. Supplied: %', NEW.geofence_radius_meters;
      END IF;

      -- Enforce HOD-only authorization when invoked via authenticated API session
      v_caller_uid := auth.uid();
      IF v_caller_uid IS NOT NULL THEN
        SELECT role, institution_id
        INTO v_caller_role, v_caller_inst
        FROM public.profiles
        WHERE id = v_caller_uid;

        IF v_caller_role IS DISTINCT FROM 'hod' OR
           v_caller_inst IS DISTINCT FROM OLD.institution_id THEN
          RAISE EXCEPTION 'FORBIDDEN_RADIUS_UPDATE: Only authorized SMVMCH HOD administrators can update the permanent geofence radius.';
        END IF;
      END IF;

      -- Require mandatory change reason (supplied via RPC GUC or session setting)
      v_reason := NULLIF(TRIM(COALESCE(current_setting('app.geofence_change_reason', true), '')), '');
      IF v_reason IS NULL OR LENGTH(v_reason) < 5 THEN
        RAISE EXCEPTION 'CHANGE_REASON_REQUIRED: Radius changes on the permanent SMVMCH geofence require a mandatory justification (minimum 5 characters) via update_smvmch_geofence_radius.';
      END IF;

      -- Automatically record immutable database-level audit trail
      INSERT INTO public.location_change_history (
        id,
        location_id,
        institution_id,
        changed_by,
        change_type,
        previous_state,
        new_state,
        remarks,
        created_at
      ) VALUES (
        'lch-db-' || gen_random_uuid()::TEXT,
        OLD.id,
        OLD.institution_id,
        COALESCE(v_caller_uid::TEXT, NEW.updated_by::TEXT, 'SYSTEM_SQL'),
        'geofence_updated',
        jsonb_build_object(
          'geofenceRadiusMeters', OLD.geofence_radius_meters,
          'latitude', OLD.latitude,
          'longitude', OLD.longitude
        ),
        jsonb_build_object(
          'geofenceRadiusMeters', NEW.geofence_radius_meters,
          'latitude', 11.9213856,
          'longitude', 79.6282350
        ),
        'Geofence radius updated from ' || OLD.geofence_radius_meters || 'm to ' || NEW.geofence_radius_meters || 'm: ' || v_reason,
        NOW()
      );
    END IF;

    -- Preserve canonical values
    NEW.latitude := 11.9213856;
    NEW.longitude := 79.6282350;
    NEW.is_locked := TRUE;
    NEW.is_permanent_institutional := TRUE;
    NEW.maps_url := 'https://maps.app.goo.gl/mscJ9XW8PCtCVoFj7';
    NEW.status := 'active';
    NEW.is_active := TRUE;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_protect_permanent_geofence_update ON public.internship_locations;
CREATE TRIGGER trg_protect_permanent_geofence_update
BEFORE UPDATE ON public.internship_locations
FOR EACH ROW
EXECUTE FUNCTION public.fn_protect_permanent_geofence_update();

-- 2. Harden Insert Trigger: Single Location Policy (prevent duplicates & alternate SMVMCH geofences)
CREATE OR REPLACE FUNCTION public.fn_prevent_duplicate_permanent_geofence()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.is_permanent_institutional = TRUE OR
     NEW.id = 'c0000000-0000-0000-0000-000000000099' OR
     NEW.institution_id = 'a0000000-0000-0000-0000-000000000002' THEN
    IF EXISTS (
      SELECT 1 FROM public.internship_locations
      WHERE (
        is_permanent_institutional = TRUE
        OR id = 'c0000000-0000-0000-0000-000000000099'
        OR institution_id = 'a0000000-0000-0000-0000-000000000002'
      )
      AND id != COALESCE(NEW.id, '')
    ) THEN
      RAISE EXCEPTION 'DUPLICATE_PERMANENT_GEOFENCE: Exactly one permanent institutional geofence is permitted for SMVMCH.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_prevent_duplicate_permanent_geofence ON public.internship_locations;
CREATE TRIGGER trg_prevent_duplicate_permanent_geofence
BEFORE INSERT ON public.internship_locations
FOR EACH ROW
EXECUTE FUNCTION public.fn_prevent_duplicate_permanent_geofence();

-- 3. Immutable Audit History Trigger: Block UPDATE and DELETE on location_change_history
CREATE OR REPLACE FUNCTION public.fn_protect_location_change_history_immutable()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'IMMUTABLE_AUDIT_HISTORY: Location change history records are append-only and cannot be modified or deleted.';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_protect_location_change_history_immutable ON public.location_change_history;
CREATE TRIGGER trg_protect_location_change_history_immutable
BEFORE UPDATE OR DELETE ON public.location_change_history
FOR EACH ROW
EXECUTE FUNCTION public.fn_protect_location_change_history_immutable();

-- 4. Authorized HOD-only RPC for SMVMCH Radius Adjustment
CREATE OR REPLACE FUNCTION public.update_smvmch_geofence_radius(
  p_new_radius DOUBLE PRECISION,
  p_reason TEXT
)
RETURNS public.internship_locations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_role TEXT;
  v_inst UUID;
  v_updated public.internship_locations;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Authentication required to update SMVMCH geofence radius.';
  END IF;

  SELECT role, institution_id
  INTO v_role, v_inst
  FROM public.profiles
  WHERE id = v_uid;

  IF v_role IS DISTINCT FROM 'hod' OR
     v_inst IS DISTINCT FROM 'a0000000-0000-0000-0000-000000000002'::UUID THEN
    RAISE EXCEPTION 'FORBIDDEN_RADIUS_UPDATE: Only authorized SMVMCH HOD administrators can update the permanent geofence radius.';
  END IF;

  IF p_new_radius IS NULL OR p_new_radius < 50.0 OR p_new_radius > 1000.0 THEN
    RAISE EXCEPTION 'INVALID_GEOFENCE_RADIUS: Geofence radius must be between 50 meters and 1000 meters.';
  END IF;

  IF p_reason IS NULL OR LENGTH(TRIM(p_reason)) < 5 THEN
    RAISE EXCEPTION 'CHANGE_REASON_REQUIRED: A descriptive justification (minimum 5 characters) is required.';
  END IF;

  PERFORM set_config('app.geofence_change_reason', TRIM(p_reason), true);

  UPDATE public.internship_locations
  SET geofence_radius_meters = p_new_radius,
      updated_by = v_uid,
      updated_at = NOW()
  WHERE id = 'c0000000-0000-0000-0000-000000000099'
  RETURNING * INTO v_updated;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PERMANENT_GEOFENCE_NOT_FOUND: Canonical SMVMCH geofence loc-smvmch-permanent-001 is missing.';
  END IF;

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.update_smvmch_geofence_radius(DOUBLE PRECISION, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_smvmch_geofence_radius(DOUBLE PRECISION, TEXT) TO authenticated;

-- 5. Hardened RLS Policies for Permanent Geofence & Immutable Audit History
DROP POLICY IF EXISTS "locations_permanent_smvmch_no_delete" ON public.internship_locations;
CREATE POLICY "locations_permanent_smvmch_no_delete"
ON public.internship_locations
AS RESTRICTIVE
FOR DELETE
TO authenticated
USING (is_permanent_institutional = FALSE AND id != 'c0000000-0000-0000-0000-000000000099');

DROP POLICY IF EXISTS "locations_permanent_smvmch_hod_only_update" ON public.internship_locations;
CREATE POLICY "locations_permanent_smvmch_hod_only_update"
ON public.internship_locations
AS RESTRICTIVE
FOR UPDATE
TO authenticated
USING (
  (is_permanent_institutional = FALSE AND id != 'c0000000-0000-0000-0000-000000000099')
  OR EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.role = 'hod'
      AND p.institution_id = internship_locations.institution_id
  )
)
WITH CHECK (
  (is_permanent_institutional = FALSE AND id != 'c0000000-0000-0000-0000-000000000099')
  OR EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.role = 'hod'
      AND p.institution_id = internship_locations.institution_id
  )
);

DROP POLICY IF EXISTS "location_change_history_no_update" ON public.location_change_history;
CREATE POLICY "location_change_history_no_update"
ON public.location_change_history
AS RESTRICTIVE
FOR UPDATE
TO authenticated
USING (false);

DROP POLICY IF EXISTS "location_change_history_no_delete" ON public.location_change_history;
CREATE POLICY "location_change_history_no_delete"
ON public.location_change_history
AS RESTRICTIVE
FOR DELETE
TO authenticated
USING (false);
