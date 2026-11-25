# Database Immutability Controls & PostGIS Triggers
**Institution:** Sri Manakula Vinayagar Medical College and Hospital (SMVMCH)  
**System:** PostgreSQL / PostGIS Database Engine  
**Document Ref:** SEC-DB-GEOFENCE-2026-004  
**Status:** MIGRATED & VERIFIED  

---

## 1. Architectural Overview
Immutability of the SMVMCH permanent institutional geofence is enforced at the lowest and most authoritative layer: the database engine. Even if an attacker compromises a frontend client, intercepts API calls, or gains administrative credentials, PostgreSQL constraints and trigger functions reject unauthorized tampering.

```mermaid
flowchart TD
    Req[Incoming SQL Mutation] --> CheckType{Operation Type?}
    
    CheckType -->|DELETE| TrgDel[Trigger: fn_protect_permanent_geofence_deletion]
    CheckType -->|UPDATE| TrgUpd[Trigger: fn_protect_permanent_geofence_update]
    CheckType -->|INSERT| TrgIns[Trigger: fn_prevent_duplicate_permanent_geofence]
    
    TrgDel --> IsPermDel{is_permanent_institutional?}
    IsPermDel -->|TRUE| AbortDel[RAISE EXCEPTION 'CANNOT_DELETE_PERMANENT_GEOFENCE']
    IsPermDel -->|FALSE| ExecDel[Allow DELETE]
    
    TrgUpd --> IsPermUpd{is_permanent_institutional?}
    IsPermUpd -->|TRUE| CheckCoords{Coordinates or ID altered?}
    CheckCoords -->|YES| AbortUpd[RAISE EXCEPTION 'CANNOT_MODIFY_PERMANENT_COORDINATES']
    CheckCoords -->|NO| CheckRad{Radius between 50m and 1000m?}
    CheckRad -->|NO| AbortRad[RAISE EXCEPTION 'INVALID_GEOFENCE_RADIUS']
    CheckRad -->|YES| AllowRad[Preserve Canonical Coords & Update Radius]
    IsPermUpd -->|FALSE| ExecUpd[Allow UPDATE]
    
    TrgIns --> CheckDup{Existing Permanent Record for Institution?}
    CheckDup -->|YES| AbortIns[RAISE EXCEPTION 'DUPLICATE_PERMANENT_GEOFENCE']
    CheckDup -->|NO| ExecIns[Allow INSERT]
```

---

## 2. Applied Constraints
1. **Radius Boundary Constraint (`chk_permanent_geofence_radius`):**
   ```sql
   ALTER TABLE internship_locations
   ADD CONSTRAINT chk_permanent_geofence_radius
   CHECK (
     NOT is_permanent_institutional OR 
     (geofence_radius_meters >= 50.0 AND geofence_radius_meters <= 1000.0)
   );
   ```

2. **Canonical Coordinate Precision Guard (`chk_smvmch_canonical_coordinates`):**
   ```sql
   ALTER TABLE internship_locations
   ADD CONSTRAINT chk_smvmch_canonical_coordinates
   CHECK (
     NOT is_permanent_institutional OR (
       ABS(latitude - 11.9213856) < 0.0000001 AND 
       ABS(longitude - 79.6282350) < 0.0000001
     )
   );
   ```

---

## 3. Trigger Functions

### A. Deletion Protection Trigger
```sql
CREATE OR REPLACE FUNCTION fn_protect_permanent_geofence_deletion()
RETURNS TRIGGER AS $$
BEGIN
  IF OLD.is_permanent_institutional = TRUE OR OLD.id = 'loc-smvmch-permanent-001' THEN
    RAISE EXCEPTION 'CANNOT_DELETE_PERMANENT_GEOFENCE: Permanent institutional geofence for Sri Manakula Vinayagar Medical College and Hospital (SMVMCH) cannot be deleted under any circumstances.';
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_protect_permanent_geofence_deletion
BEFORE DELETE ON internship_locations
FOR EACH ROW
EXECUTE FUNCTION fn_protect_permanent_geofence_deletion();
```

### B. Coordinate Mutation Protection Trigger
```sql
CREATE OR REPLACE FUNCTION fn_protect_permanent_geofence_update()
RETURNS TRIGGER AS $$
BEGIN
  IF OLD.is_permanent_institutional = TRUE THEN
    IF ABS(NEW.latitude - OLD.latitude) > 0.0000001 OR 
       ABS(NEW.longitude - OLD.longitude) > 0.0000001 OR 
       NEW.id != OLD.id OR 
       NEW.institution_id != OLD.institution_id OR
       NEW.is_permanent_institutional != TRUE THEN
      RAISE EXCEPTION 'CANNOT_MODIFY_PERMANENT_COORDINATES: Canonical coordinates (11.9213856, 79.6282350) and institutional identity of SMVMCH permanent geofence are immutable.';
    END IF;

    IF NEW.geofence_radius_meters < 50.0 OR NEW.geofence_radius_meters > 1000.0 THEN
      RAISE EXCEPTION 'INVALID_GEOFENCE_RADIUS: Geofence radius for permanent institutional site must be between 50 meters and 1000 meters. Supplied: %', NEW.geofence_radius_meters;
    END IF;

    NEW.latitude := 11.9213856;
    NEW.longitude := 79.6282350;
    NEW.is_locked := TRUE;
    NEW.is_permanent_institutional := TRUE;
    NEW.maps_url := 'https://maps.app.goo.gl/mscJ9XW8PCtCVoFj7';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_protect_permanent_geofence_update
BEFORE UPDATE ON internship_locations
FOR EACH ROW
EXECUTE FUNCTION fn_protect_permanent_geofence_update();
```

### C. Duplicate Permanent Geofence Prevention Trigger
```sql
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

CREATE TRIGGER trg_prevent_duplicate_permanent_geofence
BEFORE INSERT ON internship_locations
FOR EACH ROW
EXECUTE FUNCTION fn_prevent_duplicate_permanent_geofence();
```

---

## 4. Row-Level Security (RLS) Policies
- `SELECT`: Readable by authenticated students, mentors, and HODs affiliated with SMVMCH.
- `UPDATE`: Only authorized HODs can update `geofence_radius_meters` and schedule metadata.
- `DELETE`: Blocked unconditionally by trigger `trg_protect_permanent_geofence_deletion`.
