import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:workmanager/workmanager.dart';
import '../geolocation/mobile_location_service.dart';

const String kGeofenceCheckTask = 'in.ac.smvec.internpulse.geofence_check';
const String kWindowSyncTask = 'in.ac.smvec.internpulse.window_sync';

/// Top-level callback dispatcher required by Workmanager
@pragma('vm:entry-point')
void callbackDispatcher() {
  Workmanager().executeTask((taskName, inputData) async {
    debugPrint('[Workmanager] Executing background task: $taskName');

    switch (taskName) {
      case kGeofenceCheckTask:
        try {
          final locationService = MobileLocationService();
          final reading = await locationService.getCurrentLocation();
          if (kDebugMode) {
            debugPrint('[Workmanager] Background geofence check completed (gpsAvailable=${reading.gpsAvailable}, hasCoords=${reading.latitude != null && reading.longitude != null})');
          }
          return Future.value(true);
        } catch (e) {
          if (kDebugMode) {
            debugPrint('[Workmanager] Error in background geofence task: $e');
          }
          return Future.value(false);
        }

      case kWindowSyncTask:
        debugPrint('[Workmanager] Synchronizing verification schedule windows...');
        return Future.value(true);

      default:
        return Future.value(true);
    }
  });
}

/// Mobile Background Task Scheduling Service
class MobileWorkmanagerService {
  static final MobileWorkmanagerService _instance = MobileWorkmanagerService._internal();
  factory MobileWorkmanagerService() => _instance;
  MobileWorkmanagerService._internal();

  bool _isInitialized = false;

  /// Initialize Workmanager with the top-level callback dispatcher
  Future<void> initialize() async {
    if (_isInitialized) return;

    try {
      await Workmanager().initialize(
        callbackDispatcher,
        isInDebugMode: kDebugMode,
      );
      _isInitialized = true;
      debugPrint('[MobileWorkmanagerService] Workmanager initialized successfully.');
    } catch (e) {
      debugPrint('[MobileWorkmanagerService] Initialization note (unsupported/test environment): $e');
    }
  }

  /// Register periodic background verification during active shift hours
  Future<void> registerPeriodicVerificationTask({
    Duration frequency = const Duration(minutes: 15),
  }) async {
    try {
      await Workmanager().registerPeriodicTask(
        'geofence_periodic_task',
        kGeofenceCheckTask,
        frequency: frequency,
        constraints: Constraints(
          networkType: NetworkType.connected,
          requiresBatteryNotLow: true,
        ),
        existingWorkPolicy: ExistingWorkPolicy.keep,
      );
      debugPrint('[MobileWorkmanagerService] Periodic geofence task registered (every ${frequency.inMinutes}m).');
    } catch (e) {
      debugPrint('[MobileWorkmanagerService] Register task note: $e');
    }
  }

  /// Cancel all background scheduled tasks (e.g. on logout or shift end)
  Future<void> cancelAllTasks() async {
    try {
      await Workmanager().cancelAll();
      debugPrint('[MobileWorkmanagerService] All background tasks cancelled.');
    } catch (e) {
      debugPrint('[MobileWorkmanagerService] Cancel tasks note: $e');
    }
  }
}
