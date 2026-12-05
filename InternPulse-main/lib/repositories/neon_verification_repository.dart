import 'dart:async';
import 'package:flutter/foundation.dart';
import '../core/network/neon_api_client.dart';
import '../core/auth/neon_auth_service.dart';
import '../core/geolocation/geolocation_types.dart';
import '../core/network/network_retry.dart';
import '../models/location_verification_model.dart';
import 'verification_repository.dart';

class NeonVerificationRepository implements VerificationRepository {
  final NeonApiClient? _client;

  NeonVerificationRepository([NeonApiClient? client])
      : _client = client ?? NeonAuthService().client;

  NeonApiClient get _ensureClient {
    final c = _client ?? NeonAuthService().client;
    if (c == null) {
      throw const ServerException(
          'Backend database connection is not available.');
    }
    return c;
  }

  @override
  Future<List<LocationVerificationModel>> getVerificationHistory(
    String studentId, {
    int limit = 50,
  }) async {
    return NetworkRetry.execute(() async {
      final client = _ensureClient;

      final res = await client
          .from('location_verifications')
          .select()
          .eq('student_id', studentId)
          .order('created_at', ascending: false)
          .limit(limit);

      final list = res as List<dynamic>;
      return list
          .map((item) =>
              LocationVerificationModel.fromMap(item, item['id'] ?? ''))
          .toList();
    }, operationName: 'getVerificationHistory');
  }

  @override
  Future<LocationVerificationModel> recordVerification({
    required String assignmentId,
    required String studentId,
    required String eventType,
    required double? latitude,
    required double? longitude,
    double? accuracyMeters,
    double? distanceMeters,
    double? geofenceRadiusMeters,
    VerificationResultState? verificationResult,
    ConnectivityStatus? connectivityStatus,
    BatteryOptimizationStatus? batteryOptimizationStatus,
    bool consentVerified = true,
    bool withinMonitoringWindow = true,
    String? locationId,
    String? sessionId,
    bool isMockLocation = false,
    Map<String, dynamic>? deviceMetadata,
    String? remarks,
  }) async {
    return NetworkRetry.execute(() async {
      final client = _ensureClient;
      final nowIso = DateTime.now().toIso8601String();

      final resultState = verificationResult ??
          (isMockLocation
              ? VerificationResultState.verificationPending
              : (latitude != null && longitude != null
                  ? VerificationResultState.withinGeofence
                  : VerificationResultState.locationUnavailable));

      final payload = <String, dynamic>{
        'assignment_id': assignmentId,
        'student_id': studentId,
        'session_id': sessionId,
        'location_id': locationId,
        'event_type': eventType,
        'requested_at': nowIso,
        'responded_at': nowIso,
        'captured_latitude': latitude,
        'captured_longitude': longitude,
        'accuracy_meters': accuracyMeters,
        'distance_to_center_meters': distanceMeters,
        'geofence_radius_meters': geofenceRadiusMeters,
        'verification_result': resultState.toDbString(),
        'connectivity_status':
            (connectivityStatus ?? ConnectivityStatus.wifi).toDbString(),
        'battery_optimization_status':
            (batteryOptimizationStatus ?? BatteryOptimizationStatus.optimized)
                .toDbString(),
        'consent_verified': consentVerified,
        'within_monitoring_window': withinMonitoringWindow,
        'is_mock_location': isMockLocation,
        'device_metadata': deviceMetadata ?? {},
        'remarks': remarks,
        'status': isMockLocation
            ? 'spoof_detected'
            : (resultState == VerificationResultState.withinGeofence
                ? 'verified'
                : 'pending'),
      };

      final res = await client
          .from('location_verifications')
          .insert(payload)
          .select()
          .single();

      return LocationVerificationModel.fromMap(res, res['id'] ?? '');
    }, operationName: 'recordVerification');
  }

