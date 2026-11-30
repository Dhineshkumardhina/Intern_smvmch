-- ==============================================================================
-- Migration: 20261106000028_smvmch_permanent_immutable_geofence.sql
-- Description: Permanent Immutable Institutional Geofence for SMVMCH
-- Canonical Geofence ID: loc-smvmch-permanent-001 (UUID: c0000000-0000-0000-0000-000000000099)
-- Canonical Coordinates: Latitude 11.9213856, Longitude 79.6282350
-- Canonical Maps URL: https://maps.app.goo.gl/mscJ9XW8PCtCVoFj7
-- Platform: InternPulse (SMVMCH / SMVEC)
-- ==============================================================================

-- 1. Ensure PostGIS Extension is available
CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA extensions;
SET search_path TO public, extensions;

-- 2. Ensure schema columns exist on internship_locations
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'internship_locations' AND column_name = 'is_permanent_institutional'
  ) THEN
    ALTER TABLE internship_locations 
    ADD COLUMN is_permanent_institutional BOOLEAN NOT NULL DEFAULT FALSE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'internship_locations' AND column_name = 'is_locked'
  ) THEN
    ALTER TABLE internship_locations 
    ADD COLUMN is_locked BOOLEAN NOT NULL DEFAULT FALSE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'internship_locations' AND column_name = 'maps_url'
  ) THEN
    ALTER TABLE internship_locations 
    ADD COLUMN maps_url TEXT DEFAULT NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'internship_locations' AND column_name = 'locked_by'
  ) THEN
    ALTER TABLE internship_locations 
    ADD COLUMN locked_by TEXT DEFAULT NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'internship_locations' AND column_name = 'locked_at'
  ) THEN
    ALTER TABLE internship_locations 
    ADD COLUMN locked_at TIMESTAMPTZ DEFAULT NULL;
  END IF;
END $$;

-- 3. Constraint: Permanent Geofence Radius Bounds (50m to 1000m)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_permanent_geofence_radius'
  ) THEN
    ALTER TABLE internship_locations
    ADD CONSTRAINT chk_permanent_geofence_radius
    CHECK (
      NOT is_permanent_institutional OR 
      (geofence_radius_meters >= 50.0 AND geofence_radius_meters <= 1000.0)
    );
  END IF;
END $$;

-- 4. Constraint: SMVMCH Canonical Coordinates Precision Guard
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_smvmch_canonical_coordinates'
  ) THEN
    ALTER TABLE internship_locations
    ADD CONSTRAINT chk_smvmch_canonical_coordinates
    CHECK (
      NOT is_permanent_institutional OR (
        ABS(latitude - 11.9213856) < 0.0000001 AND 
        ABS(longitude - 79.6282350) < 0.0000001
      )
    );
  END IF;
END $$;

-- 5. Seed / Upsert the Canonical SMVMCH Permanent Institutional Geofence
INSERT INTO internship_locations (
  id,
  institution_id,
  location_name,
  company_name,
  address,
  latitude,
  longitude,
  geofence_radius_meters,
  internship_start_date,
  internship_end_date,
  monitoring_start_time,
  monitoring_end_time,
  department_code,
  status,
  is_active,
  is_locked,
  is_permanent_institutional,
  maps_url,
  locked_by,
  locked_at,
  created_at,
  updated_at
) VALUES (
  'c0000000-0000-0000-0000-000000000099',
  'a0000000-0000-0000-0000-000000000002',
  'Sri Manakula Vinayagar Medical College and Hospital (SMVMCH)',
  'Sri Manakula Vinayagar Medical College and Hospital',
  'Kalitheerthalkuppam, Madagadipet, Puducherry - 605 107',
  11.9213856,
  79.6282350,
  150.0,
  '2026-01-01',
  '2026-12-31',
  '08:00:00',
  '18:00:00',
  'ALL',
  'active',
  TRUE,
  TRUE,
  TRUE,
  'https://maps.app.goo.gl/mscJ9XW8PCtCVoFj7',
  'Institutional Governance Authority (SMVMCH)',
  NOW(),
  NOW(),
  NOW()
)
ON CONFLICT (id) DO UPDATE SET
  location_name = 'Sri Manakula Vinayagar Medical College and Hospital (SMVMCH)',
  company_name = 'Sri Manakula Vinayagar Medical College and Hospital',
  address = 'Kalitheerthalkuppam, Madagadipet, Puducherry - 605 107',
  latitude = 11.9213856,
  longitude = 79.6282350,
  is_locked = TRUE,
  is_permanent_institutional = TRUE,
  maps_url = 'https://maps.app.goo.gl/mscJ9XW8PCtCVoFj7',
  locked_by = 'Institutional Governance Authority (SMVMCH)',
  updated_at = NOW();

