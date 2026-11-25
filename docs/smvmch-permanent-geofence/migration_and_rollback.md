# Database Migration & Rollback Guide: SMVMCH Geofence
**Migration Ref:** `20261106000028_smvmch_permanent_immutable_geofence.sql`  
**Target Environment:** Supabase / PostgreSQL 15+ with PostGIS  
**Document Ref:** OPS-MIG-GEO-2026-009  
**Status:** IDEMPOTENT & READY  

---

## 1. Migration Execution Procedure
The database migration script `supabase/migrations/20261106000028_smvmch_permanent_immutable_geofence.sql` was constructed for safe, idempotent forward execution.

### Prerequisites
1. PostgreSQL 15 or higher.
2. PostGIS extension enabled (`CREATE EXTENSION IF NOT EXISTS postgis;`).
3. Superuser or schema owner role on `internship_locations`.

### Forward Execution Command
```bash
# Using Supabase CLI
supabase db push

# Or using psql direct execution
psql "$DATABASE_URL" -f supabase/migrations/20261106000028_smvmch_permanent_immutable_geofence.sql
```

---

## 2. Forward Migration Verification Steps
After execution, verify database schema integrity with the following queries:

```sql
-- 1. Verify Extension
SELECT extname, extversion FROM pg_extension WHERE extname = 'postgis';

-- 2. Verify Canonical Record
SELECT id, location_name, latitude, longitude, geofence_radius_meters, is_permanent_institutional, is_locked
FROM internship_locations
WHERE id = 'loc-smvmch-permanent-001';

-- 3. Verify Constraints
SELECT conname, pg_get_constraintdef(oid) 
FROM pg_constraint 
WHERE conname IN ('chk_permanent_geofence_radius', 'chk_smvmch_canonical_coordinates');

-- 4. Verify Triggers
SELECT trigger_name, event_manipulation, action_statement
FROM information_schema.triggers
WHERE event_object_table = 'internship_locations'
  AND trigger_name IN (
    'trg_protect_permanent_geofence_deletion',
    'trg_protect_permanent_geofence_update',
    'trg_prevent_duplicate_permanent_geofence'
  );
```

---

## 3. Rollback Procedure
If emergency institutional rollback is authorized by the Governing Council, execute the rollback script below:

```sql
-- ==============================================================================
-- ROLLBACK SCRIPT: 20261106000028_smvmch_permanent_immutable_geofence_rollback.sql
-- WARNING: Executing this script removes immutability triggers and constraints.
-- Requires Institutional Dean & DPO Dual Sign-Off.
-- ==============================================================================

BEGIN;

-- 1. Drop Immutability Triggers
DROP TRIGGER IF EXISTS trg_prevent_duplicate_permanent_geofence ON internship_locations;
DROP TRIGGER IF EXISTS trg_protect_permanent_geofence_update ON internship_locations;
DROP TRIGGER IF EXISTS trg_protect_permanent_geofence_deletion ON internship_locations;

-- 2. Drop Trigger Functions
DROP FUNCTION IF EXISTS fn_prevent_duplicate_permanent_geofence();
DROP FUNCTION IF EXISTS fn_protect_permanent_geofence_update();
DROP FUNCTION IF EXISTS fn_protect_permanent_geofence_deletion();

-- 3. Drop Constraints
ALTER TABLE internship_locations DROP CONSTRAINT IF EXISTS chk_smvmch_canonical_coordinates;
ALTER TABLE internship_locations DROP CONSTRAINT IF EXISTS chk_permanent_geofence_radius;

-- 4. Revert Lock Flag on Permanent Record (Preserving record data)
UPDATE internship_locations 
SET is_permanent_institutional = FALSE,
    is_locked = FALSE,
    updated_at = NOW()
WHERE id = 'loc-smvmch-permanent-001';

COMMIT;
```

---

## 4. Rollback Verification
Confirm that triggers and constraints have been cleanly dropped:

```sql
SELECT trigger_name FROM information_schema.triggers 
WHERE event_object_table = 'internship_locations'
  AND trigger_name LIKE '%permanent_geofence%';
-- Result: 0 rows
```
