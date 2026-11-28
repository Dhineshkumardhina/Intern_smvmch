# Phase 27: Permanent SMVMCH Geofence — Security Hardening & Independent Verification

## 1. Canonical SMVMCH Geofence Specification
- **Geofence ID:** `loc-smvmch-permanent-001`
- **Institution:** Sri Manakula Vinayagar Medical College and Hospital (SMVMCH) (`a0000000-0000-0000-0000-000000000002`)
- **Latitude:** `11.9213856`
- **Longitude:** `79.6282350`
- **Google Maps Reference:** `https://maps.app.goo.gl/mscJ9XW8PCtCVoFj7`
- **Radius Bounds:** `50.0m` – `1000.0m` (current default preserved at `150.0m` until institutionally changed)

## 2. Database Security Verification & Hardening
Inspected `supabase/migrations/20261106000028_smvmch_permanent_immutable_geofence.sql` and created `supabase/migrations/20261128000029_phase27_smvmch_geofence_hardening.sql`:
- **Coordinate, Identity, & Status Immutability:** `fn_protect_permanent_geofence_update()` now blocks any mutation of `latitude`, `longitude`, `id`, `institution_id`, `is_permanent_institutional`, `is_locked`, `maps_url`, `location_name`, `status`, or `is_active` on `loc-smvmch-permanent-001`.
- **Single Location & Duplicate Prevention:** `fn_prevent_duplicate_permanent_geofence()` blocks inserting duplicate permanent geofences or alternate campus geofences for SMVMCH (`a0000000-0000-0000-0000-000000000002`).
- **Delete Prevention:** `fn_protect_permanent_geofence_deletion()` and restrictive RLS policy `locations_permanent_smvmch_no_delete` block deletion.
- **HOD-Only Radius Updates (Direct SQL & API Protection):** `fn_protect_permanent_geofence_update()` verifies `auth.uid()` belongs to an `hod` of SMVMCH in `public.profiles`, enforces `[50.0, 1000.0]` bounds, requires a mandatory `>= 5` character justification via `app.geofence_change_reason` (set by `update_smvmch_geofence_radius(p_new_radius, p_reason)` RPC), and writes an immutable audit entry to `public.location_change_history`.
- **Immutable Audit History:** `fn_protect_location_change_history_immutable()` and restrictive RLS policies block `UPDATE` and `DELETE` on `location_change_history`.

## 3. Repository Fixes (`InternPulse-main/src/core/repository/locationRepository.ts`)
- **HOD-Only Radius Control:** `updateGeofenceRadius` now enforces `caller.role === 'hod'` and tenant isolation for `loc-smvmch-permanent-001` (blocking `admin`, `super_admin`, `platform_super_admin`, `mentor`, `student`, and cross-institution `hod`).
- **Single Location Policy:** `createLocation` blocks alternate SMVMCH campus geofences (`SINGLE_LOCATION_POLICY_VIOLATION`).
- **Edit Bypass Closed:** `editLocation` blocks mutating `status`, `isActive`, `mapsUrl`, `locationName`, `isLocked`, or `isPermanentInstitutional` on `loc-smvmch-permanent-001`, and delegates radius changes through `updateGeofenceRadius` (enforcing HOD-only and mandatory reason).
- **Persistence-First & No Silent Failures:** `createLocation`, `editLocation`, `deleteLocation`, `lockLocationPermanently`, and `updateGeofenceRadius` now persist to Supabase (`internship_locations` and `location_change_history`) **before** mutating local state/localStorage, inspect `{ error }` on every query via `throwIfSupabaseError`, and never return success when persistence or audit logging fails.
- **Test Environment Guard (`src/lib/supabase.ts`):** Prevents offline Vitest unit tests from falling back to production Supabase URLs while still honoring `setCustomSupabaseClient(...)` for persistence-failure tests.

## 4. Platform Consistency & Non-Punitive Safety
- **Web:** `src/core/geolocation/geolocationTypes.ts`, `src/core/repository/locationRepository.ts`
- **Android & iOS (Flutter):** `lib/core/geolocation/geolocation_types.dart`, `lib/core/geolocation/mobile_location_service.dart`
- **Backend:** `supabase/migrations/20261106000028_smvmch_permanent_immutable_geofence.sql`, `supabase/migrations/20261128000029_phase27_smvmch_geofence_hardening.sql`
- **Non-Punitive Safety:** GPS disabled (`GPS_DISABLED`), network unavailability (`NETWORK_UNAVAILABLE`), OS permission denial (`PERMISSION_DENIED`), low accuracy (`LOW_ACCURACY`), and missing telemetry (`LOCATION_UNAVAILABLE`) are never classified as `OUTSIDE_GEOFENCE`.
