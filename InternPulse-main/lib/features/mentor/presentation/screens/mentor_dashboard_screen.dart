import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import '../../../../app/router.dart';
import '../../../../core/auth/neon_auth_service.dart';
import '../../../../core/constants/academic_constants.dart';
import '../../../../core/constants/status_constants.dart';
import '../../../../core/theme/color_schemes.dart';
import '../../../../core/update/app_update_service.dart';
import '../../../../repositories/neon_department_repository.dart';
import '../../../../shared/widgets/force_password_change_dialog.dart';
import '../../../../shared/widgets/pulse_stat_card.dart';
import '../../../../shared/widgets/pulse_status_badge.dart';
import '../../../../shared/widgets/update_banner.dart';
import '../../../../shared/widgets/profile_avatar_action.dart';
import '../../../../shared/widgets/session_oversight_section.dart';
import '../../../../shared/screens/notice_board_screen.dart';

class MentorDashboardScreen extends StatefulWidget {
  const MentorDashboardScreen({super.key});

  @override
  State<MentorDashboardScreen> createState() => _MentorDashboardScreenState();
}

class _MentorDashboardScreenState extends State<MentorDashboardScreen> {
  String _selectedYear = 'All Years';
  String _selectedDept = 'All Departments';
  String _selectedStatus = 'All Status';

  // Students & dynamic departments loaded from Neon
  final List<Map<String, dynamic>> _allStudents = [];
  bool _isLoadingStudents = false;
  List<DepartmentInfo> _departments = [];
  List<Map<String, dynamic>> _permissionAlerts = [];