-- 6. Trigger Function: Protect Permanent Geofence against DELETION
CREATE OR REPLACE FUNCTION fn_protect_permanent_geofence_deletion()
RETURNS TRIGGER AS $$
BEGIN
  IF OLD.is_permanent_institutional = TRUE OR OLD.id = 'c0000000-0000-0000-0000-000000000099' THEN
    RAISE EXCEPTION 'CANNOT_DELETE_PERMANENT_GEOFENCE: Permanent institutional geofence for Sri Manakula Vinayagar Medical College and Hospital (SMVMCH) cannot be deleted under any circumstances.';
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_protect_permanent_geofence_deletion ON internship_locations;
CREATE TRIGGER trg_protect_permanent_geofence_deletion
BEFORE DELETE ON internship_locations
FOR EACH ROW
EXECUTE FUNCTION fn_protect_permanent_geofence_deletion();

-- 7. Trigger Function: Protect Permanent Geofence against COORDINATE / IDENTITY MUTATION
CREATE OR REPLACE FUNCTION fn_protect_permanent_geofence_update()
RETURNS TRIGGER AS $$
BEGIN
  IF OLD.is_permanent_institutional = TRUE OR OLD.id = 'c0000000-0000-0000-0000-000000000099' THEN
    -- Check if coordinates, identity, maps_url, or active status are altered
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

    -- Validate radius boundaries if updated
    IF NEW.geofence_radius_meters < 50.0 OR NEW.geofence_radius_meters > 1000.0 THEN
      RAISE EXCEPTION 'INVALID_GEOFENCE_RADIUS: Geofence radius for permanent institutional site must be between 50 meters and 1000 meters. Supplied: %', NEW.geofence_radius_meters;
    END IF;

    -- Force preservation of canonical values
    NEW.latitude := 11.9213856;
    NEW.longitude := 79.6282350;
    NEW.is_locked := TRUE;
    NEW.is_permanent_institutional := TRUE;
    NEW.maps_url := 'https://maps.app.goo.gl/mscJ9XW8PCtCVoFj7';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_protect_permanent_geofence_update ON internship_locations;
CREATE TRIGGER trg_protect_permanent_geofence_update
BEFORE UPDATE ON internship_locations
FOR EACH ROW
EXECUTE FUNCTION fn_protect_permanent_geofence_update();

-- 8. Trigger Function: Prevent Duplicate Permanent Geofences per Institution
CREATE OR REPLACE FUNCTION fn_prevent_duplicate_permanent_geofence()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.is_permanent_institutional = TRUE THEN
    IF EXISTS (
      SELECT 1 FROM internship_locations 
      WHERE institution_id = NEW.institution_id 
        AND is_permanent_institutional = TRUE 
        AND id != COALESCE(NEW.id, '')
    ) THEN
      RAISE EXCEPTION 'DUPLICATE_PERMANENT_GEOFENCE: An immutable institutional geofence already exists for institution %', NEW.institution_id;
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_prevent_duplicate_permanent_geofence ON internship_locations;
CREATE TRIGGER trg_prevent_duplicate_permanent_geofence
BEFORE INSERT ON internship_locations
FOR EACH ROW
EXECUTE FUNCTION fn_prevent_duplicate_permanent_geofence();

-- 9. Comment on table and columns for institutional audit compliance
COMMENT ON COLUMN internship_locations.is_permanent_institutional IS 'Indicates whether this record is the immutable institutional campus geofence';
COMMENT ON COLUMN internship_locations.maps_url IS 'Canonical Google Maps reference URL for site verification';
COMMENT ON COLUMN internship_locations.is_locked IS 'Protects coordinates from being dragged or edited';
