import 'package:flutter_test/flutter_test.dart';
import 'package:internpulse/core/geolocation/anti_surveillance_guard.dart';
import 'package:internpulse/core/geolocation/geolocation_types.dart';
import 'package:internpulse/core/geolocation/geospatial_calculator.dart';
import 'package:internpulse/core/geolocation/mobile_location_service.dart';

void main() {
  group('Phase 20D: Real Device GPS Integration & Geofence Tests', () {
    final service = MobileLocationService();
    final validConsentTimestamp = DateTime(2026, 1, 1);
    final validTimestamp = DateTime.now();

    const double tcsLat = 12.8284;
    const double tcsLon = 80.2198;
    const double geofenceRadius = 200.0;

    tearDown(() {
      service.clearSimulatedReading();
    });

    test(
        '1. Hardware Simulation Hook returns genuine simulated coordinates without hardcoding',
        () async {
      final simulated = DeviceLocationReading(
        latitude: 12.8290,
        longitude: 80.2205,
        accuracyMeters: 6.2,
        timestamp: DateTime.fromMillisecondsSinceEpoch(1772600000000),
        gpsAvailable: true,
        permissionStatus: LocationPermissionStatus.granted,
        connectivityStatus: ConnectivityStatus.wifi,
      );

      service.setSimulatedReading(simulated);
      final reading = await service.getCurrentLocation();

      expect(reading.latitude, 12.8290);
      expect(reading.longitude, 80.2205);
      expect(reading.accuracyMeters, 6.2);
      expect(reading.gpsAvailable, true);
    });

    test(
        '2. Anti-Replay: isTimestampFresh correctly identifies fresh vs stale telemetry',
        () {
      final now = DateTime.now();
      expect(MobileLocationService.isTimestampFresh(now), true);

      // 2 minutes ago is fresh
      final twoMinutesAgo = now.subtract(const Duration(minutes: 2));
      expect(MobileLocationService.isTimestampFresh(twoMinutesAgo), true);

      // 20 minutes ago is stale
      final twentyMinutesAgo = now.subtract(const Duration(minutes: 20));
      expect(MobileLocationService.isTimestampFresh(twentyMinutesAgo), false);

      // 5 minutes in future (clock skew beyond 60s tolerance)
      final futureDate = now.add(const Duration(minutes: 5));
      expect(MobileLocationService.isTimestampFresh(futureDate), false);
    });

    test(
        '3. Mock Location Provider is detected and evaluated as locationUnavailable',
        () {
      final reading = DeviceLocationReading(
        latitude: tcsLat,
        longitude: tcsLon,
        accuracyMeters: 5.0,
        timestamp: validTimestamp,
        gpsAvailable: true,
        permissionStatus: LocationPermissionStatus.granted,
        connectivityStatus: ConnectivityStatus.wifi,
        isMockLocation: true, // Mock provider active
      );

      final result = service.evaluateVerification(
        reading: reading,
        targetLat: tcsLat,
        targetLon: tcsLon,
        geofenceRadiusMeters: geofenceRadius,
        consentGiven: true,
        consentTimestamp: validConsentTimestamp,
      );

      expect(result, VerificationResultState.locationUnavailable);
      expect(result != VerificationResultState.outsideGeofence, true);
    });

    test(
        '4. Critical Safety Rule: GPS Disabled is NEVER evaluated as outsideGeofence',
        () {
      final reading = DeviceLocationReading(
        latitude: null,
        longitude: null,
        accuracyMeters: null,
        timestamp: validTimestamp,
        gpsAvailable: false, // GPS OFF
        permissionStatus: LocationPermissionStatus.granted,
        connectivityStatus: ConnectivityStatus.wifi,
      );

      final result = service.evaluateVerification(
        reading: reading,
        targetLat: tcsLat,
        targetLon: tcsLon,
        geofenceRadiusMeters: geofenceRadius,
        consentGiven: true,
        consentTimestamp: validConsentTimestamp,
      );

      expect(result, VerificationResultState.gpsDisabled);
      expect(result != VerificationResultState.outsideGeofence, true);
    });

    test(
        '5. Critical Safety Rule: Permission Denied is NEVER evaluated as outsideGeofence',
        () {
      final reading = DeviceLocationReading(
        latitude: null,
        longitude: null,
        accuracyMeters: null,
        timestamp: validTimestamp,
        gpsAvailable: true,
        permissionStatus: LocationPermissionStatus.denied, // Permission Denied
        connectivityStatus: ConnectivityStatus.cellular,
      );

      final result = service.evaluateVerification(
        reading: reading,
        targetLat: tcsLat,
        targetLon: tcsLon,
        geofenceRadiusMeters: geofenceRadius,
        consentGiven: true,
        consentTimestamp: validConsentTimestamp,
      );

      expect(result, VerificationResultState.permissionDenied);
      expect(result != VerificationResultState.outsideGeofence, true);
    });

    test(
        '6. Critical Safety Rule: Network Unavailable is NEVER evaluated as outsideGeofence',
        () {
      final reading = DeviceLocationReading(
        latitude: tcsLat,
        longitude: tcsLon,
        accuracyMeters: 5.0,
        timestamp: validTimestamp,
        gpsAvailable: true,
        permissionStatus: LocationPermissionStatus.granted,
        connectivityStatus: ConnectivityStatus.none, // OFFLINE
      );

      final result = service.evaluateVerification(
        reading: reading,
        targetLat: tcsLat,
        targetLon: tcsLon,
        geofenceRadiusMeters: geofenceRadius,
        consentGiven: true,
        consentTimestamp: validConsentTimestamp,
      );

      expect(result, VerificationResultState.networkUnavailable);
      expect(result != VerificationResultState.outsideGeofence, true);
    });

    test(
        '7. Critical Safety Rule: Low Accuracy (>65m) is NEVER evaluated as outsideGeofence',
        () {
      final reading = DeviceLocationReading(
        latitude: tcsLat,
        longitude: tcsLon,
        accuracyMeters: 95.0, // 95m exceeds 65m threshold
        timestamp: validTimestamp,
        gpsAvailable: true,
        permissionStatus: LocationPermissionStatus.granted,
        connectivityStatus: ConnectivityStatus.wifi,
      );

      final result = service.evaluateVerification(
        reading: reading,
        targetLat: tcsLat,
        targetLon: tcsLon,
        geofenceRadiusMeters: geofenceRadius,
        consentGiven: true,
        consentTimestamp: validConsentTimestamp,
      );

      expect(result, VerificationResultState.lowAccuracy);
      expect(result != VerificationResultState.outsideGeofence, true);
    });

    test(
        '8. High-confidence Genuine Fix within radius evaluates to WITHIN_GEOFENCE',
        () {
      final reading = DeviceLocationReading(
        latitude: tcsLat + 0.0002, // ~22m away
        longitude: tcsLon + 0.0002,
        accuracyMeters: 8.0,
        timestamp: validTimestamp,
        gpsAvailable: true,
        permissionStatus: LocationPermissionStatus.granted,
        connectivityStatus: ConnectivityStatus.wifi,
      );

      final result = service.evaluateVerification(
        reading: reading,
        targetLat: tcsLat,
        targetLon: tcsLon,
        geofenceRadiusMeters: geofenceRadius,
        consentGiven: true,
        consentTimestamp: validConsentTimestamp,
      );

      expect(result, VerificationResultState.withinGeofence);
    });

    test(
        '9. High-confidence Genuine Fix outside radius evaluates to OUTSIDE_GEOFENCE',
        () {
      final reading = DeviceLocationReading(
        latitude: tcsLat + 0.008, // ~900m away
        longitude: tcsLon + 0.008,
        accuracyMeters: 8.0,
        timestamp: validTimestamp,
        gpsAvailable: true,
        permissionStatus: LocationPermissionStatus.granted,
        connectivityStatus: ConnectivityStatus.cellular,
      );

      final result = service.evaluateVerification(
        reading: reading,
        targetLat: tcsLat,
        targetLon: tcsLon,
        geofenceRadiusMeters: geofenceRadius,
        consentGiven: true,
        consentTimestamp: validConsentTimestamp,
      );

      expect(result, VerificationResultState.outsideGeofence);
    });

    test(
        '10. evaluateSMVMCHGeofence evaluates canonical SMVMCH coordinates accurately',
        () {
      final reading = DeviceLocationReading(
        latitude: kSMVMCHCanonicalLatitude,
        longitude: kSMVMCHCanonicalLongitude,
        accuracyMeters: 10.0,
        timestamp: DateTime(2026, 3, 15, 11, 0),
        gpsAvailable: true,
        permissionStatus: LocationPermissionStatus.granted,
        connectivityStatus: ConnectivityStatus.wifi,
      );

      final result = service.evaluateSMVMCHGeofence(
        reading: reading,
        consentGiven: true,
        consentTimestamp: validConsentTimestamp,
      );

      expect(result, VerificationResultState.withinGeofence);
    });
  });
}