  @override
  void initState() {
    super.initState();
    _loadDepartments();
    _loadAssignedStudents();
    _loadPermissionAlerts();
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      if (mounted) {
        await ForcePasswordChangeDialog.enforceIfRequired(context);
      }
      if (mounted) AppUpdateService.showUpdateDialogIfAvailable(context);
    });
  }

  Future<void> _loadDepartments() async {
    final list = await NeonDepartmentRepository.fetchDepartments();
    if (mounted) setState(() => _departments = list);
  }

  Future<void> _loadAssignedStudents() async {
    if (mounted) setState(() => _isLoadingStudents = true);
    try {
      final auth = NeonAuthService();
      final client = auth.client;
      if (client == null) return;

      var mentorProfile = auth.cachedProfile;
      final currentUser = client.auth.currentUser;
      if (mentorProfile == null && currentUser != null) {
        mentorProfile = await auth.fetchAuthoritativeProfile(
          currentUser.id,
          currentUser.email ?? '',
        );
      }

      final matchTerms = <String>{};
      if (mentorProfile?.mentorId != null &&
          mentorProfile!.mentorId!.trim().isNotEmpty) {
        matchTerms.add(mentorProfile.mentorId!.trim().toLowerCase());
      }
      if (mentorProfile?.id != null && mentorProfile!.id.trim().isNotEmpty) {
        matchTerms.add(mentorProfile.id.trim().toLowerCase());
      }
      if (mentorProfile?.displayName != null &&
          mentorProfile!.displayName.trim().isNotEmpty) {
        matchTerms.add(mentorProfile.displayName.trim().toLowerCase());
      }
      if (currentUser?.id != null && currentUser!.id.trim().isNotEmpty) {
        matchTerms.add(currentUser.id.trim().toLowerCase());
      }

      if (matchTerms.isEmpty) {
        if (mounted) setState(() => _isLoadingStudents = false);
        return;
      }

      // Also resolve mentor row IDs from public.mentors when email matches
      if (mentorProfile?.email != null && mentorProfile!.email.isNotEmpty) {
        try {
          final mRows = await client
              .from('mentors')
              .select('id, mentor_id, profile_id')
              .ilike('email', mentorProfile.email)
              .limit(5);
          for (final row in (mRows as List<dynamic>)) {
            final m = Map<String, dynamic>.from(row as Map);
            for (final k in ['id', 'mentor_id', 'profile_id']) {
              final val = (m[k] ?? '').toString().trim().toLowerCase();
              if (val.isNotEmpty) matchTerms.add(val);
            }
          }
        } catch (e) {
          debugPrint('[MentorDashboardScreen] Mentors lookup note: $e');
        }
      }

      final profilesRes = await client
          .from('profiles')
          .select()
          .eq('role', 'student')
          .order('created_at', ascending: false)
          .limit(300);

      final studentsRes = await client
          .from('students')
          .select()
          .order('created_at', ascending: false)
          .limit(300);

      final assignedViaTable = <String>{};
      try {
        final assignRes = await client
            .from('internship_assignments')
            .select('student_id, mentor_id, status')
            .limit(300);
        for (final row in (assignRes as List<dynamic>)) {
          final a = Map<String, dynamic>.from(row as Map);
          final mid = (a['mentor_id'] ?? '').toString().trim().toLowerCase();
          final sid = (a['student_id'] ?? '').toString().trim().toLowerCase();
          if (mid.isNotEmpty && sid.isNotEmpty && matchTerms.contains(mid)) {
            assignedViaTable.add(sid);
          }
        }
      } catch (e) {
        debugPrint('[MentorDashboardScreen] Assignments lookup note: $e');
      }

      final deptNameMap = <String, String>{
        for (final d in _departments) d.code.toUpperCase(): d.name,
      };

      final merged = <String, Map<String, dynamic>>{};
      for (final row in (profilesRes as List<dynamic>)) {
        final p = Map<String, dynamic>.from(row as Map);
        final sid = (p['student_id'] ?? p['id'] ?? '').toString().trim();
        if (sid.isEmpty) continue;
        final dept =
            (p['department_code'] ?? 'ALLIED').toString().trim().toUpperCase();
        final mid = (p['mentor_id'] ?? '').toString().trim();
        final batchName = (p['batch_name'] ?? '').toString().trim();
        merged[sid.toLowerCase()] = <String, dynamic>{
          'profileId': (p['id'] ?? '').toString().trim(),
          'studentId': sid,
          'name': (p['full_name'] ?? p['name'] ?? 'Student Intern').toString(),
          'email': (p['email'] ?? '').toString(),
          'year': '3rd Year',
          'batchName': batchName,
          'deptCode': dept,
          'deptName': deptNameMap[dept] ?? dept,
          'mentorId': mid,
          'status': InternshipStatus.onTrack,
          'task': batchName.isNotEmpty
              ? 'Batch: $batchName'
              : 'Clinical Internship Active',
          'progress': 0.0,
          'company': 'SMVMCH',
          'lastActivity': 'Synced from portal',
        };
      }

      for (final row in (studentsRes as List<dynamic>)) {
        final s = Map<String, dynamic>.from(row as Map);
        final sid = (s['student_id'] ?? s['register_number'] ?? s['id'] ?? '')
            .toString()
            .trim();
        if (sid.isEmpty) continue;
        final existing = merged[sid.toLowerCase()];
        final rawName = (s['name'] ?? s['student_name'] ?? s['full_name'] ?? '')
            .toString()
            .trim();
        final rawDept =
            (s['department_code'] ?? existing?['deptCode'] ?? 'ALLIED')
                .toString()
                .trim()
                .toUpperCase();
        final dept = rawDept.isNotEmpty ? rawDept : 'ALLIED';
        final rawMid =
            (s['mentor_id'] ?? existing?['mentorId'] ?? '').toString().trim();
        final batchName =
            (s['batch_name'] ?? existing?['batchName'] ?? '').toString().trim();
        final statusStr = (s['status'] ?? 'onTrack').toString().toLowerCase();
        final parsedStatus = InternshipStatus.values.firstWhere(
          (e) => e.name.toLowerCase() == statusStr,
          orElse: () => InternshipStatus.onTrack,
        );
        final progressVal =
            ((s['progress'] as num?) ?? (existing?['progress'] as num?) ?? 0)
                .toDouble()
                .clamp(0.0, 100.0);

        merged[sid.toLowerCase()] = <String, dynamic>{
          'profileId': (s['profile_id'] ?? existing?['profileId'] ?? '')
              .toString()
              .trim(),
          'studentId': sid,
          'name': rawName.isNotEmpty
              ? rawName
              : (existing?['name'] ?? 'Student Intern').toString(),
          'email': (s['email'] ?? existing?['email'] ?? '').toString(),
          'year': (s['academic_year'] ?? existing?['year'] ?? '3rd Year')
              .toString(),
          'batchName': batchName,
          'deptCode': dept,
          'deptName': deptNameMap[dept] ?? dept,
          'mentorId': rawMid,
          'status': parsedStatus,
          'task': (s['work'] ?? '').toString().trim().isNotEmpty
              ? (s['work'] ?? '').toString().trim()
              : (batchName.isNotEmpty
                  ? 'Batch: $batchName'
                  : 'Clinical Internship Active'),
          'progress': progressVal,
          'company':
              (s['company'] ?? existing?['company'] ?? 'SMVMCH').toString(),
          'lastActivity': 'Synced from portal',
        };
      }

      final assigned = merged.values.where((student) {
        final mid = (student['mentorId'] ?? '').toString().trim().toLowerCase();
        final sid =
            (student['studentId'] ?? '').toString().trim().toLowerCase();
        final pid =
            (student['profileId'] ?? '').toString().trim().toLowerCase();
        return (mid.isNotEmpty && matchTerms.contains(mid)) ||
            (sid.isNotEmpty && assignedViaTable.contains(sid)) ||
            (pid.isNotEmpty && assignedViaTable.contains(pid));
      }).toList();

      if (mounted) {
        setState(() {
          _allStudents
            ..clear()
            ..addAll(assigned);
        });
      }
    } catch (e) {
      debugPrint('[MentorDashboardScreen] Assigned students load note: $e');
    } finally {
      if (mounted) setState(() => _isLoadingStudents = false);
    }
  }

  Future<void> _loadPermissionAlerts() async {
    try {
      final client = NeonAuthService().client;
      if (client == null) return;
      final res = await client
          .from('location_verifications')
          .select('student_id, verification_result, remarks, created_at')
          .inFilter(
              'verification_result', ['PERMISSION_DENIED', 'GPS_DISABLED'])
          .order('created_at', ascending: false)
          .limit(20);
      if (mounted) {
        setState(() {
          _permissionAlerts = List<Map<String, dynamic>>.from(res);
        });
      }
    } catch (e) {
      debugPrint('[MentorDashboardScreen] Permission alerts load note: $e');
    }
  }

  List<Map<String, dynamic>> get _filteredStudents {
    return _allStudents.where((s) {
      if (_selectedYear != 'All Years' && s['year'] != _selectedYear) {
        return false;
      }
      if (_selectedDept != 'All Departments' &&
          s['deptCode'] != _selectedDept) {
        return false;
      }
      if (_selectedStatus != 'All Status') {
        final st = s['status'] as InternshipStatus;
        if (st.label != _selectedStatus &&
            st.name != _selectedStatus.toLowerCase()) {
          return false;
        }
      }
      return true;
    }).toList();
  }

  @override
  Widget build(BuildContext context) {
    final filtered = _filteredStudents;

    return Scaffold(
      backgroundColor: PulseColors.background,
      appBar: AppBar(
        title: const Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Mentor Dashboard',
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(fontWeight: FontWeight.w700, fontSize: 18),
            ),
            Text(
              'Sri Manakula Vinayagar Medical College & Hospital',
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style:
                  TextStyle(fontSize: 11, color: PulseColors.onSurfaceVariant),
            ),
          ],
        ),
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh_rounded),
            tooltip: 'Refresh Assigned Students',
            onPressed: _isLoadingStudents
                ? null
                : () {
                    _loadDepartments();
                    _loadAssignedStudents();
                    _loadPermissionAlerts();
                  },
          ),
          IconButton(
            icon: const Icon(Icons.campaign_outlined),
            tooltip: 'Notice Board',
            onPressed: () {
              Navigator.of(context).push(
                MaterialPageRoute<void>(
                  builder: (_) => const NoticeBoardScreen(
                    canManage: false,
                    audienceRole: 'mentor',
                  ),
                ),
              );
            },
          ),
          const ProfileAvatarAction(),
          IconButton(
            icon: const Icon(Icons.notifications_none_rounded),
            onPressed: () {},
          ),
          IconButton(
            icon: const Icon(Icons.logout_rounded),
            tooltip: 'Logout',
            onPressed: () async {
              final confirm = await showDialog<bool>(
                context: context,
                builder: (ctx) => AlertDialog(
                  title: const Text('Log Out'),
                  content: const Text(
                      'Are you sure you want to log out of InternPulse?'),
                  actions: [
                    TextButton(
                      onPressed: () => Navigator.pop(ctx, false),
                      child: const Text('Cancel'),
                    ),
                    FilledButton(
                      onPressed: () => Navigator.pop(ctx, true),
                      style: FilledButton.styleFrom(
                          backgroundColor: PulseColors.error),
                      child: const Text('Log Out'),
                    ),
                  ],
                ),
              );
              if (confirm == true) {
                await NeonAuthService().signOut();
                if (context.mounted) {
                  context.go(AppRoutes.login);
                }
              }
            },
          ),
        ],
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const AppUpdateBanner(),

            // Student Permission Alerts (Location / GPS / Notifications denied)
            if (_permissionAlerts.isNotEmpty) ...[
              Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: PulseColors.warningContainer,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: PulseColors.warning),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Row(
                      children: [
                        Icon(Icons.warning_amber_rounded,
                            color: PulseColors.warning, size: 18),
                        SizedBox(width: 8),
                        Text(
                          'Student Permission Alerts',
                          style: TextStyle(
                              fontSize: 13, fontWeight: FontWeight.w700),
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    ..._permissionAlerts.take(5).map((alert) => Padding(
                          padding: const EdgeInsets.only(bottom: 4),
                          child: Text(
                            '${alert['student_id']}: ${alert['verification_result']} — ${alert['remarks'] ?? 'Location or GPS permission missing'}',
                            style: const TextStyle(fontSize: 12),
                          ),
                        )),
                  ],
                ),
              ),
              const SizedBox(height: 16),
            ],

            // Top Statistics Grid (Total, On Track, Delayed, Blocked, Inactive, Completed)
            const Text(
              'Cohort Overview & Real-Time Statistics',
              style: TextStyle(
                  fontSize: 18,
                  fontWeight: FontWeight.w700,
                  color: PulseColors.onSurface),
            ),
            const SizedBox(height: 12),
            LayoutBuilder(
              builder: (context, constraints) {
                final isWide = constraints.maxWidth > 700;
                final isCompact = constraints.maxWidth < 360;
                return GridView.count(
                  crossAxisCount: isWide ? 6 : 2,
                  childAspectRatio: isWide ? 1.25 : (isCompact ? 1.48 : 1.65),
                  crossAxisSpacing: 10,
                  mainAxisSpacing: 10,
                  shrinkWrap: true,
                  physics: const NeverScrollableScrollPhysics(),
                  children: [
                    PulseStatCard(
                      title: 'Total Students',
                      value: '${_allStudents.length}',
                      icon: Icons.people_alt_outlined,
                      iconColor: PulseColors.primary,
                      onTap: () => setState(() {
                        _selectedYear = 'All Years';
                        _selectedDept = 'All Departments';
                        _selectedStatus = 'All Status';
                      }),
                    ),
                    PulseStatCard(
                      title: 'On Track',
                      value:
                          '${_allStudents.where((s) => s['status'] == InternshipStatus.onTrack).length}',
                      icon: Icons.check_circle_outline,
                      iconColor: PulseColors.success,
                      onTap: () => setState(() => _selectedStatus = 'On Track'),
                    ),
                    PulseStatCard(
                      title: 'Delayed',
                      value:
                          '${_allStudents.where((s) => s['status'] == InternshipStatus.delayed).length}',
                      icon: Icons.schedule_rounded,
                      iconColor: PulseColors.warning,
                      onTap: () => setState(() => _selectedStatus = 'Delayed'),
                    ),
                    PulseStatCard(
                      title: 'Blocked',
                      value:
                          '${_allStudents.where((s) => s['status'] == InternshipStatus.blocked).length}',
                      icon: Icons.error_outline_rounded,
                      iconColor: PulseColors.error,
                      iconBackgroundColor: PulseColors.errorContainer,
                      onTap: () => setState(() => _selectedStatus = 'Blocked'),
                    ),
                    PulseStatCard(
                      title: 'Inactive',
                      value:
                          '${_allStudents.where((s) => s['status'] == InternshipStatus.inactive).length}',
                      icon: Icons.bedtime_outlined,
                      iconColor: const Color(0xFF6B7280),
                      onTap: () => setState(() => _selectedStatus = 'Inactive'),
                    ),
                    PulseStatCard(
                      title: 'Completed',
                      value:
                          '${_allStudents.where((s) => s['status'] == InternshipStatus.completed).length}',
                      icon: Icons.task_alt_rounded,
                      iconColor: PulseColors.success,
                      onTap: () =>
                          setState(() => _selectedStatus = 'Completed'),
                    ),
                  ],
                );
              },
            ),

            const SizedBox(height: 24),

            // Department-Wise Overview Section (Clickable)
            Container(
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
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Expanded(
                        child: Text(
                          'STUDENTS BY DEPARTMENT',
                          style: TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w700,
                            letterSpacing: 0.5,
                            color: PulseColors.onSurfaceVariant,
                          ),
                        ),
                      ),
                      if (_selectedDept != 'All Departments')
                        TextButton(
                          onPressed: () =>
                              setState(() => _selectedDept = 'All Departments'),
                          child: const Text('Reset Filter',
                              style: TextStyle(fontSize: 12)),
                        ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: _departments.isEmpty
                        ? [
                            const Text(
                              'No departments configured yet',
                              style: TextStyle(
                                fontSize: 12,
                                color: PulseColors.onSurfaceVariant,
                              ),
                            )
                          ]
                        : _departments.map((dept) {
                            final count = _allStudents
                                .where((s) => s['deptCode'] == dept.code)
                                .length;
                            final isSelected = _selectedDept == dept.code;
                            return InkWell(
                              onTap: () => setState(() => _selectedDept =
                                  isSelected ? 'All Departments' : dept.code),
                              borderRadius: BorderRadius.circular(8),
                              child: Container(
                                padding: const EdgeInsets.symmetric(
                                    horizontal: 10, vertical: 6),
                                decoration: BoxDecoration(
                                  color: isSelected
                                      ? PulseColors.primary
                                      : PulseColors.surfaceContainerLow,
                                  borderRadius: BorderRadius.circular(8),
                                  border: Border.all(
                                    color: isSelected
                                        ? PulseColors.primary
                                        : PulseColors.outlineVariant,
                                  ),
                                ),
                                child: Text(
                                  '${dept.code} ($count)',
                                  style: TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w600,
                                    color: isSelected
                                        ? Colors.white
                                        : PulseColors.onSurface,
                                  ),
                                ),
                              ),
                            );
                          }).toList(),
                  ),
                ],
              ),
            ),

            const SizedBox(height: 16),

            // Year-Wise Classification Section (Clickable)
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: PulseColors.surfaceContainerLowest,
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: PulseColors.outlineVariant),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'STUDENTS BY ACADEMIC YEAR',
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w700,
                      letterSpacing: 0.5,
                      color: PulseColors.onSurfaceVariant,
                    ),
                  ),
                  const SizedBox(height: 10),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      _buildYearChip('All Years'),
                      _buildYearChip('1st Year'),
                      _buildYearChip('2nd Year'),
                      _buildYearChip('3rd Year'),
                      _buildYearChip('4th Year'),
                    ],
                  ),
                ],
              ),
            ),

            const SizedBox(height: 24),

            const SessionOversightSection(isHod: false),

            const SizedBox(height: 24),

            // Prominent Combinable Student Filter Header & Controls
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'Assigned Students',
                      style: TextStyle(
                          fontSize: 18,
                          fontWeight: FontWeight.w700,
                          color: PulseColors.onSurface),
                    ),
                    Text(
                      'Showing ${filtered.length} of ${_allStudents.length} students',
                      style: const TextStyle(
                          fontSize: 12, color: PulseColors.onSurfaceVariant),
                    ),
                  ],
                ),

                // Reset all filters button
                if (_selectedYear != 'All Years' ||
                    _selectedDept != 'All Departments' ||
                    _selectedStatus != 'All Status')
                  OutlinedButton.icon(
                    onPressed: () => setState(() {
                      _selectedYear = 'All Years';
                      _selectedDept = 'All Departments';
                      _selectedStatus = 'All Status';
                    }),
                    icon: const Icon(Icons.refresh, size: 14),
                    label:
                        const Text('Reset All', style: TextStyle(fontSize: 11)),
                    style: OutlinedButton.styleFrom(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 10, vertical: 6),
                      visualDensity: VisualDensity.compact,
                    ),
                  ),
              ],
            ),

            const SizedBox(height: 12),

            // Combined Dropdown Selectors (responsive 2+1 on phones, 3-column on tablets)
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: PulseColors.surfaceContainerLowest,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: PulseColors.outlineVariant),
              ),
              child: LayoutBuilder(
                builder: (context, constraints) {
                  final yearDropdown = DropdownButtonFormField<String>(
                    value: _selectedYear,
                    isDense: true,
                    isExpanded: true,
                    decoration: const InputDecoration(
                      labelText: 'Year',
                      contentPadding:
                          EdgeInsets.symmetric(horizontal: 10, vertical: 10),
                    ),
                    items: ['All Years', ...AcademicConstants.academicYears]
                        .map((y) {
                      return DropdownMenuItem(
                        value: y,
                        child: Text(
                          y,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontSize: 12),
                        ),
                      );
                    }).toList(),
                    onChanged: (val) =>
                        setState(() => _selectedYear = val ?? 'All Years'),
                  );

                  final deptDropdown = DropdownButtonFormField<String>(
                    value: _selectedDept,
                    isDense: true,
                    isExpanded: true,
                    decoration: const InputDecoration(
                      labelText: 'Department',
                      contentPadding:
                          EdgeInsets.symmetric(horizontal: 10, vertical: 10),
                    ),
                    items: [
                      'All Departments',
                      ..._departments.map((d) => d.code)
                    ].map((d) {
                      return DropdownMenuItem(
                        value: d,
                        child: Text(
                          d,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontSize: 12),
                        ),
                      );
                    }).toList(),
                    onChanged: (val) => setState(
                        () => _selectedDept = val ?? 'All Departments'),
                  );

                  final statusDropdown = DropdownButtonFormField<String>(
                    value: _selectedStatus,
                    isDense: true,
                    isExpanded: true,
                    decoration: const InputDecoration(
                      labelText: 'Status',
                      contentPadding:
                          EdgeInsets.symmetric(horizontal: 10, vertical: 10),
                    ),
                    items: [
                      'All Status',
                      'On Track',
                      'In Progress',
                      'Delayed',
                      'Blocked',
                      'Inactive',
                      'Completed'
                    ].map((s) {
                      return DropdownMenuItem(
                        value: s,
                        child: Text(
                          s,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontSize: 12),
                        ),
                      );
                    }).toList(),
                    onChanged: (val) =>
                        setState(() => _selectedStatus = val ?? 'All Status'),
                  );

                  if (constraints.maxWidth < 600) {
                    return Column(
                      children: [
                        Row(
                          children: [
                            Expanded(child: yearDropdown),
                            const SizedBox(width: 10),
                            Expanded(child: deptDropdown),
                          ],
                        ),
                        const SizedBox(height: 10),
                        statusDropdown,
                      ],
                    );
                  }

                  return Row(
                    children: [
                      Expanded(child: yearDropdown),
                      const SizedBox(width: 10),
                      Expanded(child: deptDropdown),
                      const SizedBox(width: 10),
                      Expanded(child: statusDropdown),
                    ],
                  );
                },
              ),
            ),

            const SizedBox(height: 16),

            // Immediate Student List View (No empty state search requirement)
            if (_isLoadingStudents && _allStudents.isEmpty)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 32),
                child: Center(child: CircularProgressIndicator()),
              )
            else if (filtered.isEmpty)
              Container(
                padding: const EdgeInsets.all(32),
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: PulseColors.surfaceContainerLowest,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: PulseColors.outlineVariant),
                ),
                child: Column(
                  children: [
                    const Icon(Icons.filter_list_off_rounded,
                        size: 40, color: PulseColors.outline),
                    const SizedBox(height: 12),
                    Text(
                        _allStudents.isEmpty
                            ? 'No students assigned to your mentor ID yet'
                            : 'No students match the selected filter combination',
                        style: const TextStyle(fontWeight: FontWeight.w600)),
                    const SizedBox(height: 4),
                    TextButton(
                      onPressed: () {
                        if (_allStudents.isEmpty) {
                          _loadAssignedStudents();
                        } else {
                          setState(() {
                            _selectedYear = 'All Years';
                            _selectedDept = 'All Departments';
                            _selectedStatus = 'All Status';
                          });
                        }
                      },
                      child: Text(
                          _allStudents.isEmpty ? 'Refresh' : 'Clear Filters'),
                    ),
                  ],
                ),
              )
            else
              ListView.separated(
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                itemCount: filtered.length,
                separatorBuilder: (_, __) => const SizedBox(height: 12),
                itemBuilder: (context, index) {
                  final student = filtered[index];
                  final status = student['status'] as InternshipStatus;

                  return Container(
                    padding: const EdgeInsets.all(16),
                    decoration: BoxDecoration(
                      color: PulseColors.surfaceContainerLowest,
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: PulseColors.outlineVariant),
                      boxShadow: [
                        BoxShadow(
                          color: Colors.black.withOpacity(0.02),
                          blurRadius: 6,
                          offset: const Offset(0, 2),
                        ),
                      ],
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            CircleAvatar(
                              radius: 20,
                              backgroundColor: PulseColors.primaryContainer,
                              child: Text(
                                student['name']
                                    .toString()
                                    .substring(0, 2)
                                    .toUpperCase(),
                                style: const TextStyle(
                                    color: Colors.white,
                                    fontWeight: FontWeight.bold,
                                    fontSize: 13),
                              ),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    student['name'],
                                    style: const TextStyle(
                                        fontWeight: FontWeight.w700,
                                        fontSize: 15),
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    '${student['studentId']} • ${student['year']} • ${student['deptName']}',
                                    style: const TextStyle(
                                        color: PulseColors.onSurfaceVariant,
                                        fontSize: 12),
                                  ),
                                ],
                              ),
                            ),
                            PulseStatusBadge(status: status),
                          ],
                        ),
                        const SizedBox(height: 12),
                        Container(
                          padding: const EdgeInsets.all(10),
                          decoration: BoxDecoration(
                            color: PulseColors.surfaceContainerLow,
                            borderRadius: BorderRadius.circular(8),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                mainAxisAlignment:
                                    MainAxisAlignment.spaceBetween,
                                children: [
                                  Text(
                                    'Current Task: ${student['task']}',
                                    style: const TextStyle(
                                        fontSize: 12,
                                        fontWeight: FontWeight.w600),
                                  ),
                                  Text(
                                    '${(student['progress'] as double).toInt()}%',
                                    style: const TextStyle(
                                        fontSize: 12,
                                        fontWeight: FontWeight.w700,
                                        color: PulseColors.primary),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 6),
                              LinearProgressIndicator(
                                value: (student['progress'] as double) / 100,
                                backgroundColor: PulseColors.surfaceVariant,
                                color: status == InternshipStatus.blocked
                                    ? PulseColors.error
                                    : PulseColors.primary,
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(height: 8),
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Text(
                              'Company: ${student['company']} • Last activity: ${student['lastActivity']}',
                              style: const TextStyle(
                                  fontSize: 11,
                                  color: PulseColors.onSurfaceVariant),
                            ),
                            TextButton.icon(
                              onPressed: () =>
                                  context.push(AppRoutes.mentorMonitoring),
                              icon: const Icon(Icons.arrow_forward, size: 14),
                              label: const Text('Monitor Details',
                                  style: TextStyle(fontSize: 12)),
                              style: TextButton.styleFrom(
                                  visualDensity: VisualDensity.compact),
                            ),
                          ],
                        ),
                      ],
                    ),
                  );
                },
              ),
          ],
        ),
      ),
    );
  }

  Widget _buildYearChip(String year) {
    final isSelected = _selectedYear == year;
    return Expanded(
      child: InkWell(
        onTap: () => setState(() => _selectedYear = year),
        borderRadius: BorderRadius.circular(8),
        child: Container(
          padding: const EdgeInsets.symmetric(vertical: 8),
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: isSelected
                ? PulseColors.primary
                : PulseColors.surfaceContainerLow,
            borderRadius: BorderRadius.circular(8),
            border: Border.all(
                color: isSelected
                    ? PulseColors.primary
                    : PulseColors.outlineVariant),
          ),
          child: Text(
            year,
            style: TextStyle(
              fontSize: 11,
              fontWeight: FontWeight.w600,
              color: isSelected ? Colors.white : PulseColors.onSurface,
            ),
          ),
        ),
      ),
    );
  }
}