  /// Phase 42: Fetch authoritative SMVMCH permanent geofence configuration from backend
  Future<Map<String, dynamic>> getCanonicalGeofence() async {
    return NetworkRetry.execute(() async {
      final client = _ensureClient;
      final res = await client.rpc('get_canonical_geofence');
      return Map<String, dynamic>.from(res as Map);
    }, operationName: 'getCanonicalGeofence');
  }

  /// Start student internship session after inside-geofence verification; schedules 3 random checks server-side.
  Future<Map<String, dynamic>> startInternshipSession({
    required double? latitude,
    required double? longitude,
    double? accuracyMeters,
    bool gpsAvailable = true,
    bool permissionGranted = true,
    bool isMockLocation = false,
    String connectivityStatus = 'WIFI',
    int durationMinutes = 480,
    String? failureReason,
  }) async {
    final client = _ensureClient;
    final res = await client.rpc('start_internship_session', params: {
      'p_latitude': latitude,
      'p_longitude': longitude,
      'p_accuracy_meters': accuracyMeters ?? 15.0,
      'p_gps_available': gpsAvailable,
      'p_permission_granted': permissionGranted,
      'p_is_mock_location': isMockLocation,
      'p_connectivity_status': connectivityStatus,
      'p_duration_minutes': durationMinutes,
      'p_failure_reason': failureReason,
    });
    return Map<String, dynamic>.from(res as Map);
  }

  /// End active internship session, stop pending checks, and finalize summary.
  Future<Map<String, dynamic>> endInternshipSession({
    String? sessionId,
    double? latitude,
    double? longitude,
    bool gpsAvailable = true,
    bool permissionGranted = true,
  }) async {
    final client = _ensureClient;
    final res = await client.rpc('end_internship_session', params: {
      'p_session_id': sessionId,
      'p_latitude': latitude,
      'p_longitude': longitude,
      'p_gps_available': gpsAvailable,
      'p_permission_granted': permissionGranted,
    });
    return Map<String, dynamic>.from(res as Map);
  }

  /// Idempotently ensure 3 randomized checks are scheduled by the backend.
  Future<Map<String, dynamic>> ensureThreeCheckSchedule({
    required String studentId,
    String? assignmentId,
    String? targetDate,
  }) async {
    return NetworkRetry.execute(() async {
      final client = _ensureClient;
      final dateStr =
          targetDate ?? DateTime.now().toIso8601String().substring(0, 10);
      final res =
          await client.rpc('generate_daily_verification_schedule', params: {
        'p_student_id': studentId,
        'p_assignment_id': assignmentId,
        'p_target_date': dateStr,
      });
      return Map<String, dynamic>.from(res as Map);
    }, operationName: 'ensureThreeCheckSchedule');
  }

  /// Legacy compatibility alias forwarding to 3-check schedule RPC.
  Future<Map<String, dynamic>> ensureFiveCheckSchedule({
    required String studentId,
    String? assignmentId,
    String? targetDate,
  }) =>
      ensureThreeCheckSchedule(
        studentId: studentId,
        assignmentId: assignmentId,
        targetDate: targetDate,
      );

  /// Retrieve 3-check session progress (upcoming scheduled times are masked by backend for students).
  Future<Map<String, dynamic>> getThreeCheckProgress({
    required String studentId,
    String? targetDate,
  }) async {
    return NetworkRetry.execute(() async {
      final client = _ensureClient;
      final dateStr =
          targetDate ?? DateTime.now().toIso8601String().substring(0, 10);
      final res =
          await client.rpc('get_student_attendance_session_progress', params: {
        'p_student_id': studentId,
        'p_target_date': dateStr,
      });
      return Map<String, dynamic>.from(res as Map);
    }, operationName: 'getThreeCheckProgress');
  }

  /// Legacy compatibility alias forwarding to 3-check progress RPC.
  Future<Map<String, dynamic>> getFiveCheckProgress({
    required String studentId,
    String? targetDate,
  }) =>
      getThreeCheckProgress(studentId: studentId, targetDate: targetDate);

