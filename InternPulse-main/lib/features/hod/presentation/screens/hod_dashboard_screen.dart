import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import '../../../../app/router.dart';
import '../../../../core/auth/neon_auth_service.dart';
import '../../../../core/update/app_update_service.dart';
import '../../../../core/constants/academic_constants.dart';
import '../../../../core/constants/status_constants.dart';
import '../../../../core/theme/color_schemes.dart';
import '../../../../repositories/neon_department_repository.dart';
import '../../../../shared/widgets/force_password_change_dialog.dart';
import '../../../../shared/widgets/pulse_stat_card.dart';
import '../../../../shared/widgets/pulse_status_badge.dart';
import '../../../../shared/widgets/update_banner.dart';
import '../../../../shared/widgets/profile_avatar_action.dart';
import '../../../../shared/widgets/session_oversight_section.dart';
import '../../../../shared/screens/notice_board_screen.dart';
import 'hod_add_people_screen.dart';

class HodDashboardScreen extends StatefulWidget {
  const HodDashboardScreen({super.key});

  @override
  State<HodDashboardScreen> createState() => _HodDashboardScreenState();
}

class _HodDashboardScreenState extends State<HodDashboardScreen> {
  String _selectedYear = 'All Years';
  String _selectedDept = 'All Departments';
  String _selectedStatus = 'All Status';
  String _selectedMentor = 'All Mentors';

  // Students, Mentors & Departments loaded from Neon
  final List<Map<String, dynamic>> _collegeStudents = [];
  final List<Map<String, dynamic>> _mentors = [];
  List<DepartmentInfo> _departments = [];
  List<Map<String, dynamic>> _permissionAlerts = [];

