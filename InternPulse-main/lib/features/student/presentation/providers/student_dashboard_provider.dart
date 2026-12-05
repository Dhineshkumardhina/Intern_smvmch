import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../../core/auth/auth_provider.dart';
import '../../../../core/geolocation/geolocation_types.dart';
import '../../../../core/geolocation/geospatial_calculator.dart';
import '../../../../core/geolocation/mobile_location_service.dart';
import '../../../../core/geolocation/anti_surveillance_guard.dart';
import '../../../../core/privacy/consent_service.dart';
import '../../../../core/scheduler/mobile_workmanager_service.dart';
import '../../../../models/attendance_model.dart';
import '../../../../models/internship_model.dart';
import '../../../../models/location_model.dart';
import '../../../../models/location_verification_model.dart';
import '../../../../models/user_model.dart';
import '../../../../repositories/attendance_repository.dart';
import '../../../../repositories/internship_repository.dart';
import '../../../../repositories/notification_repository.dart';
import '../../../../repositories/student_repository.dart';
import '../../../../repositories/neon_attendance_repository.dart';
import '../../../../repositories/neon_internship_repository.dart';
import '../../../../repositories/neon_notification_repository.dart';
import '../../../../repositories/neon_student_repository.dart';
import '../../../../repositories/neon_verification_repository.dart';
import '../../../../repositories/verification_repository.dart';

// Reusable Repository Providers
final internshipRepositoryProvider = Provider<InternshipRepository>((ref) {
  return NeonInternshipRepository();
});

final attendanceRepositoryProvider = Provider<AttendanceRepository>((ref) {
  return NeonAttendanceRepository();
});

final verificationRepositoryProvider = Provider<VerificationRepository>((ref) {
  return NeonVerificationRepository();
});

final notificationRepositoryProvider = Provider<NotificationRepository>((ref) {
  return NeonNotificationRepository();
});

final studentRepositoryProvider = Provider<StudentRepository>((ref) {
  return NeonStudentRepository();
});

/// Immutable State containing all dynamic student backend data
class StudentDashboardData {
  final UserModel profile;
  final InternshipModel? activeAssignment;
  final LocationModel? assignedLocation;
  final List<AttendanceModel> recentAttendance;
  final List<LocationVerificationModel> recentVerifications;
  final AttendanceModel? todayAttendance;
  final int unreadNotificationsCount;
  final Map<String, dynamic>? sessionProgress;

  const StudentDashboardData({
    required this.profile,
    this.activeAssignment,
    this.assignedLocation,
    this.recentAttendance = const [],
    this.recentVerifications = const [],
    this.todayAttendance,
    this.unreadNotificationsCount = 0,
    this.sessionProgress,
  });

  bool get hasActivePlacement => activeAssignment != null;

  String get sessionStatus {
    final session = sessionProgress?['session'] as Map<String, dynamic>?;
    final raw = session?['session_status']?.toString();
    if (raw != null && raw.isNotEmpty) return raw;
    if (todayAttendance?.checkOutAt != null) return 'COMPLETED';
    if (todayAttendance?.checkInAt != null) return 'ACTIVE';
    return 'NOT_STARTED';
  }

  bool get isSessionActive => sessionStatus == 'ACTIVE';
  bool get isSessionCompleted => sessionStatus == 'COMPLETED';
  bool get isCheckedInToday => isSessionActive;
  bool get isCompletedToday => isSessionCompleted;

  List<Map<String, dynamic>> get sessionChecks {
    final raw = sessionProgress?['checks'] as List<dynamic>?;
    if (raw == null) return const [];
    return raw.map((e) => Map<String, dynamic>.from(e as Map)).toList();
  }

