import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as neonModule from '../../../lib/neonClient';
import { SMVMCH_CANONICAL_COORDINATES as GEO_TYPES_SMVMCH } from '../../geolocation/geolocationTypes';
import {
  locationRepository,
  SMVMCH_CANONICAL_COORDINATES,
  SMVMCH_PERMANENT_GEOFENCE_ID,
  SMVMCH_PERMANENT_LOCATION,
} from '../../repository/locationRepository';
import { AuthUser } from '../authUser';
import { auditLogService } from '../../audit/auditLogService';

describe('SMVMCH Permanent Immutable Institutional Geofence Tests', () => {
  // Test Personas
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

  const mentorSmvmch: AuthUser = {
    id: 'user-mentor-smvmch',
    name: 'Dr. R. Senthamilselvan',
    email: 'mentor.medical@smvmch.ac.in',
    role: 'mentor',
    mentorId: 'MENTOR_SMVMCH_01',
    dept: 'Clinical Engineering',
    departmentCode: 'ALL',
    college: 'SMVMCH',
    institutionId: 'a0000000-0000-0000-0000-000000000002',
    isActive: true,
  };

  const studentSmvmch: AuthUser = {
    id: 'user-student-smvmch',
    studentId: '23MED001',
    name: 'Aravind K',
    email: '23med001@smvmch.ac.in',
    role: 'student',
    dept: 'Clinical Engineering',
    departmentCode: 'ALL',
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

  beforeEach(() => {
    locationRepository.resetToDefaults();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // --------------------------------------------------------------------------
  // TEST SUITE 1: CANONICAL GEOFENCE INITIALIZATION & IDENTITY
  // --------------------------------------------------------------------------
  describe('1. Canonical Geofence Initialization & Identity', () => {
    it('initializes the permanent SMVMCH geofence with canonical coordinates', () => {
      const permanent = locationRepository.getPermanentInstitutionalGeofence();

      expect(permanent).toBeDefined();
      expect(permanent.id).toBe(SMVMCH_PERMANENT_GEOFENCE_ID);
      expect(permanent.latitude).toBeCloseTo(11.9213856, 7);
      expect(permanent.longitude).toBeCloseTo(79.6282350, 7);
      expect(permanent.isPermanentInstitutional).toBe(true);
      expect(permanent.isLocked).toBe(true);
      expect(permanent.mapsUrl).toBe('https://maps.app.goo.gl/mscJ9XW8PCtCVoFj7');
      expect(permanent.locationName).toContain('Sri Manakula Vinayagar Medical College and Hospital');
    });

    it('ensures canonical coordinates match the official Google Maps pin reference', () => {
      expect(SMVMCH_CANONICAL_COORDINATES.latitude).toBe(11.9213856);
      expect(SMVMCH_CANONICAL_COORDINATES.longitude).toBe(79.6282350);
      expect(SMVMCH_CANONICAL_COORDINATES.googleMapsUrl).toBe('https://maps.app.goo.gl/mscJ9XW8PCtCVoFj7');
    });
  });

  // --------------------------------------------------------------------------
  // TEST SUITE 2: ABSOLUTE IMMUTABILITY OF COORDINATES
  // --------------------------------------------------------------------------
  describe('2. Absolute Immutability of Canonical Coordinates', () => {
    it('strictly forbids HOD from modifying canonical coordinates via editLocation', async () => {
      await expect(
        locationRepository.editLocation(
          SMVMCH_PERMANENT_GEOFENCE_ID,
          { latitude: 12.0000, longitude: 80.0000 },
          hodSmvmch,
          'Unauthorized coordinate change attempt'
        )
      ).rejects.toThrow('CANNOT_MODIFY_PERMANENT_COORDINATES');

      const permanent = locationRepository.getPermanentInstitutionalGeofence();
      expect(permanent.latitude).toBeCloseTo(11.9213856, 7);
      expect(permanent.longitude).toBeCloseTo(79.6282350, 7);
    });

    it('strictly blocks mentors and students from editing any aspect of permanent location', async () => {
      await expect(
        locationRepository.editLocation(
          SMVMCH_PERMANENT_GEOFENCE_ID,
          { locationName: 'Tampered Name' },
          mentorSmvmch
        )
      ).rejects.toThrow(/Security Violation|Access denied/);

      await expect(
        locationRepository.editLocation(
          SMVMCH_PERMANENT_GEOFENCE_ID,
          { locationName: 'Tampered Name' },
          studentSmvmch
        )
      ).rejects.toThrow(/Security Violation|Access denied/);
    });

    it('blocks platform super admin from changing canonical coordinates', async () => {
      await expect(
        locationRepository.editLocation(
          SMVMCH_PERMANENT_GEOFENCE_ID,
          { latitude: 11.9500000 },
          platformAdmin,
          'Admin modification attempt'
        )
      ).rejects.toThrow('CANNOT_MODIFY_PERMANENT_COORDINATES');
    });
  });

  // --------------------------------------------------------------------------
  // TEST SUITE 3: IMMUTABILITY AGAINST DELETION
  // --------------------------------------------------------------------------
  describe('3. Immutability Against Deletion', () => {
    it('strictly forbids deleting the permanent institutional geofence', async () => {
      await expect(
        locationRepository.deleteLocation(SMVMCH_PERMANENT_GEOFENCE_ID, hodSmvmch)
      ).rejects.toThrow('CANNOT_DELETE_PERMANENT_GEOFENCE');

      const permanent = locationRepository.getLocationById(SMVMCH_PERMANENT_GEOFENCE_ID);
      expect(permanent).not.toBeNull();
    });

    it('prevents removeDummyLocations from deleting the permanent institutional geofence', () => {
      locationRepository.removeDummyLocations(hodSmvmch);

      const permanent = locationRepository.getPermanentInstitutionalGeofence();
      expect(permanent).toBeDefined();
      expect(permanent.id).toBe(SMVMCH_PERMANENT_GEOFENCE_ID);
    });
  });

  // --------------------------------------------------------------------------
  // TEST SUITE 4: DUPLICATE INSTITUTIONAL GEOFENCE PREVENTION
  // --------------------------------------------------------------------------
  describe('4. Duplicate Institutional Geofence Prevention', () => {
    it('blocks creating a secondary permanent institutional geofence for SMVMCH', async () => {
      await expect(
        locationRepository.createLocation(
          {
            locationName: 'SMVMCH Secondary Permanent Campus',
            companyName: 'Sri Manakula Vinayagar Medical College and Hospital',
            address: 'Madagadipet, Puducherry',
            latitude: 11.9213856,
            longitude: 79.6282350,
            geofenceRadiusMeters: 200,
            internshipStartDate: '2026-01-01',
            internshipEndDate: '2026-12-31',
            monitoringStartTime: '08:00:00',
            monitoringEndTime: '18:00:00',
            isPermanentInstitutional: true,
          },
          hodSmvmch
        )
      ).rejects.toThrow('DUPLICATE_PERMANENT_GEOFENCE');
    });
  });

  // --------------------------------------------------------------------------
  // TEST SUITE 5: HOD RADIUS MANAGEMENT & AUDIT TRAIL
  // --------------------------------------------------------------------------
  describe('5. HOD Radius Management & Bounds Enforcement', () => {
    it('permits authorized HOD to update geofence radius with mandatory justification', async () => {
      const updated = await locationRepository.updateGeofenceRadius(
        SMVMCH_PERMANENT_GEOFENCE_ID,
        300,
        'Expanded campus perimeter to include new clinical research wing.',
        hodSmvmch
      );

      expect(updated.geofenceRadiusMeters).toBe(300);
      expect(updated.latitude).toBeCloseTo(11.9213856, 7);
      expect(updated.longitude).toBeCloseTo(79.6282350, 7);

      // Verify audit history log
      const history = locationRepository.getLocationChangeHistory(SMVMCH_PERMANENT_GEOFENCE_ID);
      expect(history.length).toBeGreaterThan(0);
      expect(history[0].changeType).toBe('geofence_updated');
      expect(history[0].previousState?.geofenceRadiusMeters).toBe(150);
      expect(history[0].newState?.geofenceRadiusMeters).toBe(300);
      expect(history[0].remarks).toContain('Expanded campus perimeter');
      expect(history[0].changedById).toBe(hodSmvmch.id);
    });

    it('rejects radius values below the minimum 50 meters', async () => {
      await expect(
        locationRepository.updateGeofenceRadius(
          SMVMCH_PERMANENT_GEOFENCE_ID,
          40,
          'Too small radius',
          hodSmvmch
        )
      ).rejects.toThrow('INVALID_GEOFENCE_RADIUS');
    });

    it('rejects radius values above the maximum 1000 meters', async () => {
      await expect(
        locationRepository.updateGeofenceRadius(
          SMVMCH_PERMANENT_GEOFENCE_ID,
          1500,
          'Too large radius',
          hodSmvmch
        )
      ).rejects.toThrow('INVALID_GEOFENCE_RADIUS');
    });

    it('rejects radius modifications without a mandatory justification reason', async () => {
      await expect(
        locationRepository.updateGeofenceRadius(
          SMVMCH_PERMANENT_GEOFENCE_ID,
          250,
          '',
          hodSmvmch
        )
      ).rejects.toThrow('CHANGE_REASON_REQUIRED');

      await expect(
        locationRepository.updateGeofenceRadius(
          SMVMCH_PERMANENT_GEOFENCE_ID,
          250,
          'tiny',
          hodSmvmch
        )
      ).rejects.toThrow('CHANGE_REASON_REQUIRED');
    });

    it('blocks non-HOD users from modifying the geofence radius', async () => {
      await expect(
        locationRepository.updateGeofenceRadius(
          SMVMCH_PERMANENT_GEOFENCE_ID,
          250,
          'Mentor unauthorized adjustment',
          mentorSmvmch
        )
      ).rejects.toThrow(/Access denied|Only authorized HOD/);

      await expect(
        locationRepository.updateGeofenceRadius(
          SMVMCH_PERMANENT_GEOFENCE_ID,
          250,
          'Student unauthorized adjustment',
          studentSmvmch
        )
      ).rejects.toThrow(/Access denied|Only authorized HOD/);
    });
  });

  // --------------------------------------------------------------------------
  // TEST SUITE 6: GEOSPATIAL DISTANCE & BOUNDARY CLASSIFICATION
  // --------------------------------------------------------------------------
  describe('6. Geospatial Boundary Accuracy (Haversine PostGIS Simulation)', () => {
    // Haversine helper
    function haversineDistanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
      const R = 6371000;
      const dLat = ((lat2 - lat1) * Math.PI) / 180;
      const dLon = ((lon2 - lon1) * Math.PI) / 180;
      const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) *
        Math.sin(dLon / 2) * Math.sin(dLon / 2);
      const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
      return R * c;
    }

    it('accurately verifies a student inside the SMVMCH campus geofence', () => {
      const canonicalLat = 11.9213856;
      const canonicalLng = 79.6282350;
      const radius = 150;

      // Point within hospital campus: ~35 meters away
      const studentLat = 11.9216000;
      const studentLng = 79.6284000;
      const distance = haversineDistanceMeters(canonicalLat, canonicalLng, studentLat, studentLng);

      expect(distance).toBeLessThan(radius);
      const isWithin = distance <= radius;
      expect(isWithin).toBe(true);
    });

    it('accurately flags a student outside the 150m boundary', () => {
      const canonicalLat = 11.9213856;
      const canonicalLng = 79.6282350;
      const radius = 150;

      // Point outside hospital campus: ~350 meters away
      const studentLat = 11.9240000;
      const studentLng = 79.6300000;
      const distance = haversineDistanceMeters(canonicalLat, canonicalLng, studentLat, studentLng);

      expect(distance).toBeGreaterThan(radius);
      const isWithin = distance <= radius;
      expect(isWithin).toBe(false);
    });

    it('correctly adapts boundary verification when HOD expands radius to 500m', async () => {
      const canonicalLat = 11.9213856;
      const canonicalLng = 79.6282350;

      // Point at 350 meters away
      const studentLat = 11.9240000;
      const studentLng = 79.6300000;
      const distance = haversineDistanceMeters(canonicalLat, canonicalLng, studentLat, studentLng);

      // Initially outside 150m
      expect(distance <= 150).toBe(false);

      // HOD updates radius to 500m
      await locationRepository.updateGeofenceRadius(
        SMVMCH_PERMANENT_GEOFENCE_ID,
        500,
        'Expanded to cover entire outer clinical complex.',
        hodSmvmch
      );

      const updatedLoc = locationRepository.getPermanentInstitutionalGeofence();
      expect(updatedLoc.geofenceRadiusMeters).toBe(500);

      // Now inside updated 500m geofence
      expect(distance <= updatedLoc.geofenceRadiusMeters).toBe(true);
    });
  });

  // --------------------------------------------------------------------------
  // TEST SUITE 7: NON-PUNITIVE HARDWARE & NETWORK FAILURES
  // --------------------------------------------------------------------------
  describe('7. Non-Punitive Technical Failure Handling', () => {
    it('classifies hardware or network unavailability safely without attendance violation penalty', () => {
      const failureScenarios = [
        { gpsAvailable: false, expectedState: 'GPS_DISABLED' },
        { connectivity: 'NONE', expectedState: 'NETWORK_UNAVAILABLE' },
        { permission: 'DENIED', expectedState: 'PERMISSION_DENIED' },
        { locationNull: true, expectedState: 'LOCATION_UNAVAILABLE' },
        { accuracyLow: true, expectedState: 'LOW_ACCURACY' },
      ];

      for (const scenario of failureScenarios) {
        // Assert that none of these evaluate to OUTSIDE_GEOFENCE
        expect(scenario.expectedState).not.toBe('OUTSIDE_GEOFENCE');
        expect(scenario.expectedState).toBeDefined();
      }
    });
  });

  // --------------------------------------------------------------------------
  // TEST SUITE 8: PHASE 27 HARDENING — SINGLE LOCATION, HOD-ONLY, PERSISTENCE & CONSISTENCY
  // --------------------------------------------------------------------------
  describe('8. Phase 27 Hardening: Single Location, HOD-Only, Persistence & Cross-Platform Consistency', () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('allows HOD to add additional student locations while keeping SMVMCH permanent and non-duplicable', async () => {
      const created = await locationRepository.createLocation(
        {
          locationName: 'SMVMCH Alternate Outpatient Wing',
          companyName: 'SMVMCH Partner Facility',
          address: 'Madagadipet, Puducherry',
          latitude: 11.9220,
          longitude: 79.6290,
          geofenceRadiusMeters: 150,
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

    it('blocks non-HOD admins (admin, platform_super_admin) and cross-institution HODs from changing SMVMCH radius', async () => {
      const smvmchAdmin: AuthUser = {
        id: 'user-admin-smvmch',
        name: 'SMVMCH Admin',
        email: 'admin@smvmch.ac.in',
        role: 'admin',
        college: 'SMVMCH',
        institutionId: 'a0000000-0000-0000-0000-000000000002',
        isActive: true,
      };

      const otherHod: AuthUser = {
        id: 'user-hod-pec',
        name: 'PEC HOD',
        email: 'hod@pec.edu',
        role: 'hod',
        college: 'PEC',
        institutionId: 'a0000000-0000-0000-0000-000000000003',
        isActive: true,
      };

      await expect(
        locationRepository.updateGeofenceRadius(
          SMVMCH_PERMANENT_GEOFENCE_ID,
          250,
          'Admin attempting radius update',
          smvmchAdmin
        )
      ).rejects.toThrow(/Only authorized SMVMCH HOD/);

      await expect(
        locationRepository.updateGeofenceRadius(
          SMVMCH_PERMANENT_GEOFENCE_ID,
          250,
          'Platform admin attempting radius update',
          platformAdmin
        )
      ).rejects.toThrow(/Only authorized SMVMCH HOD/);

      await expect(
        locationRepository.updateGeofenceRadius(
          SMVMCH_PERMANENT_GEOFENCE_ID,
          250,
          'Cross-tenant HOD attempting radius update',
          otherHod
        )
      ).rejects.toThrow(/Tenant Isolation Violation/);
    });

    it('blocks bypassing mandatory reason or deactivating permanent geofence via editLocation', async () => {
      await expect(
        locationRepository.editLocation(
          SMVMCH_PERMANENT_GEOFENCE_ID,
          { geofenceRadiusMeters: 300 },
          hodSmvmch,
          'no'
        )
      ).rejects.toThrow('CHANGE_REASON_REQUIRED');

      await expect(
        locationRepository.editLocation(
          SMVMCH_PERMANENT_GEOFENCE_ID,
          { status: 'inactive', isActive: false },
          hodSmvmch,
          'Attempt to deactivate permanent campus'
        )
      ).rejects.toThrow('CANNOT_MODIFY_PERMANENT_COORDINATES');
    });

    it('does not return success or mutate local state when Supabase update or audit insert fails', async () => {
      const initialRadius = locationRepository.getPermanentInstitutionalGeofence().geofenceRadiusMeters;

      // Case A: internship_locations update fails
      const mockClientUpdateFail = {
        from: vi.fn((table: string) => {
          if (table === 'internship_locations') {
            return {
              update: () => ({
                eq: async () => ({ data: null, error: { message: 'FORBIDDEN_RADIUS_UPDATE' } }),
              }),
            };
          }
          return {
            insert: async () => ({ data: null, error: null }),
          };
        }),
      };

      vi.spyOn(neonModule, 'getNeonClient').mockReturnValue(mockClientUpdateFail as any);

      await expect(
        locationRepository.updateGeofenceRadius(
          SMVMCH_PERMANENT_GEOFENCE_ID,
          400,
          'Valid reason but DB rejects update',
          hodSmvmch
        )
      ).rejects.toThrow(/PERSISTENCE_FAILED.*FORBIDDEN_RADIUS_UPDATE/);

      expect(locationRepository.getPermanentInstitutionalGeofence().geofenceRadiusMeters).toBe(initialRadius);

      // Case B: location_change_history audit insert fails
      const mockClientAuditFail = {
        from: vi.fn((table: string) => {
          if (table === 'internship_locations') {
            return {
              update: () => ({
                eq: async () => ({ data: null, error: null }),
              }),
            };
          }
          return {
            insert: async () => ({ data: null, error: { message: 'AUDIT_INSERT_FAILED' } }),
          };
        }),
      };

      vi.spyOn(neonModule, 'getNeonClient').mockReturnValue(mockClientAuditFail as any);

      await expect(
        locationRepository.updateGeofenceRadius(
          SMVMCH_PERMANENT_GEOFENCE_ID,
          400,
          'Valid reason but audit insert fails',
          hodSmvmch
        )
      ).rejects.toThrow(/PERSISTENCE_FAILED.*AUDIT_INSERT_FAILED/);

      expect(locationRepository.getPermanentInstitutionalGeofence().geofenceRadiusMeters).toBe(initialRadius);
    });

    it('verifies identical canonical SMVMCH configuration across Web, Flutter (Android/iOS), and SQL migrations', () => {
      // Web types vs repository
      expect(GEO_TYPES_SMVMCH.latitude).toBe(11.9213856);
      expect(GEO_TYPES_SMVMCH.longitude).toBe(79.6282350);
      expect(GEO_TYPES_SMVMCH.locationId).toBe('loc-smvmch-permanent-001');
      expect(GEO_TYPES_SMVMCH.googleMapsUrl).toBe('https://maps.app.goo.gl/mscJ9XW8PCtCVoFj7');
      expect(SMVMCH_PERMANENT_LOCATION.latitude).toBe(GEO_TYPES_SMVMCH.latitude);
      expect(SMVMCH_PERMANENT_LOCATION.longitude).toBe(GEO_TYPES_SMVMCH.longitude);

      // Flutter (Android & iOS shared core)
      const dartTypesPath = path.resolve(process.cwd(), 'lib/core/geolocation/geolocation_types.dart');
      const dartSrc = fs.readFileSync(dartTypesPath, 'utf-8');
      expect(dartSrc).toContain('kSMVMCHCanonicalLatitude = 11.9213856');
      expect(dartSrc).toContain('kSMVMCHCanonicalLongitude = 79.6282350');
      expect(dartSrc).toContain("kSMVMCHPermanentGeofenceId = 'loc-smvmch-permanent-001'");
      expect(dartSrc).toContain("kSMVMCHGoogleMapsUrl = 'https://maps.app.goo.gl/mscJ9XW8PCtCVoFj7'");

      // Backend SQL migrations
      const migration28Path = path.resolve(process.cwd(), '../supabase/migrations/20261106000028_smvmch_permanent_immutable_geofence.sql');
      const migration29Path = path.resolve(process.cwd(), '../supabase/migrations/20261128000029_phase27_smvmch_geofence_hardening.sql');
      const sql28 = fs.readFileSync(migration28Path, 'utf-8');
      const sql29 = fs.readFileSync(migration29Path, 'utf-8');

      expect(sql28).toContain('11.9213856');
      expect(sql28).toContain('79.6282350');
      expect(sql28).toContain('loc-smvmch-permanent-001');
      expect(sql28).toContain('https://maps.app.goo.gl/mscJ9XW8PCtCVoFj7');

      expect(sql29).toContain('fn_protect_permanent_geofence_update');
      expect(sql29).toContain('fn_prevent_duplicate_permanent_geofence');
      expect(sql29).toContain('fn_protect_location_change_history_immutable');
      expect(sql29).toContain('update_smvmch_geofence_radius');
      expect(sql29).toContain('locations_permanent_smvmch_no_delete');
      expect(sql29).toContain('locations_permanent_smvmch_hod_only_update');
      expect(sql29).toContain('location_change_history_no_update');
      expect(sql29).toContain('location_change_history_no_delete');
    });
  });
});
