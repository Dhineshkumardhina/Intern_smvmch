import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import '../../../../app/router.dart';
import '../../../../core/auth/supabase_auth_service.dart';
import '../../../../core/theme/color_schemes.dart';
import '../../../../shared/widgets/pulse_stat_card.dart';
import '../../../../shared/widgets/update_banner.dart';

class AdminDashboardScreen extends StatelessWidget {
  const AdminDashboardScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: PulseColors.background,
      appBar: AppBar(
        title: const Text('Admin Console • SMVEC'),
        actions: [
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
                await SupabaseAuthService().signOut();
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
              'Institution Monitoring (SMVEC)',
              style: TextStyle(fontSize: 22, fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 16),
            LayoutBuilder(
              builder: (context, constraints) {
                final isWide = constraints.maxWidth > 600;
                final isCompact = constraints.maxWidth < 360;
                return GridView.count(
                  crossAxisCount: isWide ? 4 : 2,
                  childAspectRatio: isWide ? 1.25 : (isCompact ? 1.15 : 1.35),
                  crossAxisSpacing: 12,
                  mainAxisSpacing: 12,
                  shrinkWrap: true,
                  physics: const NeverScrollableScrollPhysics(),
                  children: [
                    PulseStatCard(
                      title: 'Total Enrolled Interns',
                      value: '420',
                      icon: Icons.school_outlined,
                      onTap: () => context.push(AppRoutes.adminStudents),
                    ),
                    PulseStatCard(
                      title: 'Faculty Mentors',
                      value: '36',
                      icon: Icons.supervisor_account_outlined,
                      onTap: () =>
                          context.push(AppRoutes.adminMentorAssignment),
                    ),
                    const PulseStatCard(
                      title: 'Departments Active',
                      value: '9 Depts',
                      icon: Icons.account_tree_outlined,
                      iconColor: PulseColors.secondary,
                    ),
                    const PulseStatCard(
                      title: 'Overall Placement Rate',
                      value: '94.2%',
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
