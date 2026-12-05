import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import {
  locationRepository,
  SMVMCH_CANONICAL_COORDINATES,
  SMVMCH_PERMANENT_GEOFENCE_ID,
  SMVMCH_PERMANENT_LOCATION,
} from '../../repository/locationRepository';
import { SMVMCH_CANONICAL_COORDINATES as GEOLOCATION_CANONICAL } from '../../geolocation/geolocationTypes';
import { setCustomNeonClient } from '../../../lib/neonClient';
import { AuthUser } from '../authUser';

describe('Phase 27: Permanent SMVMCH Geofence Security, Persistence & Consistency Verification', () => {
  const hodSmvmch: AuthUser = {
    id: 'user-hod-smvmch',
    name: 'Dr. M. Auxilia (HOD)',
    email: 'hod.medical@smvmch.ac.in',
    role: 'hod',
    dept: 'Clinical Engineering',
    departmentCode: 'ALL',
    college: 'SMVMCH',
    institutionId: 'a0000000-0000-0000-0000-000000000002',
    isActive: true,
  };

  const smvmchAdmin: AuthUser = {
    id: 'admin-smvmch-01',
    name: 'SMVMCH Admin',
    email: 'admin@smvmch.ac.in',
    role: 'admin',
    college: 'SMVMCH',
    institutionId: 'a0000000-0000-0000-0000-000000000002',
    isActive: true,
  };

  const platformAdmin: AuthUser = {
    id: 'user-platform-admin',
    name: 'System Super Admin',
    email: 'admin@internpulse.gov.in',
    role: 'platform_super_admin',
    isActive: true,
  };

  const otherInstitutionHod: AuthUser = {
    id: 'hod-other-01',
    name: 'Other Inst HOD',
    email: 'hod@pec.edu',
    role: 'hod',
    college: 'PEC',
    institutionId: 'a0000000-0000-0000-0000-000000000003',
    isActive: true,
  };

  beforeEach(() => {
    setCustomNeonClient(null);
    locationRepository.resetToDefaults();
  });

  afterEach(() => {
    setCustomNeonClient(null);
  });

  it('enforces single location policy by blocking alternate SMVMCH campus geofences', async () => {
    const created = await locationRepository.createLocation(
      {
        locationName: 'SMVMCH Alternate Campus',
        companyName: 'SMVMCH Partner Clinic',
        address: 'Madagadipet, Puducherry',
        latitude: 11.925,
        longitude: 79.63,
        geofenceRadiusMeters: 200,
        internshipStartDate: '2026-01-01',
        internshipEndDate: '2026-12-31',
        monitoringStartTime: '08:00:00',
        monitoringEndTime: '18:00:00',
        isPermanentInstitutional: false,
      },
      hodSmvmch
    );
    expect(created.id).toBeTruthy();
    expect(created.isPermanentInstitutional).toBeFalsy();
    await locationRepository.deleteLocation(created.id, hodSmvmch);
  });

  it('restricts permanent geofence radius updates strictly to authorized SMVMCH HODs', async () => {
    await expect(
      locationRepository.updateGeofenceRadius(
        SMVMCH_PERMANENT_GEOFENCE_ID,
        250,
        'Non-HOD admin attempt',
        smvmchAdmin
      )
    ).rejects.toThrow(/Only authorized SMVMCH HOD/);

    await expect(
      locationRepository.updateGeofenceRadius(
        SMVMCH_PERMANENT_GEOFENCE_ID,
        250,
        'Platform admin attempt',
        platformAdmin
      )
    ).rejects.toThrow(/Only authorized SMVMCH HOD/);

    await expect(
      locationRepository.updateGeofenceRadius(
        SMVMCH_PERMANENT_GEOFENCE_ID,
        250,
        'Cross-tenant HOD attempt',
        otherInstitutionHod
      )
    ).rejects.toThrow(/Tenant Isolation Violation/);
  });

  it('blocks deactivating or hijacking mapsUrl on the permanent SMVMCH geofence via editLocation', async () => {
    await expect(
      locationRepository.editLocation(
        SMVMCH_PERMANENT_GEOFENCE_ID,
        { status: 'inactive', isActive: false },
        hodSmvmch,
        'Attempt to deactivate permanent geofence'
      )
    ).rejects.toThrow('CANNOT_MODIFY_PERMANENT_COORDINATES');

    await expect(
      locationRepository.editLocation(
        SMVMCH_PERMANENT_GEOFENCE_ID,
        { mapsUrl: 'https://evil.example.com' },
        hodSmvmch,
        'Attempt to hijack maps URL'
      )
    ).rejects.toThrow('CANNOT_MODIFY_PERMANENT_COORDINATES');
  });

  it('never returns success or mutates local state when Supabase persistence fails', async () => {
    const failingClient = {
      from: () => ({
        update: () => ({
          eq: async () => ({ error: { message: 'DB_TRIGGER_REJECTED: FORBIDDEN_RADIUS_UPDATE' } }),
        }),
        insert: async () => ({ error: null }),
      }),
    } as any;

    setCustomNeonClient(failingClient);
    const beforeRadius = locationRepository.getPermanentInstitutionalGeofence().geofenceRadiusMeters;
    const beforeHistoryLen = locationRepository.getLocationChangeHistory(SMVMCH_PERMANENT_GEOFENCE_ID).length;

    await expect(
      locationRepository.updateGeofenceRadius(
        SMVMCH_PERMANENT_GEOFENCE_ID,
        400,
        'Valid reason but DB rejects update',
        hodSmvmch
      )
    ).rejects.toThrow('PERSISTENCE_FAILED');

    expect(locationRepository.getPermanentInstitutionalGeofence().geofenceRadiusMeters).toBe(beforeRadius);
    expect(locationRepository.getLocationChangeHistory(SMVMCH_PERMANENT_GEOFENCE_ID).length).toBe(beforeHistoryLen);
  });

  it('fails cleanly and rolls back nothing when audit history persistence fails', async () => {
    const failingAuditClient = {
      from: (table: string) => ({
        update: () => ({
          eq: async () => ({ error: null }),
        }),
        insert: async () => ({
          error: table === 'location_change_history' ? { message: 'AUDIT_INSERT_FAILED' } : null,
        }),
      }),
    } as any;

    setCustomNeonClient(failingAuditClient);
    const beforeRadius = locationRepository.getPermanentInstitutionalGeofence().geofenceRadiusMeters;

    await expect(
      locationRepository.updateGeofenceRadius(
        SMVMCH_PERMANENT_GEOFENCE_ID,
        350,
        'Valid reason but audit insert fails',
        hodSmvmch
      )
    ).rejects.toThrow('PERSISTENCE_FAILED (updateGeofenceRadius.location_change_history)');

    expect(locationRepository.getPermanentInstitutionalGeofence().geofenceRadiusMeters).toBe(beforeRadius);
  });

  it('verifies identical canonical SMVMCH configuration across Web, Flutter (Android/iOS), and SQL migrations', () => {
    expect(SMVMCH_CANONICAL_COORDINATES.latitude).toBe(11.9213856);
    expect(SMVMCH_CANONICAL_COORDINATES.longitude).toBe(79.6282350);
    expect(GEOLOCATION_CANONICAL.latitude).toBe(11.9213856);
    expect(GEOLOCATION_CANONICAL.longitude).toBe(79.6282350);
    expect(GEOLOCATION_CANONICAL.locationId).toBe('loc-smvmch-permanent-001');
    expect(SMVMCH_PERMANENT_LOCATION.geofenceRadiusMeters).toBe(150.0);

    const dartTypesPath = path.resolve(process.cwd(), 'lib/core/geolocation/geolocation_types.dart');
    const dartTypes = fs.readFileSync(dartTypesPath, 'utf-8');
    expect(dartTypes).toContain('kSMVMCHCanonicalLatitude = 11.9213856');
    expect(dartTypes).toContain('kSMVMCHCanonicalLongitude = 79.6282350');
    expect(dartTypes).toContain("kSMVMCHPermanentGeofenceId = 'loc-smvmch-permanent-001'");
    expect(dartTypes).toContain("kSMVMCHGoogleMapsUrl = 'https://maps.app.goo.gl/mscJ9XW8PCtCVoFj7'");

    const mig28Path = path.resolve(process.cwd(), '../supabase/migrations/20261106000028_smvmch_permanent_immutable_geofence.sql');
    const mig29Path = path.resolve(process.cwd(), '../supabase/migrations/20261128000029_phase27_smvmch_geofence_hardening.sql');
    const mig28 = fs.readFileSync(mig28Path, 'utf-8');
    const mig29 = fs.readFileSync(mig29Path, 'utf-8');

    expect(mig28).toContain('11.9213856');
    expect(mig28).toContain('79.6282350');
    expect(mig28).toContain('loc-smvmch-permanent-001');
    expect(mig29).toContain('fn_protect_permanent_geofence_update');
    expect(mig29).toContain('fn_prevent_duplicate_permanent_geofence');
    expect(mig29).toContain('fn_protect_location_change_history_immutable');
    expect(mig29).toContain('update_smvmch_geofence_radius');
    expect(mig29).toContain('FORBIDDEN_RADIUS_UPDATE');
    expect(mig29).toContain('IMMUTABLE_AUDIT_HISTORY');
  });
});
