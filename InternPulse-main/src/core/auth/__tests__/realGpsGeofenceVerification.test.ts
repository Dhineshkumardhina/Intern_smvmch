import { describe, it, expect, beforeEach } from 'vitest';
import {
  GeolocationVerificationEngine,
  geolocationVerificationEngine,
} from '../../geolocation/geolocationVerificationEngine';
import {
  GeolocationVerificationRepository,
  geolocationVerificationRepository,
} from '../../geolocation/geolocationVerificationRepository';
import {
  calculateHaversineDistance,
  computeOffsetCoordinate,
  isAccuracyAdequate,
} from '../../geolocation/geospatialCalculator';
import {
  AssignedGeofenceTarget,
  DeviceLocationMeasurement,
  StudentConsent,
  VerificationResultState,
} from '../../geolocation/geolocationTypes';

/**
 * Phase 20D: Real Device GPS & Geofence Verification Test Suite
 * Sri Manakula Vinayagar Engineering College (SMVEC)
 *
 * Verifies:
 * 1. Real GPS Integration & Zero-Fallback to Fake Coordinates
 * 2. Geofence Boundary Discrimination (Centroid, Inner, Exact, Outer, Remote)
 * 3. The Critical Safety Rule: Hardware/Network/Permission failures are NEVER OUTSIDE_GEOFENCE
 * 4. Hardware Mock-Location / Spoofing Provider Detection
 * 5. Replay Attack Prevention & Timestamp Freshness Validation
 * 6. Anti-Surveillance Privacy & DPDP Consent Compliance
 */
