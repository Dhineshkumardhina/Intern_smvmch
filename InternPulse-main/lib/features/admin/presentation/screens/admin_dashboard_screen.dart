import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import '../../../../app/router.dart';
import '../../../../core/auth/neon_auth_service.dart';
import '../../../../core/theme/color_schemes.dart';
import '../../../../shared/widgets/pulse_stat_card.dart';
import '../../../../shared/widgets/update_banner.dart';
import '../../../../shared/widgets/profile_avatar_action.dart';

class AdminDashboardScreen extends StatefulWidget {
  const AdminDashboardScreen({super.key});

  @override
  State<AdminDashboardScreen> createState() => _AdminDashboardScreenState();
}

class _AdminDashboardScreenState extends State<AdminDashboardScreen> {
  int _studentCount = 0;
  int _mentorCount = 0;
  int _departmentCount = 0;
  int _attendanceRate = 0;
  bool _loaded = false;

  @override
  void initState() {
    super.initState();
    _loadMetrics();
  }

  Future<void> _loadMetrics() async {
    try {
      final client = NeonAuthService().client;
      if (client == null) return;

      final results = await Future.wait([
        client.from('students').select('id, status'),
        client.from('mentors').select('id'),
        client.from('departments').select('id, status').eq('status', 'active'),
        client.from('attendance_sessions').select('status'),
      ]);

      final students = results[0] as List<dynamic>;
      final mentors = results[1] as List<dynamic>;
      final depts = results[2] as List<dynamic>;
      final sessions = results[3] as List<dynamic>;

      int rate = 0;
      if (sessions.isNotEmpty) {
        final present = sessions
            .where((s) =>
                (s['status'] ?? '').toString().toLowerCase() == 'present')
            .length;
        rate = ((present * 100) / sessions.length).round();
      }

      if (mounted) {
        setState(() {
          _studentCount = students.length;
          _mentorCount = mentors.length;
          _departmentCount = depts.length;
          _attendanceRate = rate;
          _loaded = true;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loaded = true);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: PulseColors.background,
      appBar: AppBar(
        title: const Text('Admin Console • SMVMCH'),
        actions: [
          const ProfileAvatarAction(),
          IconButton(
            icon: const Icon(Icons.refresh_rounded),
            tooltip: 'Refresh',
            onPressed: _loadMetrics,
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
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const AppUpdateBanner(),
            const Text(
              'Institution Monitoring (SMVMCH)',
              style: TextStyle(fontSize: 22, fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 16),
            LayoutBuilder(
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
                      title: 'Total Enrolled Interns',
                      value: '$_studentCount',
                      icon: Icons.school_outlined,
                      onTap: () => context.push(AppRoutes.adminStudents),
                    ),
                    PulseStatCard(
                      title: 'Faculty Mentors',
                      value: '$_mentorCount',
                      icon: Icons.supervisor_account_outlined,
                      onTap: () =>
                          context.push(AppRoutes.adminMentorAssignment),
                    ),
                    PulseStatCard(
                      title: 'Department',
                      value: _departmentCount > 1
                          ? '$_departmentCount Depts'
                          : 'Allied Sciences',
                      icon: Icons.account_tree_outlined,
                      iconColor: PulseColors.secondary,
                    ),
                    PulseStatCard(
                      title: 'Attendance Compliance',
                      value: _loaded && _studentCount > 0
                          ? '$_attendanceRate%'
                          : '--',
                      icon: Icons.trending_up_rounded,
                      iconColor: PulseColors.success,
                    ),
                  ],
                );
              },
            ),
            const SizedBox(height: 24),
            LayoutBuilder(
              builder: (context, constraints) {
                if (constraints.maxWidth < 480) {
                  return Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      ElevatedButton.icon(
                        onPressed: () => context.push(AppRoutes.adminStudents),
                        icon: const Icon(Icons.manage_accounts_outlined),
                        label: const Text('Student Directory & Status'),
                      ),
                      const SizedBox(height: 10),
                      OutlinedButton.icon(
                        onPressed: () =>
                            context.push(AppRoutes.adminMentorAssignment),
                        icon: const Icon(Icons.group_add_outlined),
                        label: const Text('Mentor Assignment Matrix'),
                      ),
                    ],
                  );
                }
                return Row(
                  children: [
                    Expanded(
                      child: ElevatedButton.icon(
                        onPressed: () => context.push(AppRoutes.adminStudents),
                        icon: const Icon(Icons.manage_accounts_outlined),
                        label: const Text('Student Directory & Status'),
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: OutlinedButton.icon(
                        onPressed: () =>
                            context.push(AppRoutes.adminMentorAssignment),
                        icon: const Icon(Icons.group_add_outlined),
                        label: const Text('Mentor Assignment Matrix'),
                      ),
                    ),
                  ],
                );
              },
            ),
          ],
        ),
      ),
    );
  }
}

class AdminStudentManagementScreen extends StatelessWidget {
  const AdminStudentManagementScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: PulseColors.background,
      appBar: AppBar(title: const Text('Student Management')),
      body:
          const Center(child: Text('Department Filter & Student Status Table')),
    );
  }
}

class AdminMentorAssignmentScreen extends StatelessWidget {
  const AdminMentorAssignmentScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: PulseColors.background,
      appBar: AppBar(title: const Text('Mentor Assignment')),
      body: const Center(child: Text('Assign Students to Faculty Mentors')),
    );
  }
}
