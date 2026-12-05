import 'dart:async';
import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:workmanager/workmanager.dart';
import '../auth/neon_auth_service.dart';
import '../geolocation/geolocation_types.dart';
import '../geolocation/mobile_location_service.dart';
import '../../repositories/neon_verification_repository.dart';

const String kGeofenceCheckTask = 'in.ac.smvmch.internpulse.geofence_check';
const String kWindowSyncTask = 'in.ac.smvmch.internpulse.window_sync';
const String _kOfflineCheckQueueKey =
    'internpulse_mobile_offline_check_queue_v1';

/// Top-level callback dispatcher required by Workmanager
@pragma('vm:entry-point')
void callbackDispatcher() {
  Workmanager().executeTask((taskName, inputData) async {
    debugPrint('[Workmanager] Executing background task: $taskName');

    try {
      final auth = NeonAuthService();
      await auth.initialize();
      final user = auth.client?.auth.currentUser;
      if (user == null) {
        return true;
      }

      final repo = NeonVerificationRepository(auth.client);
      final progress = await repo.getThreeCheckProgress(studentId: user.id);
      final session = progress['session'] as Map<String, dynamic>?;
      final sessionStatus =
          session?['session_status']?.toString() ?? 'NOT_STARTED';

      // Stop background tasks automatically once session is completed/not active
      if (sessionStatus != 'ACTIVE') {
        await MobileWorkmanagerService().cancelAllTasks();
        return true;
      }

      await MobileWorkmanagerService().flushOfflineCheckQueue(repo);

      final checks = (progress['checks'] as List<dynamic>? ?? []);
      final openChecks = checks.where((c) {
        final m = c as Map<String, dynamic>;
        return m['status'] == 'OPEN' && m['result_state'] == null;
      }).toList();

      if (openChecks.isEmpty) {
        return true;
      }

      final locationService = MobileLocationService();
      final reading = await locationService.getCurrentLocation();

      for (final item in openChecks) {
        final m = item as Map<String, dynamic>;
        final scheduleId = m['id'].toString();
        try {
          await repo.submitCheckVerification(
            scheduleId: scheduleId,
            latitude: reading.latitude,
            longitude: reading.longitude,
            accuracyMeters: reading.accuracyMeters,
            timestamp: reading.timestamp.toUtc(),
            gpsAvailable: reading.gpsAvailable,
            permissionGranted:
                reading.permissionStatus == LocationPermissionStatus.granted,
            isMockLocation: reading.isMockLocation,
            connectivityStatus: reading.connectivityStatus.toDbString(),
            networkUnavailable:
                reading.connectivityStatus == ConnectivityStatus.none,
          );
        } catch (e) {
          await MobileWorkmanagerService().enqueueOfflineSubmission(
            scheduleId: scheduleId,
            reading: reading,
          );
          if (kDebugMode) {
            debugPrint(
                '[Workmanager] Queued check $scheduleId for safe retry: $e');
          }
        }
      }
      return true;
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[Workmanager] Background sync note ($taskName): $e');
      }
      return true;
    }
  });
}

/// Mobile Background Task Scheduling Service (aligned with server-side 3-check schedule)
class MobileWorkmanagerService {
  static final MobileWorkmanagerService _instance =
      MobileWorkmanagerService._internal();
  factory MobileWorkmanagerService() => _instance;
  MobileWorkmanagerService._internal();

  bool _isInitialized = false;

  Future<void> initialize() async {
    if (_isInitialized) return;
    try {
      await Workmanager().initialize(
        callbackDispatcher,
        isInDebugMode: kDebugMode,
      );
      _isInitialized = true;
    } catch (e) {
      debugPrint(
          '[MobileWorkmanagerService] Initialization note (unsupported/test env): $e');
    }
  }

  /// Registers best-effort background sync with the authoritative 3-check backend schedule.
  /// Never tracks GPS continuously — only captures once when a backend window opens.
  Future<void> syncWithBackendSchedule() async {
    try {
      await Workmanager().registerPeriodicTask(
        'geofence_window_sync_task',
        kWindowSyncTask,
        frequency: const Duration(minutes: 15),
        constraints: Constraints(
          networkType: NetworkType.connected,
        ),
        existingWorkPolicy: ExistingWorkPolicy.keep,
      );
    } catch (e) {
      debugPrint('[MobileWorkmanagerService] Sync task note: $e');
    }
  }

  Future<void> enqueueOfflineSubmission({
    required String scheduleId,
    required DeviceLocationReading reading,
  }) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(_kOfflineCheckQueueKey);
      final list = raw != null
          ? List<Map<String, dynamic>>.from(jsonDecode(raw) as List)
          : <Map<String, dynamic>>[];

      if (list.any((e) => e['scheduleId'] == scheduleId)) return;

      list.add({
        'scheduleId': scheduleId,
        'latitude': reading.latitude,
        'longitude': reading.longitude,
        'accuracyMeters': reading.accuracyMeters,
        'timestamp': reading.timestamp.toUtc().toIso8601String(),
        'gpsAvailable': reading.gpsAvailable,
        'permissionGranted':
            reading.permissionStatus == LocationPermissionStatus.granted,
        'isMockLocation': reading.isMockLocation,
      });
      await prefs.setString(_kOfflineCheckQueueKey, jsonEncode(list));
    } catch (e) {
      debugPrint('[MobileWorkmanagerService] Offline queue write note: $e');
    }
  }

  Future<void> flushOfflineCheckQueue(NeonVerificationRepository repo) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(_kOfflineCheckQueueKey);
      if (raw == null || raw.isEmpty) return;

      final list = List<Map<String, dynamic>>.from(jsonDecode(raw) as List);
      if (list.isEmpty) return;

      final remaining = <Map<String, dynamic>>[];
      for (final item in list) {
        try {
          await repo.submitCheckVerification(
            scheduleId: item['scheduleId'].toString(),
            latitude: (item['latitude'] as num?)?.toDouble(),
            longitude: (item['longitude'] as num?)?.toDouble(),
            accuracyMeters: (item['accuracyMeters'] as num?)?.toDouble(),
            timestamp: DateTime.tryParse(item['timestamp']?.toString() ?? ''),
            gpsAvailable: item['gpsAvailable'] == true,
            permissionGranted: item['permissionGranted'] == true,
            isMockLocation: item['isMockLocation'] == true,
            connectivityStatus: 'WIFI',
          );
        } catch (e) {
          final msg = e.toString();
          if (msg.contains('SESSION_ENDED') ||
              msg.contains('DUPLICATE') ||
              msg.contains('NOT_FOUND')) {
            continue;
          }
          remaining.add(item);
        }
      }
      await prefs.setString(_kOfflineCheckQueueKey, jsonEncode(remaining));
    } catch (e) {
      debugPrint('[MobileWorkmanagerService] Offline flush note: $e');
    }
  }

  Future<void> clearOfflineQueue() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.remove(_kOfflineCheckQueueKey);
    } catch (_) {}
  }

  /// Cancel all background scheduled tasks immediately when session ends or user logs out.
  Future<void> cancelAllTasks() async {
    try {
      await Workmanager().cancelAll();
      await clearOfflineQueue();
    } catch (e) {
      debugPrint('[MobileWorkmanagerService] Cancel tasks note: $e');
    }
  }
}
