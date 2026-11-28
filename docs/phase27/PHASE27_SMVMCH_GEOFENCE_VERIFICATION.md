# Phase 27: Permanent SMVMCH Geofence Security & Verification Report

## 1. Canonical Location Configuration
- **Geofence ID:** `loc-smvmch-permanent-001`
- **Institution ID:** `a0000000-0000-0000-0000-000000000002`
- **Google Maps Reference:** `https://maps.app.goo.gl/mscJ9XW8PCtCVoFj7`
- **Latitude:** `11.9213856`
- **Longitude:** `79.6282350`
- **Preserved Valid Radius:** `150.0` meters (bounded between `50.0` m and `1000.0` m)

## 2. Database Security Hardening
- Updated [20261106000028_smvmch_permanent_immutable_geofence.sql](../../supabase/migrations/20261106000028_smvmch_permanent_immutable_geofence.sql) and added [20261128000029_phase27_smvmch_geofence_hardening.sql](../../supabase/migrations/20261128000029_phase27_smvmch_geofence_hardening.sql):
  - **Coordinate, Identity, & Status Immutability:** `fn_protect_permanent_geofence_update()` rejects any `UPDATE` attempting to alter `latitude`, `longitude`, `id`, `institution_id`, `is_permanent_institutional`, `is_locked`, `maps_url`, `location_name`, `status`, or `is_active`.
  - **HOD-Only Radius Control & Direct SQL/API Protection:** Radius changes require `auth.uid()` to resolve to `role = 'hod'` in `public.profiles` for the matching `institution_id`, a valid radius in `[50.0, 1000.0]`, and a mandatory change reason (`>= 5` chars) via `update_smvmch_geofence_radius(p_new_radius, p_reason)` or `app.geofence_change_reason` GUC.
  - **Single Location Policy:** `fn_prevent_duplicate_permanent_geofence()` blocks inserting duplicate permanent geofences or alternate campus geofences for SMVMCH.
  - **Delete Prevention & Immutable Audit History:** `fn_protect_permanent_geofence_deletion()` blocks `DELETE` on `loc-smvmch-permanent-001`, and `fn_protect_location_change_history_immutable()` blocks `UPDATE` and `DELETE` on `location_change_history`.
  - **RLS Hardening:** Restrictive RLS policies enforce HOD-only updates on `internship_locations` for permanent geofences, no deletes on permanent geofences, and append-only `location_change_history`.

## 3. Repository & Test Environment Fixes
- [locationRepository.ts](../../InternPulse-main/src/core/repository/locationRepository.ts):
  - Restricted `updateGeofenceRadius` on permanent institutional geofences strictly to `hod` within the matching institution (`assertTenantAccess`).
  - Blocked `editLocation` from altering `status`, `isActive`, `mapsUrl`, `locationName`, `isLocked`, or `isPermanentInstitutional` on `loc-smvmch-permanent-001`, and routed radius edits through `updateGeofenceRadius`.
  - Enforced Single Location Policy in `createLocation` for SMVMCH callers.
  - Eliminated silent Supabase failures: all Supabase mutations and audit history inserts now run **before** local state mutation and throw `PERSISTENCE_FAILED` on `{ error }` or exception.
- [supabase.ts](../../InternPulse-main/src/lib/supabase.ts):
  - Hardened `isStagingOrTest` to detect Vitest/Node test runtimes (`VITEST === 'true' || NODE_ENV === 'test'`) so offline unit tests never fall back to production Supabase credentials unless `setCustomSupabaseClient` is explicitly injected.

## 4. Platform Consistency & Safety
- Verified identical canonical coordinates (`11.9213856`, `79.6282350`), ID (`loc-smvmch-permanent-001`), Google Maps URL, and radius bounds (`50m`–`1000m`) across Web (`geolocationTypes.ts`, `locationRepository.ts`), Flutter/Android/iOS (`geolocation_types.dart`, `mobile_location_service.dart`), and Supabase SQL migrations.
- Non-punitive safety rules remain enforced in both TypeScript and Dart (`GPS_DISABLED`, `NETWORK_UNAVAILABLE`, `PERMISSION_DENIED`, `LOCATION_UNAVAILABLE`, `LOW_ACCURACY` never classify as `OUTSIDE_GEOFENCE`).