describe('Phase 20D: Real Device GPS & Geofence Verification Suite', () => {
  // TCS Siruseri Innovation Hub Geofence (200m radius) with 24h testing window
  const tcsTarget: AssignedGeofenceTarget = {
    assignmentId: 'asg-tcs-001',
    studentId: '23CSEBS001',
    locationId: 'loc-tcs-001',
    targetLatitude: 12.8284,
    targetLongitude: 80.2198,
    geofenceRadiusMeters: 200.0,
    monitoringStartTime: '00:00:00',
    monitoringEndTime: '23:59:59',
    startDate: '2026-01-01',
    endDate: '2026-12-31',
  };

  const validConsent: StudentConsent = {
    studentId: '23CSEBS001',
    consentGiven: true,
    consentTimestamp: '2026-01-01T08:00:00.000Z',
    consentVersion: '2026.1-DPDP',
  };

  beforeEach(() => {
    geolocationVerificationRepository.resetToDefaults();
  });

  // =========================================================================
  // 1. Geofence Boundary Tests
  // =========================================================================
  describe('1. Geofence Boundary Tests', () => {
    it('verifies coordinate centroid (0m offset) is WITHIN_GEOFENCE', () => {
      const measurement: DeviceLocationMeasurement = {
        latitude: 12.8284,
        longitude: 80.2198,
        accuracyMeters: 4.2,
        timestamp: new Date().toISOString(),
        gpsAvailable: true,
        permissionStatus: 'GRANTED',
        connectivityStatus: 'WIFI',
      };

      const result = geolocationVerificationEngine.evaluateLocationVerification(
        tcsTarget,
        measurement,
        validConsent
      );

      expect(result.verificationResult).toBe('WITHIN_GEOFENCE');
      expect(result.distanceFromAssignedLocation).toBe(0.0);
    });

    it('verifies interior location at 100m offset is WITHIN_GEOFENCE', () => {
      // 100 meters due East
      const offset = computeOffsetCoordinate(12.8284, 80.2198, 100.0, 90.0);
      const measurement: DeviceLocationMeasurement = {
        latitude: offset.latitude,
        longitude: offset.longitude,
        accuracyMeters: 6.5,
        timestamp: new Date().toISOString(),
        gpsAvailable: true,
        permissionStatus: 'GRANTED',
        connectivityStatus: 'CELLULAR',
      };

      const result = geolocationVerificationEngine.evaluateLocationVerification(
        tcsTarget,
        measurement,
        validConsent
      );

      expect(result.verificationResult).toBe('WITHIN_GEOFENCE');
      expect(result.distanceFromAssignedLocation).toBeCloseTo(100.0, 0);
    });

    it('verifies exact boundary threshold (200m) is WITHIN_GEOFENCE', () => {
      const offset = computeOffsetCoordinate(12.8284, 80.2198, 200.0, 0.0); // 200m North
      const measurement: DeviceLocationMeasurement = {
        latitude: offset.latitude,
        longitude: offset.longitude,
        accuracyMeters: 5.0,
        timestamp: new Date().toISOString(),
        gpsAvailable: true,
        permissionStatus: 'GRANTED',
        connectivityStatus: 'CELLULAR',
      };

      const result = geolocationVerificationEngine.evaluateLocationVerification(
        tcsTarget,
        measurement,
        validConsent
      );

      expect(result.verificationResult).toBe('WITHIN_GEOFENCE');
      expect(result.distanceFromAssignedLocation).toBeLessThanOrEqual(200.1);
    });

    it('verifies perimeter breach at 250m offset is OUTSIDE_GEOFENCE', () => {
      const offset = computeOffsetCoordinate(12.8284, 80.2198, 250.0, 180.0); // 250m South
      const measurement: DeviceLocationMeasurement = {
        latitude: offset.latitude,
        longitude: offset.longitude,
        accuracyMeters: 8.0,
        timestamp: new Date().toISOString(),
        gpsAvailable: true,
        permissionStatus: 'GRANTED',
        connectivityStatus: 'WIFI',
      };

      const result = geolocationVerificationEngine.evaluateLocationVerification(
        tcsTarget,
        measurement,
        validConsent
      );

      expect(result.verificationResult).toBe('OUTSIDE_GEOFENCE');
      expect(result.distanceFromAssignedLocation).toBeGreaterThan(200.0);
    });

    it('verifies remote coordinate (SMVEC campus, ~119km away) is OUTSIDE_GEOFENCE', () => {
      // SMVEC campus (11.9139° N, 79.6334° E)
      const measurement: DeviceLocationMeasurement = {
        latitude: 11.9139,
        longitude: 79.6334,
        accuracyMeters: 10.0,
        timestamp: new Date().toISOString(),
        gpsAvailable: true,
        permissionStatus: 'GRANTED',
        connectivityStatus: 'CELLULAR',
      };

      const result = geolocationVerificationEngine.evaluateLocationVerification(
        tcsTarget,
        measurement,
        validConsent
      );

      expect(result.verificationResult).toBe('OUTSIDE_GEOFENCE');
      expect(result.distanceFromAssignedLocation).toBeGreaterThan(100000);
    });
  });

  // =========================================================================
  // 2. The Critical Safety Rule: Hardware/Network/Permission Discrimination
  // =========================================================================
  describe('2. The Critical Safety Rule Discrimination', () => {
    it('RULE 1: GPS disabled is classified as GPS_DISABLED (NEVER OUTSIDE_GEOFENCE)', () => {
      const measurement: DeviceLocationMeasurement = {
        latitude: null,
        longitude: null,
        accuracyMeters: null,
        timestamp: new Date().toISOString(),
        gpsAvailable: false, // Hardware sensor off
        permissionStatus: 'GRANTED',
        connectivityStatus: 'WIFI',
      };

      const result = geolocationVerificationEngine.evaluateLocationVerification(
        tcsTarget,
        measurement,
        validConsent
      );

      expect(result.verificationResult).toBe('GPS_DISABLED');
      expect(result.verificationResult).not.toBe('OUTSIDE_GEOFENCE');
      expect(result.distanceFromAssignedLocation).toBeNull();
    });

    it('RULE 2: Permission denied is classified as PERMISSION_DENIED (NEVER OUTSIDE_GEOFENCE)', () => {
      const measurement: DeviceLocationMeasurement = {
        latitude: null,
        longitude: null,
        accuracyMeters: null,
        timestamp: new Date().toISOString(),
        gpsAvailable: true,
        permissionStatus: 'DENIED', // User denied permission
        connectivityStatus: 'WIFI',
      };

      const result = geolocationVerificationEngine.evaluateLocationVerification(
        tcsTarget,
        measurement,
        validConsent
      );

      expect(result.verificationResult).toBe('PERMISSION_DENIED');
      expect(result.verificationResult).not.toBe('OUTSIDE_GEOFENCE');
    });

    it('RULE 3: Network offline is classified as NETWORK_UNAVAILABLE (NEVER OUTSIDE_GEOFENCE)', () => {
      const measurement: DeviceLocationMeasurement = {
        latitude: 12.8284,
        longitude: 80.2198,
        accuracyMeters: 5.0,
        timestamp: new Date().toISOString(),
        gpsAvailable: true,
        permissionStatus: 'GRANTED',
        connectivityStatus: 'NONE', // Offline
      };

      const result = geolocationVerificationEngine.evaluateLocationVerification(
        tcsTarget,
        measurement,
        validConsent
      );

      expect(result.verificationResult).toBe('NETWORK_UNAVAILABLE');
      expect(result.verificationResult).not.toBe('OUTSIDE_GEOFENCE');
    });

    it('RULE 4: Inadequate GPS precision (>65m) is classified as LOW_ACCURACY (NEVER OUTSIDE_GEOFENCE)', () => {
      const measurement: DeviceLocationMeasurement = {
        latitude: 12.8284,
        longitude: 80.2198,
        accuracyMeters: 140.0, // 140m error radius exceeds 65m threshold
        timestamp: new Date().toISOString(),
        gpsAvailable: true,
        permissionStatus: 'GRANTED',
        connectivityStatus: 'CELLULAR',
      };

      const result = geolocationVerificationEngine.evaluateLocationVerification(
        tcsTarget,
        measurement,
        validConsent
      );

      expect(result.verificationResult).toBe('LOW_ACCURACY');
      expect(result.verificationResult).not.toBe('OUTSIDE_GEOFENCE');
    });

    it('RULE 5: Missing or timed out GPS fix is classified as LOCATION_UNAVAILABLE', () => {
      const measurement: DeviceLocationMeasurement = {
        latitude: null,
        longitude: null,
        accuracyMeters: null,
        timestamp: new Date().toISOString(),
        gpsAvailable: true,
        permissionStatus: 'GRANTED',
        connectivityStatus: 'WIFI',
      };

      const result = geolocationVerificationEngine.evaluateLocationVerification(
        tcsTarget,
        measurement,
        validConsent
      );

      expect(result.verificationResult).toBe('LOCATION_UNAVAILABLE');
      expect(result.verificationResult).not.toBe('OUTSIDE_GEOFENCE');
    });
  });

  // =========================================================================
  // 3. Mock-Location Provider & Anti-Tampering Detection
  // =========================================================================
  describe('3. Mock-Location Provider & Anti-Tampering Detection', () => {
    it('detects and rejects mock GPS provider (Fake GPS app)', () => {
      const measurement: DeviceLocationMeasurement = {
        latitude: 12.8284,
        longitude: 80.2198,
        accuracyMeters: 5.0,
        timestamp: new Date().toISOString(),
        gpsAvailable: true,
        permissionStatus: 'GRANTED',
        connectivityStatus: 'WIFI',
        isMockLocation: true, // Flagged by SafeDevice.isMockLocation or position.isMocked
      };

      const result = geolocationVerificationEngine.evaluateLocationVerification(
        tcsTarget,
        measurement,
        validConsent
      );

      expect(result.verificationResult).toBe('LOCATION_UNAVAILABLE');
      expect(result.isMockLocation).toBe(true);
      expect(result.remarks).toContain('Mock location provider detected');
      expect(result.distanceFromAssignedLocation).toBeNull();
    });
  });

  // =========================================================================
  // 4. Replay Attack Prevention & Timestamp Freshness
  // =========================================================================
  describe('4. Replay Attack Prevention & Timestamp Freshness', () => {
    const hardenedEngine = new GeolocationVerificationEngine({
      enforceTimestampFreshness: true,
      maxTimestampAgeMinutes: 10,
      allowFutureTimestampToleranceSeconds: 60,
    });

    it('accepts fresh, genuine real-time GPS telemetry', () => {
      const now = new Date();
      const measurement: DeviceLocationMeasurement = {
        latitude: 12.8284,
        longitude: 80.2198,
        accuracyMeters: 8.0,
        timestamp: now.toISOString(),
        gpsAvailable: true,
        permissionStatus: 'GRANTED',
        connectivityStatus: 'WIFI',
      };

      const result = hardenedEngine.evaluateLocationVerification(
        tcsTarget,
        measurement,
        validConsent
      );

      expect(result.verificationResult).toBe('WITHIN_GEOFENCE');
    });

    it('rejects stale replayed telemetry (>10 minutes old)', () => {
      const staleTime = new Date(Date.now() - 25 * 60 * 1000); // 25 minutes ago
      const measurement: DeviceLocationMeasurement = {
        latitude: 12.8284,
        longitude: 80.2198,
        accuracyMeters: 8.0,
        timestamp: staleTime.toISOString(),
        gpsAvailable: true,
        permissionStatus: 'GRANTED',
        connectivityStatus: 'WIFI',
      };

      const result = hardenedEngine.evaluateLocationVerification(
        tcsTarget,
        measurement,
        validConsent
      );

      expect(result.verificationResult).toBe('LOCATION_UNAVAILABLE');
      expect(result.remarks).toContain('Stale telemetry timestamp exceeds allowable age window');
    });

    it('rejects future-dated telemetry (clock manipulation)', () => {
      const futureTime = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes into the future
      const measurement: DeviceLocationMeasurement = {
        latitude: 12.8284,
        longitude: 80.2198,
        accuracyMeters: 8.0,
        timestamp: futureTime.toISOString(),
        gpsAvailable: true,
        permissionStatus: 'GRANTED',
        connectivityStatus: 'WIFI',
      };

      const result = hardenedEngine.evaluateLocationVerification(
        tcsTarget,
        measurement,
        validConsent
      );

      expect(result.verificationResult).toBe('LOCATION_UNAVAILABLE');
      expect(result.remarks).toContain('Future-dated telemetry timestamp detected');
    });

    it('prevents duplicate verification replay in the repository', async () => {
      const timestamp = new Date().toISOString();
      const measurement: DeviceLocationMeasurement = {
        latitude: 12.8284,
        longitude: 80.2198,
        accuracyMeters: 5.0,
        timestamp,
        gpsAvailable: true,
        permissionStatus: 'GRANTED',
        connectivityStatus: 'WIFI',
      };

      // First submission
      const record1 = await geolocationVerificationRepository.recordVerification(
        tcsTarget,
        measurement,
        validConsent
      );

      // Replay identical submission
      const record2 = await geolocationVerificationRepository.recordVerification(
        tcsTarget,
        measurement,
        validConsent
      );

      // Must detect duplicate and return identical immutable record without re-appending
      expect(record1.id).toBe(record2.id);
      expect(record2.timestamp).toBe(timestamp);
    });
  });

  // =========================================================================
  // 5. Anti-Surveillance & Informed Consent Protection
  // =========================================================================
  describe('5. Anti-Surveillance & Informed Consent Protection', () => {
    it('blocks verification collection if student has not given affirmative consent', () => {
      const measurement: DeviceLocationMeasurement = {
        latitude: 12.8284,
        longitude: 80.2198,
        accuracyMeters: 5.0,
        timestamp: new Date().toISOString(),
        gpsAvailable: true,
        permissionStatus: 'GRANTED',
        connectivityStatus: 'WIFI',
      };

      const noConsent: StudentConsent = {
        studentId: '23CSEBS001',
        consentGiven: false,
        consentTimestamp: new Date().toISOString(),
      };

      const result = geolocationVerificationEngine.evaluateLocationVerification(
        tcsTarget,
        measurement,
        noConsent
      );

      expect(result.verificationResult).toBe('PERMISSION_DENIED');
      expect(result.consentVerified).toBe(false);
      expect(result.remarks).toContain('Informed user consent not granted');
    });
  });
});