class MentorStudentMonitoringScreen extends StatelessWidget {
  const MentorStudentMonitoringScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: PulseColors.background,
      appBar: AppBar(title: const Text('Student Monitoring Details')),
      body: const SingleChildScrollView(
        padding: EdgeInsets.all(20),
        child: Center(
          child: Text(
              'Detailed Student Progress, Tasks, Daily Updates, Timeline & Feedback (SMVMCH)'),
        ),
      ),
    );
  }
}

class MentorAtRiskScreen extends StatelessWidget {
  const MentorAtRiskScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: PulseColors.background,
      appBar: AppBar(title: const Text('At-Risk Interns (SMVMCH)')),
      body: const SingleChildScrollView(
        padding: EdgeInsets.all(20),
        child: Center(
          child: Text(
              'Delayed, Blocked & Inactive Students Triggering Immediate Faculty Action'),
        ),
      ),
    );
  }
}

class MentorActivityScreen extends StatelessWidget {
  const MentorActivityScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: PulseColors.background,
      appBar: AppBar(title: const Text('Live Activity Stream')),
      body: const SingleChildScrollView(
        padding: EdgeInsets.all(20),
        child: Center(
          child: Text('Real-Time Firestore Activity Listener Feed'),
        ),
      ),
    );
  }
}