  @override
  void initState() {
    super.initState();
    _loadPermissionAlerts();
    _loadDepartments();
    _loadCollegeRegistry();
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      if (mounted) {
        await ForcePasswordChangeDialog.enforceIfRequired(context);
      }
      if (mounted) AppUpdateService.showUpdateDialogIfAvailable(context);
    });
  }

  Future<void> _loadDepartments() async {
    final list = await NeonDepartmentRepository.fetchDepartments(
      activeOnly: true,
    );
    final resolved = list.isNotEmpty
        ? list
        : const [
            DepartmentInfo(
              code: 'ALLIED',
              name: 'Department of Allied Sciences',
              shortName: 'ALLIED',
            ),
          ];
    if (mounted) setState(() => _departments = resolved);
  }

  Future<void> _loadCollegeRegistry() async {
    try {
      final client = NeonAuthService().client;
      if (client == null) return;

      final studentsRes = await client
          .from('students')
          .select()
          .order('created_at', ascending: false)
          .limit(200);
      final mentorsRes = await client
          .from('mentors')
          .select()
          .order('created_at', ascending: false)
          .limit(100);
      final profilesRes = await client
          .from('profiles')
          .select()
          .inFilter('role', ['student', 'mentor'])
          .order('created_at', ascending: false)
          .limit(300);

      final mentorMap = <String, Map<String, dynamic>>{};
      for (final row in (mentorsRes as List<dynamic>)) {
        final m = Map<String, dynamic>.from(row as Map);
        final mid = (m['mentor_id'] ?? m['id'] ?? '').toString().trim();
        if (mid.isEmpty) continue;
        mentorMap[mid.toLowerCase()] = <String, dynamic>{
          'id': mid,
          'name': (m['name'] ?? m['full_name'] ?? 'Mentor').toString(),
          'email': (m['email'] ?? '').toString(),
          'departmentCode':
              (m['department_code'] ?? 'ALLIED').toString().toUpperCase(),
        };
      }
      for (final row in profilesRes) {
        final p = Map<String, dynamic>.from(row as Map);
        if ((p['role'] ?? '').toString().toLowerCase() != 'mentor') continue;
        final mid = (p['mentor_id'] ?? p['id'] ?? '').toString().trim();
        if (mid.isEmpty) continue;
        mentorMap.putIfAbsent(
          mid.toLowerCase(),
          () => <String, dynamic>{
            'id': mid,
            'name': (p['full_name'] ?? p['name'] ?? 'Mentor').toString(),
            'email': (p['email'] ?? '').toString(),
            'departmentCode':
                (p['department_code'] ?? 'ALLIED').toString().toUpperCase(),
          },
        );
      }
      final loadedMentors = mentorMap.values.toList();

      final studentMap = <String, Map<String, dynamic>>{};
      for (final row in profilesRes) {
        final p = Map<String, dynamic>.from(row as Map);
        if ((p['role'] ?? '').toString().toLowerCase() != 'student') continue;
        final sid = (p['student_id'] ?? p['id'] ?? '').toString().trim();
        if (sid.isEmpty) continue;
        final mid = (p['mentor_id'] ?? '').toString().trim();
        final resolvedMentor = mentorMap[mid.toLowerCase()]?['name'] ??
            (mid.isNotEmpty ? mid : 'Unassigned');
        studentMap[sid.toLowerCase()] = <String, dynamic>{
          'studentId': sid,
          'name': (p['full_name'] ?? p['name'] ?? 'Student').toString(),
          'email': (p['email'] ?? '').toString(),
          'phone': (p['phone'] ?? '').toString(),
          'year': '3rd Year',
          'deptCode':
              (p['department_code'] ?? 'ALLIED').toString().toUpperCase(),
          'mentorId': mid,
          'mentor': resolvedMentor.toString(),
          'company': 'SMVMCH',
          'progress': 0.0,
          'status': InternshipStatus.onTrack,
          'lastActivity': 'Synced from profile',
        };
      }

      for (final row in (studentsRes as List<dynamic>)) {
        final m = Map<String, dynamic>.from(row as Map);
        final sid =
            (m['student_id'] ?? m['register_number'] ?? '').toString().trim();
        if (sid.isEmpty) continue;
        final existing = studentMap[sid.toLowerCase()];
        final statusStr = (m['status'] as String?) ?? 'onTrack';
        final parsedStatus = InternshipStatus.values.firstWhere(
          (e) => e.name.toLowerCase() == statusStr.toLowerCase(),
          orElse: () => InternshipStatus.onTrack,
        );
        final mid =
            (m['mentor_id'] ?? existing?['mentorId'] ?? '').toString().trim();
        final resolvedMentor = mentorMap[mid.toLowerCase()]?['name'] ??
            m['mentor_name'] ??
            existing?['mentor'] ??
            (mid.isNotEmpty ? mid : 'Unassigned');
        final rawName = (m['name'] ?? m['student_name'] ?? m['full_name'] ?? '')
            .toString()
            .trim();
        studentMap[sid.toLowerCase()] = <String, dynamic>{
          'studentId': sid,
          'name': rawName.isNotEmpty
              ? rawName
              : (existing?['name'] ?? 'Student').toString(),
          'email': (m['email'] ?? existing?['email'] ?? '').toString(),
          'phone': (m['phone'] ?? existing?['phone'] ?? '').toString(),
          'year': (m['academic_year'] ?? existing?['year'] ?? '3rd Year')
              .toString(),
          'deptCode':
              (m['department_code'] ?? existing?['deptCode'] ?? 'ALLIED')
                  .toString()
                  .toUpperCase(),
          'mentorId': mid,
          'mentor': resolvedMentor.toString(),
          'company':
              (m['company'] ?? existing?['company'] ?? 'SMVMCH').toString(),
          'progress': ((m['progress'] as num?) ?? 0).toDouble() / 100.0,
          'status': parsedStatus,
          'lastActivity':
              (m['work'] ?? existing?['lastActivity'] ?? 'Synced from database')
                  .toString(),
        };
      }
      final loadedStudents = studentMap.values.toList();

      if (mounted) {
        setState(() {
          _collegeStudents
            ..clear()
            ..addAll(loadedStudents);
          _mentors
            ..clear()
            ..addAll(loadedMentors);
        });
      }
    } catch (e) {
      debugPrint('[HodDashboardScreen] Registry load note: $e');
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
      debugPrint('[HodDashboardScreen] Permission alerts load note: $e');
    }
  }

  void _openAddPeopleScreen() {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => HodAddPeopleScreen(
          existingMentors: _mentors,
          existingStudents: _collegeStudents,
          availableDepartments: _departments,
          onMentorAdded: (mentor) {
            setState(() {
              _mentors.removeWhere((m) => m['id'] == mentor['id']);
              _mentors.insert(0, mentor);
            });
          },
          onMentorDeleted: (mentorId) {
            setState(() {
              _mentors.removeWhere((m) => m['id'] == mentorId);
            });
          },
          onStudentAdded: (student) {
            setState(() {
              _collegeStudents
                  .removeWhere((s) => s['studentId'] == student['studentId']);
              _collegeStudents.insert(0, student);
            });
          },
          onStudentDeleted: (studentId) {
            setState(() {
              _collegeStudents.removeWhere((s) => s['studentId'] == studentId);
            });
          },
        ),
      ),
    );
  }

  List<Map<String, dynamic>> get _filteredStudents {
    return _collegeStudents.where((s) {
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
      if (_selectedMentor != 'All Mentors' && s['mentor'] != _selectedMentor) {
        return false;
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
              'HOD Dashboard',
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(fontWeight: FontWeight.w700, fontSize: 18),
            ),
            Text(
              'Sri Manakula Vinayagar Medical College & Hospital (SMVMCH)',
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style:
                  TextStyle(fontSize: 11, color: PulseColors.onSurfaceVariant),
            ),
          ],
        ),
        actions: [
          const ProfileAvatarAction(),
          IconButton(
            icon: const Icon(Icons.campaign_outlined),
            tooltip: 'Notice Board',
            onPressed: () {
              Navigator.of(context).push(
                MaterialPageRoute<void>(
                  builder: (_) => const NoticeBoardScreen(
                    canManage: true,
                    audienceRole: 'hod',
                  ),
                ),
              );
            },
          ),
          IconButton(
            icon: const Icon(Icons.location_on_outlined),
            tooltip: 'Location & Radius',
            onPressed: () => context.push(AppRoutes.hodLocations),
          ),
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
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _openAddPeopleScreen,
        icon: const Icon(Icons.person_add_alt_1_rounded),
        label: const Text('Add Mentor / Student'),
      ),
      body: SafeArea(
        top: false,
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 96),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const AppUpdateBanner(),
              // Breadcrumbs / Institutional Hierarchy
              Container(
                padding:
                    const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                decoration: BoxDecoration(
                  color: PulseColors.surfaceContainerLow,
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: PulseColors.outlineVariant),
                ),
                child: Wrap(
                  crossAxisAlignment: WrapCrossAlignment.center,
                  spacing: 4,
                  runSpacing: 4,
                  children: [
                    const Icon(Icons.account_balance_outlined,
                        size: 16, color: PulseColors.primary),
                    const SizedBox(width: 2),
                    const Text('SMVMCH',
                        style: TextStyle(
                            fontSize: 12, fontWeight: FontWeight.w700)),
                    const Text(' > ',
                        style: TextStyle(
                            fontSize: 12, color: PulseColors.outline)),
                    Text(_selectedYear,
                        style: const TextStyle(
                            fontSize: 12, fontWeight: FontWeight.w600)),
                    const Text(' > ',
                        style: TextStyle(
                            fontSize: 12, color: PulseColors.outline)),
                    Text(_selectedDept,
                        style: const TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w600,
                            color: PulseColors.primary)),
                  ],
                ),
              ),

              const SizedBox(height: 20),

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

              // Top HOD Statistics (1,250 Total, 820 Active, 210 Completed, 75 At Risk, 32 Inactive)
              const Text(
                'College-Level Internship Activity',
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
                        value: '${_collegeStudents.length}',
                        icon: Icons.school_outlined,
                        iconColor: PulseColors.primary,
                        onTap: () => setState(() {
                          _selectedYear = 'All Years';
                          _selectedDept = 'All Departments';
                          _selectedStatus = 'All Status';
                          _selectedMentor = 'All Mentors';
                        }),
                      ),
                      PulseStatCard(
                        title: 'Total Mentors',
                        value: '${_mentors.length}',
                        icon: Icons.supervisor_account_outlined,
                        iconColor: PulseColors.secondary,
                        onTap: _openAddPeopleScreen,
                      ),
                      PulseStatCard(
                        title: 'Active Interns',
                        value:
                            '${_collegeStudents.where((s) => s['status'] == InternshipStatus.onTrack || s['status'] == InternshipStatus.inProgress).length}',
                        icon: Icons.trending_up_rounded,
                        iconColor: PulseColors.primaryContainer,
                      ),
                      PulseStatCard(
                        title: 'Completed',
                        value:
                            '${_collegeStudents.where((s) => s['status'] == InternshipStatus.completed).length}',
                        icon: Icons.task_alt_rounded,
                        iconColor: PulseColors.success,
                      ),
                      PulseStatCard(
                        title: 'At Risk',
                        value:
                            '${_collegeStudents.where((s) => s['status'] == InternshipStatus.blocked).length}',
                        icon: Icons.warning_amber_rounded,
                        iconColor: PulseColors.error,
                        iconBackgroundColor: PulseColors.errorContainer,
                        onTap: () =>
                            setState(() => _selectedStatus = 'Blocked'),
                      ),
                      PulseStatCard(
                        title: 'Inactive',
                        value:
                            '${_collegeStudents.where((s) => s['status'] == InternshipStatus.inactive).length}',
                        icon: Icons.bedtime_outlined,
                        iconColor: const Color(0xFF6B7280),
                        onTap: () =>
                            setState(() => _selectedStatus = 'Inactive'),
                      ),
                    ],
                  );
                },
              ),

              const SizedBox(height: 16),

              // Year-Wise Overview Cards (1st, 2nd, 3rd, 4th Year)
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
                      'YEAR-WISE CLASSIFICATION',
                      style: TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w700,
                        letterSpacing: 0.5,
                        color: PulseColors.onSurfaceVariant,
                      ),
                    ),
                    const SizedBox(height: 12),
                    LayoutBuilder(
                      builder: (context, constraints) {
                        final cols = constraints.maxWidth >= 600 ? 3 : 2;
                        const spacing = 8.0;
                        final itemWidth =
                            (constraints.maxWidth - (spacing * (cols - 1))) /
                                cols;
                        final years = [
                          'All Years',
                          ...AcademicConstants.academicYears
                        ];
                        return Wrap(
                          spacing: spacing,
                          runSpacing: spacing,
                          children: years.map((yr) {
                            final count = yr == 'All Years'
                                ? _collegeStudents.length
                                : _collegeStudents
                                    .where((s) => s['year'] == yr)
                                    .length;
                            return SizedBox(
                              width: itemWidth,
                              child: _buildYearTile(
                                yr,
                                '$count Interns',
                                _selectedYear == yr,
                              ),
                            );
                          }).toList(),
                        );
                      },
                    ),
                  ],
                ),
              ),

              const SizedBox(height: 24),

              // Students Requiring Attention (At-Risk Section)
              if (_collegeStudents
                  .where((s) =>
                      s['status'] == InternshipStatus.blocked ||
                      s['status'] == InternshipStatus.inactive)
                  .isNotEmpty)
                Container(
                  padding: const EdgeInsets.all(18),
                  decoration: BoxDecoration(
                    color: const Color(0xFFFFF1F2),
                    borderRadius: BorderRadius.circular(16),
                    border: Border.all(color: const Color(0xFFFECDD3)),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Row(
                        children: [
                          Icon(Icons.warning_amber_rounded,
                              color: PulseColors.error, size: 20),
                          SizedBox(width: 8),
                          Text(
                            'STUDENTS REQUIRING ATTENTION',
                            style: TextStyle(
                              fontSize: 14,
                              fontWeight: FontWeight.w700,
                              color: PulseColors.error,
                              letterSpacing: 0.5,
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 12),
                      const Text(
                        'No students requiring attention yet. Add students through the application to begin monitoring.',
                        style: TextStyle(
                            fontSize: 12, color: PulseColors.onSurfaceVariant),
                      ),
                    ],
                  ),
                )
              else
                Container(
                  padding: const EdgeInsets.all(18),
                  decoration: BoxDecoration(
                    color: PulseColors.surfaceContainerLowest,
                    borderRadius: BorderRadius.circular(16),
                    border: Border.all(color: PulseColors.outlineVariant),
                  ),
                  child: const Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Icon(Icons.check_circle_outline,
                              color: PulseColors.success, size: 20),
                          SizedBox(width: 8),
                          Text(
                            'No students added yet',
                            style: TextStyle(
                              fontSize: 14,
                              fontWeight: FontWeight.w700,
                              color: PulseColors.onSurfaceVariant,
                              letterSpacing: 0.5,
                            ),
                          ),
                        ],
                      ),
                      SizedBox(height: 8),
                      Text(
                        'Add mentors and students to begin tracking internship progress.',
                        style: TextStyle(
                            fontSize: 12, color: PulseColors.onSurfaceVariant),
                      ),
                    ],
                  ),
                ),

              const SizedBox(height: 24),

              const SessionOversightSection(isHod: true),

              const SizedBox(height: 24),

              // Prominent Combinable Filter Controls for HOD
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                crossAxisAlignment: CrossAxisAlignment.center,
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'All Students Directory',
                          style: TextStyle(
                              fontSize: 18,
                              fontWeight: FontWeight.w700,
                              color: PulseColors.onSurface),
                        ),
                        Text(
                          'Showing ${filtered.length} of ${_collegeStudents.length} matching students',
                          style: const TextStyle(
                              fontSize: 12,
                              color: PulseColors.onSurfaceVariant),
                        ),
                      ],
                    ),
                  ),
                  if (_selectedYear != 'All Years' ||
                      _selectedDept != 'All Departments' ||
                      _selectedStatus != 'All Status' ||
                      _selectedMentor != 'All Mentors')
                    OutlinedButton.icon(
                      onPressed: () => setState(() {
                        _selectedYear = 'All Years';
                        _selectedDept = 'All Departments';
                        _selectedStatus = 'All Status';
                        _selectedMentor = 'All Mentors';
                      }),
                      icon: const Icon(Icons.refresh, size: 14),
                      label: const Text('Reset All',
                          style: TextStyle(fontSize: 11)),
                    ),
                ],
              ),

              const SizedBox(height: 12),

              // 4 Combined Dropdowns: 2x2 grid on phones, 4 columns on tablets/desktop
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

                    final mentorDropdown = DropdownButtonFormField<String>(
                      value: _selectedMentor,
                      isDense: true,
                      isExpanded: true,
                      decoration: const InputDecoration(
                        labelText: 'Mentor',
                        contentPadding:
                            EdgeInsets.symmetric(horizontal: 10, vertical: 10),
                      ),
                      items: [
                        'All Mentors',
                        ..._collegeStudents
                            .map((s) => s['mentor'] as String)
                            .toSet()
                      ].map((m) {
                        return DropdownMenuItem(
                          value: m,
                          child: Text(
                            m,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(fontSize: 12),
                          ),
                        );
                      }).toList(),
                      onChanged: (val) => setState(
                          () => _selectedMentor = val ?? 'All Mentors'),
                    );

                    if (constraints.maxWidth < 640) {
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
                          Row(
                            children: [
                              Expanded(child: statusDropdown),
                              const SizedBox(width: 10),
                              Expanded(child: mentorDropdown),
                            ],
                          ),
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
                        const SizedBox(width: 10),
                        Expanded(child: mentorDropdown),
                      ],
                    );
                  },
                ),
              ),

              const SizedBox(height: 16),

              // Professional HOD Student Management Table
              Container(
                decoration: BoxDecoration(
                  color: PulseColors.surfaceContainerLowest,
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: PulseColors.outlineVariant),
                ),
                child: SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  child: DataTable(
                    headingRowColor: WidgetStateProperty.all(
                        PulseColors.surfaceContainerLow),
                    columns: const [
                      DataColumn(
                          label: Text('Student ID',
                              style: TextStyle(
                                  fontWeight: FontWeight.bold, fontSize: 12))),
                      DataColumn(
                          label: Text('Student Name',
                              style: TextStyle(
                                  fontWeight: FontWeight.bold, fontSize: 12))),
                      DataColumn(
                          label: Text('Year',
                              style: TextStyle(
                                  fontWeight: FontWeight.bold, fontSize: 12))),
                      DataColumn(
                          label: Text('Department',
                              style: TextStyle(
                                  fontWeight: FontWeight.bold, fontSize: 12))),
                      DataColumn(
                          label: Text('Mentor',
                              style: TextStyle(
                                  fontWeight: FontWeight.bold, fontSize: 12))),
                      DataColumn(
                          label: Text('Internship Company',
                              style: TextStyle(
                                  fontWeight: FontWeight.bold, fontSize: 12))),
                      DataColumn(
                          label: Text('Progress',
                              style: TextStyle(
                                  fontWeight: FontWeight.bold, fontSize: 12))),
                      DataColumn(
                          label: Text('Status',
                              style: TextStyle(
                                  fontWeight: FontWeight.bold, fontSize: 12))),
                      DataColumn(
                          label: Text('Last Activity',
                              style: TextStyle(
                                  fontWeight: FontWeight.bold, fontSize: 12))),
                    ],
                    rows: filtered.map((st) {
                      final status = st['status'] as InternshipStatus;
                      return DataRow(
                        cells: [
                          DataCell(Text(st['studentId'],
                              style: const TextStyle(
                                  fontWeight: FontWeight.bold, fontSize: 12))),
                          DataCell(Text(st['name'],
                              style: const TextStyle(
                                  fontWeight: FontWeight.w600, fontSize: 12))),
                          DataCell(Text(st['year'],
                              style: const TextStyle(fontSize: 12))),
                          DataCell(Text(st['deptCode'],
                              style: const TextStyle(fontSize: 12))),
                          DataCell(Text(st['mentor'],
                              style: const TextStyle(fontSize: 12))),
                          DataCell(Text(st['company'],
                              style: const TextStyle(fontSize: 12))),
                          DataCell(
                            Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Text('${(st['progress'] as double).toInt()}% ',
                                    style: const TextStyle(
                                        fontWeight: FontWeight.bold,
                                        fontSize: 11)),
                                SizedBox(
                                  width: 50,
                                  child: LinearProgressIndicator(
                                    value: (st['progress'] as double) / 100,
                                    color: status == InternshipStatus.blocked
                                        ? PulseColors.error
                                        : PulseColors.primary,
                                    backgroundColor: PulseColors.surfaceVariant,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          DataCell(
                              PulseStatusBadge(status: status, fontSize: 11)),
                          DataCell(Text(st['lastActivity'],
                              style: const TextStyle(
                                  fontSize: 11,
                                  color: PulseColors.onSurfaceVariant))),
                        ],
                      );
                    }).toList(),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildYearTile(String title, String count, bool isSelected) {
    return InkWell(
      onTap: () => setState(() => _selectedYear = title),
      borderRadius: BorderRadius.circular(10),
      child: Container(
        constraints: const BoxConstraints(minWidth: 92),
        padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 12),
        decoration: BoxDecoration(
          color: isSelected
              ? PulseColors.primary
              : PulseColors.surfaceContainerLow,
          borderRadius: BorderRadius.circular(10),
          border: Border.all(
              color: isSelected
                  ? PulseColors.primary
                  : PulseColors.outlineVariant),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              title,
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w700,
                color: isSelected ? Colors.white : PulseColors.onSurface,
              ),
            ),
            const SizedBox(height: 2),
            Text(
              count,
              style: TextStyle(
                fontSize: 10,
                color: isSelected
                    ? Colors.white.withValues(alpha: 0.85)
                    : PulseColors.onSurfaceVariant,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
