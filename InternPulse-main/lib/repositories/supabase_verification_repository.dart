import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import '../core/auth/supabase_auth_service.dart';
import '../core/geolocation/geolocation_types.dart';
import '../core/network/network_retry.dart';
import '../models/location_verification_model.dart';
import 'verification_repository.dart';

class SupabaseVerificationRepository implements VerificationRepository {
  final SupabaseClient? _client;

  SupabaseVerificationRepository([SupabaseClient? client])
      : _client = client ?? SupabaseAuthService().client;

  SupabaseClient get _ensureClient {
    final c = _client ?? SupabaseAuthService().client;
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

  /// Phase 42: Idempotently ensure 5 randomized checks are scheduled by the backend
  Future<Map<String, dynamic>> ensureFiveCheckSchedule({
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
    }, operationName: 'ensureFiveCheckSchedule');
  }

  /// Phase 42: Retrieve 5-check progress (future check times are masked by backend for students)
  Future<Map<String, dynamic>> getFiveCheckProgress({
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
    }, operationName: 'getFiveCheckProgress');
  }

  /// Phase 42: Submit fresh GPS telemetry to authoritative backend 5-check engine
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
      });
      return Map<String, dynamic>.from(res as Map);
    }, operationName: 'submitFiveCheckVerification');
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
      debugPrint('[SupabaseVerificationRepository] Stream fallback note: $e');
      return Stream.fromFuture(getVerificationHistory(studentId));
    }
  }
}