  StudentDashboardData copyWith({
    UserModel? profile,
    InternshipModel? activeAssignment,
    LocationModel? assignedLocation,
    List<AttendanceModel>? recentAttendance,
    List<LocationVerificationModel>? recentVerifications,
    AttendanceModel? todayAttendance,
    int? unreadNotificationsCount,
    Map<String, dynamic>? sessionProgress,
  }) {
    return StudentDashboardData(
      profile: profile ?? this.profile,
      activeAssignment: activeAssignment ?? this.activeAssignment,
      assignedLocation: assignedLocation ?? this.assignedLocation,
      recentAttendance: recentAttendance ?? this.recentAttendance,
      recentVerifications: recentVerifications ?? this.recentVerifications,
      todayAttendance: todayAttendance ?? this.todayAttendance,
      unreadNotificationsCount:
          unreadNotificationsCount ?? this.unreadNotificationsCount,
      sessionProgress: sessionProgress ?? this.sessionProgress,
    );
  }
}

/// StateNotifier orchestrating loading, error, empty, and data states
class StudentDashboardNotifier
    extends StateNotifier<AsyncValue<StudentDashboardData>> {
  final Ref _ref;
  final Set<String> _autoTriggeredCheckIds = {};

  StudentDashboardNotifier(this._ref) : super(const AsyncValue.loading()) {
    loadDashboard();
  }

  Future<void> loadDashboard({bool isRefresh = false}) async {
    if (!isRefresh) {
      state = const AsyncValue.loading();
    }

    try {
      final auth = _ref.read(authProvider.notifier);
      final currentUser = auth.currentUser;

      if (currentUser == null) {
        state = AsyncValue.error(
            'User session is not active. Please sign in.', StackTrace.current);
        return;
      }

      final internshipRepo = _ref.read(internshipRepositoryProvider);
      final attendanceRepo = _ref.read(attendanceRepositoryProvider);
      final verificationRepo = _ref.read(verificationRepositoryProvider);
      final notificationRepo = _ref.read(notificationRepositoryProvider);

      final studentIdQuery = currentUser.id;

      // Parallel data retrieval with resilience
      Map<String, dynamic>? sessionProgress;
      final results = await Future.wait([
        internshipRepo.getActiveAssignment(studentIdQuery),
        attendanceRepo.getAttendanceHistory(studentIdQuery),
        attendanceRepo.getTodayAttendance(studentIdQuery),
        verificationRepo.getVerificationHistory(studentIdQuery, limit: 10),
        notificationRepo.getUnreadCount(studentIdQuery),
      ]);

      if (verificationRepo is NeonVerificationRepository) {
        try {
          await MobileWorkmanagerService()
              .flushOfflineCheckQueue(verificationRepo);
          sessionProgress = await verificationRepo.getThreeCheckProgress(
            studentId: studentIdQuery,
          );
        } catch (e) {
          debugPrint('[StudentDashboardNotifier] sessionProgress note: $e');
        }
      }

      final activeAssignment = results[0] as InternshipModel?;
      final recentAttendance = results[1] as List<AttendanceModel>;
      final todayAttendance = results[2] as AttendanceModel?;
      final recentVerifications = results[3] as List<LocationVerificationModel>;
      final unreadCount = results[4] as int;

      LocationModel? location;
      if (activeAssignment?.locationId != null) {
        location =
            await internshipRepo.getLocationById(activeAssignment!.locationId!);
      }

      final data = StudentDashboardData(
        profile: currentUser,
        activeAssignment: activeAssignment,
        assignedLocation: location,
        recentAttendance: recentAttendance,
        recentVerifications: recentVerifications,
        todayAttendance: todayAttendance,
        unreadNotificationsCount: unreadCount,
        sessionProgress: sessionProgress,
      );

      state = AsyncValue.data(data);

      // Keep Workmanager schedule synced ONLY while active; auto-run OPEN checks once due
      if (data.isSessionActive &&
          verificationRepo is NeonVerificationRepository) {
        await MobileWorkmanagerService().syncWithBackendSchedule();
        await _executeDueOpenChecksOnce(data, verificationRepo);
      } else if (data.isSessionCompleted) {
        await MobileWorkmanagerService().cancelAllTasks();
      }
    } catch (e, stack) {
      state = AsyncValue.error(e, stack);
    }
  }

  Future<void> _executeDueOpenChecksOnce(
    StudentDashboardData data,
    NeonVerificationRepository verificationRepo,
  ) async {
    for (final chk in data.sessionChecks) {
      final scheduleId = chk['id']?.toString();
      if (scheduleId == null) continue;
      if (chk['status'] == 'OPEN' &&
          chk['result_state'] == null &&
          !_autoTriggeredCheckIds.contains(scheduleId)) {
        _autoTriggeredCheckIds.add(scheduleId);
        await submitRandomCheck(scheduleId);
      }
    }
  }

  /// Authoritative START INTERNSHIP SESSION workflow (validates geofence first, schedules 3 random checks server-side)
  Future<({bool ok, String message})> startSession({
    DeviceLocationReading? deviceReading,
  }) async {
    final verificationRepo = _ref.read(verificationRepositoryProvider);
    if (verificationRepo is! NeonVerificationRepository) {
      return (ok: false, message: 'Session repository unavailable.');
    }

    try {
      final locationService = MobileLocationService();
      final reading =
          deviceReading ?? await locationService.getCurrentLocation();
      final permGranted =
          reading.permissionStatus == LocationPermissionStatus.granted;

      await verificationRepo.startInternshipSession(
        latitude: reading.latitude,
        longitude: reading.longitude,
        accuracyMeters: reading.accuracyMeters,
        gpsAvailable: reading.gpsAvailable,
        permissionGranted: permGranted,
        isMockLocation: reading.isMockLocation,
        connectivityStatus: reading.connectivityStatus.toDbString(),
      );

      await MobileWorkmanagerService().syncWithBackendSchedule();
      await loadDashboard(isRefresh: true);
      return (
        ok: true,
        message:
            'Internship session ACTIVE. 3 random location checks scheduled server-side.',
      );
    } catch (e) {
      return (
        ok: false,
        message: e.toString().replaceFirst('Exception: ', ''),
      );
    }
  }

  /// Submits single-shot GPS telemetry for an OPEN random check (with offline retry fallback)
  Future<({bool ok, String message})> submitRandomCheck(
    String scheduleId, {
    DeviceLocationReading? deviceReading,
  }) async {
    final verificationRepo = _ref.read(verificationRepositoryProvider);
    if (verificationRepo is! NeonVerificationRepository) {
      return (ok: false, message: 'Verification repository unavailable.');
    }

    final locationService = MobileLocationService();
    final reading = deviceReading ?? await locationService.getCurrentLocation();

    try {
      final res = await verificationRepo.submitCheckVerification(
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
      await loadDashboard(isRefresh: true);
      return (
        ok: res['result_state'] == 'PASS' ||
            res['result_state'] == 'WITHIN_GEOFENCE',
        message: res['message']?.toString() ?? 'Verification recorded.',
      );
    } catch (e) {
      await MobileWorkmanagerService().enqueueOfflineSubmission(
        scheduleId: scheduleId,
        reading: reading,
      );
      return (
        ok: false,
        message:
            'Network interruption detected. Check saved safely for automatic retry.',
      );
    }
  }

  /// Authoritative END INTERNSHIP SESSION workflow (cancels remaining checks and builds final summary)
  Future<({bool ok, String message})> endSession({
    DeviceLocationReading? deviceReading,
  }) async {
    final current = state.value;
    final verificationRepo = _ref.read(verificationRepositoryProvider);
    if (verificationRepo is! NeonVerificationRepository) {
      return (ok: false, message: 'Verification repository unavailable.');
    }

    try {
      final locationService = MobileLocationService();
      final reading =
          deviceReading ?? await locationService.getCurrentLocation();
      final sessionMap =
          current?.sessionProgress?['session'] as Map<String, dynamic>?;
      final sessionId =
          sessionMap?['id']?.toString() ?? current?.todayAttendance?.id;

      final res = await verificationRepo.endInternshipSession(
        sessionId: sessionId,
        latitude: reading.latitude,
        longitude: reading.longitude,
        gpsAvailable: reading.gpsAvailable,
        permissionGranted:
            reading.permissionStatus == LocationPermissionStatus.granted,
      );

      await MobileWorkmanagerService().cancelAllTasks();
      await loadDashboard(isRefresh: true);

      final summary = res['summary'] as Map<String, dynamic>?;
      final hours = summary?['total_hours'] ?? 0;
      final passed = summary?['passed_count'] ?? 0;
      return (
        ok: true,
        message:
            'Internship session COMPLETED (${hours}h logged • $passed/3 checks passed).',
      );
    } catch (e) {
      return (
        ok: false,
        message: e.toString().replaceFirst('Exception: ', ''),
      );
    }
  }

  /// Triggers student attendance check-in with real device GPS telemetry
  Future<VerificationResultState> checkIn({
    double? latitude,
    double? longitude,
    DeviceLocationReading? deviceReading,
  }) async {
    final current = state.value;
    if (current == null || current.activeAssignment == null) {
      return VerificationResultState.locationUnavailable;
    }

    try {
      final attendanceRepo = _ref.read(attendanceRepositoryProvider);
      final verificationRepo = _ref.read(verificationRepositoryProvider);
      final locationService = MobileLocationService();

      // 1. Capture genuine hardware GPS telemetry if not passed explicitly
      final reading = deviceReading ??
          (latitude != null && longitude != null
              ? DeviceLocationReading(
                  latitude: latitude,
                  longitude: longitude,
                  accuracyMeters: 10.0,
                  timestamp: DateTime.now(),
                  gpsAvailable: true,
                  permissionStatus: LocationPermissionStatus.granted,
                  connectivityStatus: ConnectivityStatus.wifi,
                )
              : await locationService.getCurrentLocation());

      final effectiveLat = reading.latitude;
      final effectiveLon = reading.longitude;

      // 2. Perform Geofence & Privacy Evaluation enforcing the Critical Safety Rule
      final consentService = ConsentService();
      final hasConsent = consentService.isConsentActive(current.profile.id);
      final loc = current.assignedLocation;
      final radius = loc?.geofenceRadiusMeters ?? 200.0;

      VerificationResultState evalResult =
          VerificationResultState.locationUnavailable;
      double? distance;

      if (loc != null) {
        evalResult = locationService.evaluateVerification(
          reading: reading,
          targetLat: loc.latitude,
          targetLon: loc.longitude,
          geofenceRadiusMeters: radius,
          consentGiven: hasConsent,
          consentTimestamp: hasConsent ? DateTime.now() : null,
          monitoringStartTime: current.activeAssignment?.monitoringStartTime,
          monitoringEndTime: current.activeAssignment?.monitoringEndTime,
          startDate: current.activeAssignment?.startDate,
          endDate: current.activeAssignment?.endDate,
        );

        if (effectiveLat != null && effectiveLon != null) {
          distance = GeospatialCalculator.calculateHaversineDistance(
            lat1: loc.latitude,
            lon1: loc.longitude,
            lat2: effectiveLat,
            lon2: effectiveLon,
          );
        }
      }

      // 3. Record attendance session
      final session = await attendanceRepo.checkIn(
        studentId: current.profile.id,
        assignmentId: current.activeAssignment!.id,
        locationId: current.activeAssignment!.locationId,
        latitude: effectiveLat,
        longitude: effectiveLon,
      );

      // 4. Record verifiable location telemetry on Neon
      await verificationRepo.recordVerification(
        assignmentId: current.activeAssignment!.id,
        studentId: current.profile.id,
        sessionId: session.id,
        locationId: current.activeAssignment!.locationId,
        eventType: 'check_in',
        latitude: evalResult == VerificationResultState.permissionDenied
            ? null
            : effectiveLat,
        longitude: evalResult == VerificationResultState.permissionDenied
            ? null
            : effectiveLon,
        accuracyMeters: reading.accuracyMeters,
        distanceMeters: distance,
        geofenceRadiusMeters: radius,
        verificationResult: evalResult,
        connectivityStatus: reading.connectivityStatus,
        batteryOptimizationStatus: reading.batteryOptimizationStatus,
        consentVerified: hasConsent,
        withinMonitoringWindow:
            evalResult != VerificationResultState.permissionDenied,
        isMockLocation: reading.isMockLocation,
      );

      await loadDashboard(isRefresh: true);
      return evalResult;
    } catch (e) {
      debugPrint('[StudentDashboardNotifier] checkIn error: $e');
      return VerificationResultState.locationUnavailable;
    }
  }

  /// Triggers student attendance check-out with real device GPS telemetry
  Future<VerificationResultState> checkOut({
    double? latitude,
    double? longitude,
    DeviceLocationReading? deviceReading,
  }) async {
    final current = state.value;
    if (current == null || current.todayAttendance == null) {
      return VerificationResultState.locationUnavailable;
    }

    try {
      final attendanceRepo = _ref.read(attendanceRepositoryProvider);
      final verificationRepo = _ref.read(verificationRepositoryProvider);
      final locationService = MobileLocationService();

      // 1. Capture genuine hardware GPS telemetry if not passed explicitly
      final reading = deviceReading ??
          (latitude != null && longitude != null
              ? DeviceLocationReading(
                  latitude: latitude,
                  longitude: longitude,
                  accuracyMeters: 10.0,
                  timestamp: DateTime.now(),
                  gpsAvailable: true,
                  permissionStatus: LocationPermissionStatus.granted,
                  connectivityStatus: ConnectivityStatus.wifi,
                )
              : await locationService.getCurrentLocation());

      final effectiveLat = reading.latitude;
      final effectiveLon = reading.longitude;

      // 2. Perform Geofence & Privacy Evaluation enforcing the Critical Safety Rule
      final consentService = ConsentService();
      final hasConsent = consentService.isConsentActive(current.profile.id);
      final loc = current.assignedLocation;
      final radius = loc?.geofenceRadiusMeters ?? 200.0;

      VerificationResultState evalResult =
          VerificationResultState.locationUnavailable;
      double? distance;

      if (loc != null) {
        evalResult = locationService.evaluateVerification(
          reading: reading,
          targetLat: loc.latitude,
          targetLon: loc.longitude,
          geofenceRadiusMeters: radius,
          consentGiven: hasConsent,
          consentTimestamp: hasConsent ? DateTime.now() : null,
          monitoringStartTime: current.activeAssignment?.monitoringStartTime,
          monitoringEndTime: current.activeAssignment?.monitoringEndTime,
          startDate: current.activeAssignment?.startDate,
          endDate: current.activeAssignment?.endDate,
        );

        if (effectiveLat != null && effectiveLon != null) {
          distance = GeospatialCalculator.calculateHaversineDistance(
            lat1: loc.latitude,
            lon1: loc.longitude,
            lat2: effectiveLat,
            lon2: effectiveLon,
          );
        }
      }

      // 3. Record attendance check-out
      await attendanceRepo.checkOut(
        sessionId: current.todayAttendance!.id,
        locationId: current.activeAssignment?.locationId,
        latitude: effectiveLat,
        longitude: effectiveLon,
      );

      // 4. Record verifiable location telemetry on Neon
      if (current.activeAssignment != null) {
        await verificationRepo.recordVerification(
          assignmentId: current.activeAssignment!.id,
          studentId: current.profile.id,
          sessionId: current.todayAttendance!.id,
          locationId: current.activeAssignment!.locationId,
          eventType: 'check_out',
          latitude: evalResult == VerificationResultState.permissionDenied
              ? null
              : effectiveLat,
          longitude: evalResult == VerificationResultState.permissionDenied
              ? null
              : effectiveLon,
          accuracyMeters: reading.accuracyMeters,
          distanceMeters: distance,
          geofenceRadiusMeters: radius,
          verificationResult: evalResult,
          connectivityStatus: reading.connectivityStatus,
          batteryOptimizationStatus: reading.batteryOptimizationStatus,
          consentVerified: hasConsent,
          withinMonitoringWindow:
              evalResult != VerificationResultState.permissionDenied,
          isMockLocation: reading.isMockLocation,
        );
      }

      await loadDashboard(isRefresh: true);
      return evalResult;
    } catch (e) {
      debugPrint('[StudentDashboardNotifier] checkOut error: $e');
      return VerificationResultState.locationUnavailable;
    }
  }
}

final studentDashboardProvider = StateNotifierProvider<StudentDashboardNotifier,
    AsyncValue<StudentDashboardData>>((ref) {
  return StudentDashboardNotifier(ref);
});