  /// Submit fresh GPS telemetry to authoritative backend 3-check engine.
  Future<Map<String, dynamic>> submitCheckVerification({
    required String scheduleId,
    required double? latitude,
    required double? longitude,
    double? accuracyMeters,
    DateTime? timestamp,
    bool gpsAvailable = true,
    bool permissionGranted = true,
    bool isMockLocation = false,
    String connectivityStatus = 'WIFI',
    String? failureReason,
    bool networkUnavailable = false,
  }) async {
    return NetworkRetry.execute(() async {
      final client = _ensureClient;
      final res = await client.rpc('submit_geofence_check_result', params: {
        'p_schedule_id': scheduleId,
        'p_captured_latitude': latitude,
        'p_captured_longitude': longitude,
        'p_accuracy_meters': accuracyMeters,
        'p_timestamp': (timestamp ?? DateTime.now().toUtc()).toIso8601String(),
        'p_gps_available': gpsAvailable,
        'p_permission_granted': permissionGranted,
        'p_is_mock_location': isMockLocation,
        'p_connectivity_status': connectivityStatus,
        'p_failure_reason': failureReason,
        'p_network_unavailable': networkUnavailable,
      });
      return Map<String, dynamic>.from(res as Map);
    }, operationName: 'submitCheckVerification');
  }

  /// Legacy compatibility alias forwarding to 3-check submission RPC.
  Future<Map<String, dynamic>> submitFiveCheckVerification({
    required String scheduleId,
    required double? latitude,
    required double? longitude,
    double? accuracyMeters,
    DateTime? timestamp,
    bool gpsAvailable = true,
    bool permissionGranted = true,
    bool isMockLocation = false,
    String connectivityStatus = 'WIFI',
    String? failureReason,
  }) =>
      submitCheckVerification(
        scheduleId: scheduleId,
        latitude: latitude,
        longitude: longitude,
        accuracyMeters: accuracyMeters,
        timestamp: timestamp,
        gpsAvailable: gpsAvailable,
        permissionGranted: permissionGranted,
        isMockLocation: isMockLocation,
        connectivityStatus: connectivityStatus,
        failureReason: failureReason,
      );

  /// Reports the signed-in student's real Location & GPS permission status to Neon Postgres.
  Future<void> reportConnectionStatus({
    required bool locationGranted,
    required bool gpsEnabled,
    bool notificationsGranted = false,
  }) async {
    try {
      final client = _client ?? NeonAuthService().client;
      if (client == null) return;
      await client.rpc('report_student_connection_status', params: {
        'p_location_granted': locationGranted,
        'p_gps_enabled': gpsEnabled,
        'p_notifications_granted': notificationsGranted,
      });
    } catch (e) {
      debugPrint(
          '[NeonVerificationRepository] Connection status sync note: $e');
    }
  }

  /// HOD (institution-wide) & Mentor (scoped) session + 3-check + alert oversight.
  Future<Map<String, dynamic>> getSupervisorSessionOversight({
    String? departmentCode,
    String? targetDate,
  }) async {
    return NetworkRetry.execute(() async {
      final client = _ensureClient;
      final res = await client.rpc('get_supervisor_session_oversight', params: {
        'p_department_code': departmentCode,
        'p_target_date': targetDate,
      });
      return Map<String, dynamic>.from(res as Map);
    }, operationName: 'getSupervisorSessionOversight');
  }

  @override
  Stream<List<LocationVerificationModel>> watchVerifications(String studentId) {
    try {
      final client = _ensureClient;
      return client
          .from('location_verifications')
          .stream(primaryKey: ['id'])
          .eq('student_id', studentId)
          .order('created_at', ascending: false)
          .map((list) => list
              .map((item) =>
                  LocationVerificationModel.fromMap(item, item['id'] ?? ''))
              .toList());
    } catch (e) {
      debugPrint('[NeonVerificationRepository] Stream fallback note: $e');
      return Stream.fromFuture(getVerificationHistory(studentId));
    }
  }
}
