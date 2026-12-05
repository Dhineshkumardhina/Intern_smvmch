import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../../app/router.dart';
import '../../../../core/auth/auth_provider.dart';
import '../../../../core/constants/status_constants.dart';
import '../../../../core/geolocation/geolocation_types.dart';
import '../../../../core/geolocation/mobile_location_service.dart';
import '../../../../repositories/neon_verification_repository.dart';
import '../../../../core/theme/color_schemes.dart';
import '../../../../core/update/app_update_service.dart';
import '../../../../shared/widgets/force_password_change_dialog.dart';
import '../../../../shared/widgets/pulse_stat_card.dart';
import '../../../../shared/widgets/pulse_status_badge.dart';
import '../../../../shared/widgets/update_banner.dart';
import '../../../../shared/widgets/profile_avatar_action.dart';
import '../../../../shared/screens/notice_board_screen.dart';
import '../providers/student_dashboard_provider.dart';

class StudentDashboardScreen extends ConsumerStatefulWidget {
  const StudentDashboardScreen({super.key});

  @override
  ConsumerState<StudentDashboardScreen> createState() =>
      _StudentDashboardScreenState();
}

class _StudentDashboardScreenState
    extends ConsumerState<StudentDashboardScreen> {
  LocationPermissionStatus _locationPermission =
      LocationPermissionStatus.denied;
  bool _gpsEnabled = true;
  bool _promptedPermissionsThisSession = false;
  bool _sessionActionLoading = false;
  Timer? _activeSessionPollTimer;

  @override
  void initState() {
    super.initState();
    _activeSessionPollTimer = Timer.periodic(const Duration(seconds: 25), (_) {
      final current = ref.read(studentDashboardProvider).value;
      if (mounted) {
        unawaited(_refreshConnectionTelemetry());
      }
      if (mounted && (current?.isSessionActive ?? false)) {
        ref
            .read(studentDashboardProvider.notifier)
            .loadDashboard(isRefresh: true);
      }
    });
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      if (mounted) {
        await ForcePasswordChangeDialog.enforceIfRequired(context);
      }
      if (!mounted) return;
      await _checkAndPromptPermissions();
      if (mounted) {
        await AppUpdateService.showUpdateDialogIfAvailable(context);
      }
    });
  }

  @override
  void dispose() {
    _activeSessionPollTimer?.cancel();
    super.dispose();
  }

  Future<void> _refreshConnectionTelemetry() async {
    try {
      final locationService = MobileLocationService();
      final perm = await locationService.checkPermission();
      final gps = await locationService.isGpsAvailable();
      if (mounted) {
        setState(() {
          _locationPermission = perm;
          _gpsEnabled = gps;
        });
      }
      await _syncConnectionStatus(perm, gps);
    } catch (_) {
      // Non-fatal in unit tests or offline state
    }
  }

  Future<void> _syncConnectionStatus(
      LocationPermissionStatus perm, bool gps) async {
    await NeonVerificationRepository().reportConnectionStatus(
      locationGranted: perm == LocationPermissionStatus.granted,
      gpsEnabled: gps,
    );
  }

  Future<void> _checkAndPromptPermissions() async {
    final locationService = MobileLocationService();
    final perm = await locationService.checkPermission();
    final gps = await locationService.isGpsAvailable();

    if (!mounted) return;
    setState(() {
      _locationPermission = perm;
      _gpsEnabled = gps;
    });
    unawaited(_syncConnectionStatus(perm, gps));

    if (!_promptedPermissionsThisSession &&
        perm != LocationPermissionStatus.granted &&
        perm != LocationPermissionStatus.permanentlyDenied) {
      _promptedPermissionsThisSession = true;
      await _showLocationDisclosureAndRequest();
    }
  }

  Future<void> _showLocationDisclosureAndRequest() async {
    if (!mounted) return;
    final proceed = await showDialog<bool>(
      context: context,
      barrierDismissible: false,
      builder: (ctx) => AlertDialog(
        title: const Text('Location & Attendance Permissions'),
        content: const Text(
          'InternPulse collects location telemetry exclusively during active internship shifts to verify attendance within your approved SMVMCH/workplace geofence.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Not Now'),
          ),
          ElevatedButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Allow Location'),
          ),
        ],
      ),
    );

    if (proceed != true || !mounted) return;
    final locationService = MobileLocationService();
    final updatedPerm =
        await locationService.requestPermission(requestBackground: true);
    final gps = await locationService.isGpsAvailable();

    if (!mounted) return;
    setState(() {
      _locationPermission = updatedPerm;
      _gpsEnabled = gps;
    });
    unawaited(_syncConnectionStatus(updatedPerm, gps));

    if (updatedPerm == LocationPermissionStatus.permanentlyDenied && mounted) {
      await locationService.openAppSettings();
    } else if (!gps && mounted) {
      await locationService.openLocationSettings();
    }
  }

  @override
  Widget build(BuildContext context) {
    final dashboardAsync = ref.watch(studentDashboardProvider);

    return Scaffold(
      backgroundColor: PulseColors.background,
      appBar: AppBar(
        title: const Text('Student Dashboard'),
        actions: [
          IconButton(
            icon: const Icon(Icons.campaign_outlined),
            tooltip: 'Notice Board',
            onPressed: () {
              Navigator.of(context).push(
                MaterialPageRoute<void>(
                  builder: (_) => const NoticeBoardScreen(
                    canManage: false,
                    audienceRole: 'student',
                  ),
                ),
              );
            },
          ),
          const ProfileAvatarAction(),
          // Notifications with dynamic unread badge
          Stack(
            alignment: Alignment.center,
            children: [
              IconButton(
                icon: const Icon(Icons.notifications_none_rounded),
                onPressed: () => context.push(AppRoutes.studentNotifications),
              ),
              dashboardAsync.maybeWhen(
                data: (data) => data.unreadNotificationsCount > 0
                    ? Positioned(
                        right: 8,
                        top: 8,
                        child: Container(
                          padding: const EdgeInsets.all(4),
                          decoration: const BoxDecoration(
                            color: PulseColors.error,
                            shape: BoxShape.circle,
                          ),
                          constraints:
                              const BoxConstraints(minWidth: 16, minHeight: 16),
                          child: Text(
                            '${data.unreadNotificationsCount}',
                            textAlign: TextAlign.center,
                            style: const TextStyle(
                              color: Colors.white,
                              fontSize: 9,
                              fontWeight: FontWeight.bold,
                            ),
                          ),
                        ),
                      )
                    : const SizedBox.shrink(),
                orElse: () => const SizedBox.shrink(),
              ),
            ],
          ),

          // Secure Logout Action
          IconButton(
            icon: const Icon(Icons.logout_rounded),
            tooltip: 'Sign Out',
            onPressed: () async {
              final confirmed = await showDialog<bool>(
                context: context,
                builder: (ctx) => AlertDialog(
                  title: const Text('Confirm Sign Out'),
                  content: const Text(
                      'Are you sure you want to log out of InternPulse?'),
                  actions: [
                    TextButton(
                      onPressed: () => Navigator.pop(ctx, false),
                      child: const Text('Cancel'),
                    ),
                    ElevatedButton(
                      onPressed: () => Navigator.pop(ctx, true),
                      child: const Text('Sign Out'),
                    ),
                  ],
                ),
              );

              if (confirmed == true) {
                await ref.read(authProvider.notifier).logout();
                if (context.mounted) {
                  context.go(AppRoutes.login);
                }
              }
            },
          ),
        ],
      ),
      body: dashboardAsync.when(
        // 1. LOADING STATE
        loading: () => const Center(
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              CircularProgressIndicator(),
              SizedBox(height: 16),
              Text(
                'Connecting to SMVMCH Neon backend...',
                style: TextStyle(
                    fontSize: 13, color: PulseColors.onSurfaceVariant),
              ),
            ],
          ),
        ),

        // 2. ERROR STATE WITH RETRY
        error: (error, stack) => Center(
          child: Padding(
            padding: const EdgeInsets.all(24.0),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Container(
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    color: PulseColors.errorContainer,
                    shape: BoxShape.circle,
                  ),
                  child: const Icon(Icons.wifi_off_rounded,
                      size: 36, color: PulseColors.error),
                ),
                const SizedBox(height: 16),
                const Text(
                  'Unable to Load Dashboard',
                  style: TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.bold,
                      color: PulseColors.onSurface),
                ),
                const SizedBox(height: 8),
                Text(
                  error.toString().replaceFirst('Exception: ', ''),
                  textAlign: TextAlign.center,
                  style: const TextStyle(
                      fontSize: 13, color: PulseColors.onSurfaceVariant),
                ),
                const SizedBox(height: 20),
                ElevatedButton.icon(
                  onPressed: () => ref
                      .read(studentDashboardProvider.notifier)
                      .loadDashboard(),
                  icon: const Icon(Icons.refresh_rounded),
                  label: const Text('Retry Connection'),
                ),
              ],
            ),
          ),
        ),

        // 3. AUTHENTIC DATA PRESENTATION
        data: (data) => RefreshIndicator(
          onRefresh: () => ref
              .read(studentDashboardProvider.notifier)
              .loadDashboard(isRefresh: true),
          child: SingleChildScrollView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.all(20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const AppUpdateBanner(),

                // Profile Header Card (Dynamic from Neon profiles)
                _buildProfileHeaderCard(data),

                if (_locationPermission != LocationPermissionStatus.granted ||
                    !_gpsEnabled) ...[
                  const SizedBox(height: 16),
                  _buildPermissionPromptCard(),
                ],

                const SizedBox(height: 20),

                // Active Placement Card / Empty State
                if (data.hasActivePlacement)
                  _buildActivePlacementCard(context, data)
                else
                  _buildEmptyPlacementCard(context),

                const SizedBox(height: 20),

                // Attendance Quick Check-In Bar
                _buildAttendanceActionBar(context, ref, data),

                const SizedBox(height: 20),

                // 4 Top Key Stat Cards
                _buildStatCardsGrid(data),

                const SizedBox(height: 24),

                // Action Navigation Buttons (stacked cleanly on narrow phones)
                LayoutBuilder(
                  builder: (context, constraints) {
                    if (constraints.maxWidth < 480) {
                      return Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          ElevatedButton.icon(
                            onPressed: () =>
                                context.push(AppRoutes.studentUpdateProgress),
                            icon: const Icon(Icons.add_task_rounded),
                            label: const Text('Update Today\'s Progress'),
                          ),
                          const SizedBox(height: 10),
                          OutlinedButton.icon(
                            onPressed: () =>
                                context.push(AppRoutes.studentTasks),
                            icon: const Icon(Icons.list_alt_rounded),
                            label: const Text('View All Tasks'),
                          ),
                        ],
                      );
                    }
                    return Row(
                      children: [
                        Expanded(
                          child: ElevatedButton.icon(
                            onPressed: () =>
                                context.push(AppRoutes.studentUpdateProgress),
                            icon: const Icon(Icons.add_task_rounded),
                            label: const Text('Update Today\'s Progress'),
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: OutlinedButton.icon(
                            onPressed: () =>
                                context.push(AppRoutes.studentTasks),
                            icon: const Icon(Icons.list_alt_rounded),
                            label: const Text('View All Tasks'),
                          ),
                        ),
                      ],
                    );
                  },
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildPermissionPromptCard() {
    final permDenied = _locationPermission != LocationPermissionStatus.granted;
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: PulseColors.warningContainer,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: PulseColors.warning),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(Icons.location_searching_rounded,
                  color: PulseColors.warning, size: 20),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  permDenied
                      ? 'Location Permission Required'
                      : 'Device GPS is Turned Off',
                  style: const TextStyle(
                      fontSize: 14,
                      fontWeight: FontWeight.w700,
                      color: PulseColors.onSurface),
                ),
              ),
            ],
          ),
          const SizedBox(height: 6),
          Text(
            permDenied
                ? 'Grant location access so InternPulse can verify your geofence attendance on this phone.'
                : 'Turn on device GPS/Location services to complete geofence attendance checks.',
            style: const TextStyle(
                fontSize: 12, color: PulseColors.onSurfaceVariant),
          ),
          const SizedBox(height: 10),
          SizedBox(
            width: double.infinity,
            child: ElevatedButton.icon(
              onPressed: _showLocationDisclosureAndRequest,
              icon: const Icon(Icons.security_rounded, size: 16),
              label: Text(permDenied
                  ? 'Allow Location Permission'
                  : 'Enable Device GPS'),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildProfileHeaderCard(StudentDashboardData data) {
    final initials = data.profile.displayName.isNotEmpty
        ? data.profile.displayName
            .trim()
            .split(' ')
            .map((n) => n.isNotEmpty ? n[0] : '')
            .take(2)
            .join()
            .toUpperCase()
        : 'ST';

    return Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: PulseColors.surfaceContainerLowest,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: PulseColors.outlineVariant),
      ),
      child: Row(
        children: [
          CircleAvatar(
            radius: 28,
            backgroundColor: PulseColors.primaryContainer,
            child: Text(
              initials,
              style: const TextStyle(
                color: Colors.white,
                fontWeight: FontWeight.bold,
                fontSize: 18,
              ),
            ),
          ),
          const SizedBox(width: 16),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  data.profile.displayName,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontSize: 17,
                    fontWeight: FontWeight.w700,
                    color: PulseColors.onSurface,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  'SMVMCH • ${data.profile.departmentCode} Dept • ID: ${data.profile.studentId ?? "Registered"}',
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 12,
                    color: PulseColors.onSurfaceVariant,
                  ),
                ),
                const SizedBox(height: 8),
                PulseStatusBadge(
                  status:
                      data.activeAssignment?.status ?? InternshipStatus.onTrack,
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildActivePlacementCard(
      BuildContext context, StudentDashboardData data) {
    final assignment = data.activeAssignment!;
    final locationName = assignment.locationName ?? assignment.companyName;
    final radius = assignment.geofenceRadiusMeters?.toInt() ?? 200;
    final scheduleText =
        '${assignment.monitoringStartTime ?? "09:00"} - ${assignment.monitoringEndTime ?? "18:00"} (${assignment.requiredDailyHours?.toInt() ?? 8}h Daily)';

    return Container(
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        color: PulseColors.surfaceContainerLowest,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: PulseColors.outlineVariant),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(
                  color: PulseColors.primary.withValues(alpha: 0.1),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: const Icon(Icons.apartment_rounded,
                    color: PulseColors.primary, size: 20),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      assignment.companyName,
                      style: const TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.bold,
                        color: PulseColors.onSurface,
                      ),
                    ),
                    Text(
                      '${assignment.role} • $locationName',
                      style: const TextStyle(
                        fontSize: 12,
                        color: PulseColors.onSurfaceVariant,
                      ),
                    ),
                  ],
                ),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                decoration: BoxDecoration(
                  color: PulseColors.success.withValues(alpha: 0.1),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(
                      color: PulseColors.success.withValues(alpha: 0.3)),
                ),
                child: const Text(
                  'ACTIVE PLACEMENT',
                  style: TextStyle(
                    fontSize: 10,
                    fontWeight: FontWeight.bold,
                    color: PulseColors.success,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),
          const Divider(height: 1, color: PulseColors.outlineVariant),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(
                child: Row(
                  children: [
                    const Icon(Icons.location_on_outlined,
                        size: 16, color: PulseColors.primary),
                    const SizedBox(width: 6),
                    Expanded(
                      child: Text(
                        '$radius m Geofence Radius',
                        style: const TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w600,
                          color: PulseColors.onSurface,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              Expanded(
                child: Row(
                  children: [
                    const Icon(Icons.access_time_rounded,
                        size: 16, color: PulseColors.warning),
                    const SizedBox(width: 6),
                    Expanded(
                      child: Text(
                        scheduleText,
                        style: const TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w600,
                          color: PulseColors.onSurface,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),
          SizedBox(
            width: double.infinity,
            child: OutlinedButton.icon(
              onPressed: () => context.push(AppRoutes.studentInternshipDetail,
                  extra: assignment),
              icon: const Icon(Icons.info_outline_rounded, size: 16),
              label: const Text('View Full Assignment & Geofence Details'),
              style: OutlinedButton.styleFrom(
                visualDensity: VisualDensity.compact,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(10),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildEmptyPlacementCard(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: PulseColors.surfaceContainerLowest,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: PulseColors.outlineVariant),
      ),
      child: Column(
        children: [
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: PulseColors.warning.withValues(alpha: 0.1),
              shape: BoxShape.circle,
            ),
            child: const Icon(Icons.business_center_outlined,
                color: PulseColors.warning, size: 28),
          ),
          const SizedBox(height: 12),
          const Text(
            'No Active Internship Placement',
            style: TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.bold,
                color: PulseColors.onSurface),
          ),
          const SizedBox(height: 6),
          const Text(
            'Your department HOD and faculty mentor will assign your approved host organization and geofence coordinates.',
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 12, color: PulseColors.onSurfaceVariant),
          ),
        ],
      ),
    );
  }

  Widget _buildAttendanceActionBar(
      BuildContext context, WidgetRef ref, StudentDashboardData data) {
    final sessionMap =
        data.sessionProgress?['session'] as Map<String, dynamic>?;
    final sessionStatus = data.sessionStatus;
    final isActive = sessionStatus == 'ACTIVE';
    final isCompleted = sessionStatus == 'COMPLETED';
    final startedAtRaw = sessionMap?['started_at']?.toString();
    final endedAtRaw = sessionMap?['ended_at']?.toString();
    final checks = data.sessionChecks;
    final geofenceMap =
        data.sessionProgress?['geofence'] as Map<String, dynamic>?;
    final radius =
        (geofenceMap?['geofence_radius_meters'] as num?)?.round() ?? 150;

    Map<String, dynamic>? openCheck;
    for (final c in checks) {
      if (c['status'] == 'OPEN' && c['result_state'] == null) {
        openCheck = c;
        break;
      }
    }

    String formatTime(String? iso) {
      if (iso == null || iso.isEmpty) return '--';
      final dt = DateTime.tryParse(iso)?.toLocal();
      if (dt == null) return '--';
      final h = dt.hour.toString().padLeft(2, '0');
      final m = dt.minute.toString().padLeft(2, '0');
      return '$h:$m';
    }

    String checkLabel(Map<String, dynamic> chk) {
      final resultState = chk['result_state']?.toString();
      final status = chk['status']?.toString() ?? 'SCHEDULED';
      if (status == 'CANCELLED') return 'CANCELLED';
      if (status == 'MISSED' || resultState == 'MISSED') return 'MISSED';
      if (resultState == 'PASS' || resultState == 'WITHIN_GEOFENCE') {
        return 'PASS';
      }
      if (resultState == 'OUTSIDE' || resultState == 'OUTSIDE_GEOFENCE') {
        return 'OUTSIDE';
      }
      if (resultState == 'GPS_UNAVAILABLE' ||
          resultState == 'LOCATION_UNAVAILABLE') {
        return 'GPS_UNAVAILABLE';
      }
      if (resultState == 'PERMISSION_DENIED') return 'PERMISSION_DENIED';
      if (resultState == 'NETWORK_UNAVAILABLE') return 'NETWORK_UNAVAILABLE';
      if (status == 'OPEN') return 'OPEN NOW';
      return 'SCHEDULED (Hidden)';
    }

    Color checkColor(String label) {
      if (label == 'PASS') return PulseColors.success;
      if (label == 'OUTSIDE') return PulseColors.error;
      if (label == 'OPEN NOW') return PulseColors.primary;
      if (label == 'GPS_UNAVAILABLE' ||
          label == 'PERMISSION_DENIED' ||
          label == 'NETWORK_UNAVAILABLE' ||
          label == 'MISSED') {
        return PulseColors.warning;
      }
      return PulseColors.onSurfaceVariant;
    }

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: PulseColors.surfaceContainerLowest,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: PulseColors.outlineVariant),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: isActive
                      ? PulseColors.success.withValues(alpha: 0.12)
                      : PulseColors.primary.withValues(alpha: 0.1),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Icon(
                  isCompleted
                      ? Icons.task_alt_rounded
                      : isActive
                          ? Icons.radio_button_checked_rounded
                          : Icons.play_circle_outline_rounded,
                  color: isActive ? PulseColors.success : PulseColors.primary,
                  size: 22,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      isCompleted
                          ? 'Internship Session • COMPLETED'
                          : isActive
                              ? 'Internship Session • ACTIVE'
                              : 'Internship Session (${radius}m Geofence)',
                      style: const TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.bold,
                          color: PulseColors.onSurface),
                    ),
                    Text(
                      isCompleted
                          ? 'Started ${formatTime(startedAtRaw)} • Ended ${formatTime(endedAtRaw)} • ${data.sessionProgress?['inside_count'] ?? 0}/3 Passed'
                          : isActive
                              ? 'Started at ${formatTime(startedAtRaw)} • 3 random checks managed by server'
                              : 'Start your session inside the SMVMCH geofence to schedule 3 random checks',
                      style: const TextStyle(
                          fontSize: 11, color: PulseColors.onSurfaceVariant),
                    ),
                  ],
                ),
              ),
              OutlinedButton(
                onPressed: () => context.push(AppRoutes.studentAttendance),
                style: OutlinedButton.styleFrom(
                  visualDensity: VisualDensity.compact,
                ),
                child: const Text('Logs', style: TextStyle(fontSize: 12)),
              ),
            ],
          ),
          if (checks.isNotEmpty) ...[
            const SizedBox(height: 12),
            const Divider(height: 1, color: PulseColors.outlineVariant),
            const SizedBox(height: 10),
            const Text(
              '3 Random Geofence Checks',
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w700,
                color: PulseColors.onSurface,
              ),
            ),
            const SizedBox(height: 8),
            ...checks.map((chk) {
              final label = checkLabel(chk);
              final col = checkColor(label);
              final idx = chk['check_index'] ?? 1;
              final completedAt = formatTime(chk['completed_at']?.toString());
              final dist = (chk['distance_meters'] as num?)?.round();
              return Container(
                margin: const EdgeInsets.only(bottom: 6),
                padding:
                    const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                decoration: BoxDecoration(
                  color: col.withValues(alpha: 0.06),
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: col.withValues(alpha: 0.25)),
                ),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Check #$idx of 3',
                            style: const TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.bold,
                              color: PulseColors.onSurface,
                            ),
                          ),
                          if (chk['completed_at'] != null)
                            Text(
                              'Recorded $completedAt${dist != null ? ' • ${dist}m' : ''}',
                              style: const TextStyle(
                                fontSize: 10,
                                color: PulseColors.onSurfaceVariant,
                              ),
                            )
                          else if (chk['status'] == 'SCHEDULED')
                            const Text(
                              'Verification time kept private by server',
                              style: TextStyle(
                                fontSize: 10,
                                color: PulseColors.onSurfaceVariant,
                              ),
                            ),
                        ],
                      ),
                    ),
                    Text(
                      label,
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w700,
                        color: col,
                      ),
                    ),
                  ],
                ),
              );
            }),
          ],
          if (!isCompleted) ...[
            const SizedBox(height: 12),
            if (isActive && openCheck != null) ...[
              SizedBox(
                width: double.infinity,
                child: ElevatedButton.icon(
                  onPressed: _sessionActionLoading
                      ? null
                      : () async {
                          final scheduleId = openCheck!['id'].toString();
                          setState(() => _sessionActionLoading = true);
                          final res = await ref
                              .read(studentDashboardProvider.notifier)
                              .submitRandomCheck(scheduleId);
                          if (!mounted) return;
                          setState(() => _sessionActionLoading = false);
                          ScaffoldMessenger.of(context).showSnackBar(
                            SnackBar(
                              content: Text(res.message),
                              backgroundColor: res.ok
                                  ? PulseColors.success
                                  : PulseColors.warning,
                            ),
                          );
                        },
                  icon: const Icon(Icons.my_location_rounded, size: 18),
                  label: Text(
                      'RESPOND TO CHECK #${openCheck['check_index'] ?? ''}'),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: PulseColors.primary,
                    foregroundColor: Colors.white,
                  ),
                ),
              ),
              const SizedBox(height: 8),
            ],
            SizedBox(
              width: double.infinity,
              child: isActive
                  ? ElevatedButton.icon(
                      onPressed: _sessionActionLoading
                          ? null
                          : () => _handleEndSession(context, ref),
                      icon: const Icon(Icons.stop_circle_outlined, size: 18),
                      label: const Text('END INTERNSHIP SESSION'),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: PulseColors.error,
                        foregroundColor: Colors.white,
                        visualDensity: VisualDensity.comfortable,
                      ),
                    )
                  : ElevatedButton.icon(
                      onPressed: _sessionActionLoading
                          ? null
                          : () => _handleStartSession(context, ref),
                      icon: const Icon(Icons.play_arrow_rounded, size: 18),
                      label: const Text('START INTERNSHIP SESSION'),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: PulseColors.primary,
                        foregroundColor: Colors.white,
                        visualDensity: VisualDensity.comfortable,
                      ),
                    ),
            ),
          ],
        ],
      ),
    );
  }

  Future<void> _handleStartSession(BuildContext context, WidgetRef ref) async {
    setState(() => _sessionActionLoading = true);
    final res =
        await ref.read(studentDashboardProvider.notifier).startSession();
    if (!context.mounted) return;
    setState(() => _sessionActionLoading = false);
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(res.message),
        backgroundColor: res.ok ? PulseColors.success : PulseColors.error,
        duration: const Duration(seconds: 4),
      ),
    );
  }

  Future<void> _handleEndSession(BuildContext context, WidgetRef ref) async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('End Internship Session?'),
        content: const Text(
          'Are you sure you want to end your internship session? This records your completion timestamp, stops all pending checks, cancels remaining scheduled checks, and prevents restarting today\'s session.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            style: FilledButton.styleFrom(backgroundColor: PulseColors.error),
            child: const Text('End Session'),
          ),
        ],
      ),
    );
    if (confirm != true || !context.mounted) return;

    setState(() => _sessionActionLoading = true);
    final res = await ref.read(studentDashboardProvider.notifier).endSession();
    if (!context.mounted) return;
    setState(() => _sessionActionLoading = false);
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(res.message),
        backgroundColor: res.ok ? PulseColors.primary : PulseColors.error,
        duration: const Duration(seconds: 4),
      ),
    );
  }

  Widget _buildStatCardsGrid(StudentDashboardData data) {
    final presentLogs = data.recentAttendance
        .where((s) => s.status.toLowerCase() == 'present')
        .length;
    final progressPct = data.activeAssignment == null
        ? 0
        : data.recentAttendance.isEmpty
            ? 0
            : ((presentLogs * 100) / data.recentAttendance.length).round();
    final progressVal = '$progressPct%';
    final daysRemaining = data.activeAssignment != null
        ? '${data.activeAssignment!.daysRemaining} Days'
        : '--';
    final guideName = data.activeAssignment?.assignedBy ?? 'Faculty Guide';
    final totalSessions = '${data.recentAttendance.length} Sessions';

    return LayoutBuilder(
      builder: (context, constraints) {
        final isWide = constraints.maxWidth > 600;
        final isCompact = constraints.maxWidth < 360;
        return GridView.count(
          crossAxisCount: isWide ? 4 : 2,
          childAspectRatio: isWide ? 1.25 : (isCompact ? 1.48 : 1.65),
          crossAxisSpacing: 10,
          mainAxisSpacing: 10,
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          children: [
            PulseStatCard(
              title: 'Overall Progress',
              value: progressVal,
              icon: Icons.trending_up_rounded,
              iconColor: PulseColors.primary,
            ),
            PulseStatCard(
              title: 'Attendance Logs',
              value: totalSessions,
              icon: Icons.event_available_rounded,
              iconColor: PulseColors.secondary,
            ),
            PulseStatCard(
              title: 'Days Left',
              value: daysRemaining,
              icon: Icons.calendar_today_outlined,
              iconColor: PulseColors.warning,
            ),
            PulseStatCard(
              title: 'Assigned Guide',
              value: guideName,
              icon: Icons.person_outline_rounded,
              iconColor: PulseColors.success,
            ),
          ],
        );
      },
    );
  }
}
