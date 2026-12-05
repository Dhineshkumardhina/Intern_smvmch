import 'package:flutter/material.dart';
import '../../core/auth/neon_auth_service.dart';
import '../../core/theme/color_schemes.dart';

class NoticeBoardScreen extends StatefulWidget {
  final bool canManage;
  final String audienceRole; // 'hod' | 'mentor' | 'student'

  const NoticeBoardScreen({
    super.key,
    this.canManage = false,
    required this.audienceRole,
  });

  @override
  State<NoticeBoardScreen> createState() => _NoticeBoardScreenState();
}

class _NoticeBoardScreenState extends State<NoticeBoardScreen> {
  bool _loading = true;
  List<Map<String, dynamic>> _notices = [];

  @override
  void initState() {
    super.initState();
    _loadNotices();
  }

  Future<void> _loadNotices() async {
    if (mounted) setState(() => _loading = true);
    try {
      final client = NeonAuthService().client;
      if (client == null) return;

      final res = await client
          .from('notices')
          .select()
          .eq('is_active', true)
          .order('created_at', ascending: false)
          .limit(50);

      final all = (res as List<dynamic>)
          .map((e) => Map<String, dynamic>.from(e as Map))
          .toList();

      final filtered = all.where((n) {
        if (widget.canManage || widget.audienceRole == 'hod') return true;
        final aud = (n['target_audience'] ?? 'all').toString().toLowerCase();
        if (widget.audienceRole == 'student') {
          return aud == 'all' || aud == 'students';
        }
        if (widget.audienceRole == 'mentor') {
          return aud == 'all' || aud == 'mentors';
        }
        return true;
      }).toList();

      if (mounted) {
        setState(() => _notices = filtered);
      }
    } catch (e) {
      debugPrint('[NoticeBoardScreen] Load error: $e');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _deleteNotice(String id) async {
    try {
      final client = NeonAuthService().client;
      if (client == null) return;
      await client.from('notices').delete().eq('id', id);
      if (mounted) {
        setState(() {
          _notices.removeWhere((n) => n['id'].toString() == id);
        });
      }
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Failed to delete notice: $e')),
      );
    }
  }

  Future<void> _showPostNoticeDialog() async {
    final titleCtrl = TextEditingController();
    final msgCtrl = TextEditingController();
    String audience = 'all';
    String priority = 'normal';
    bool saving = false;

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: PulseColors.surfaceContainerLowest,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) {
        return StatefulBuilder(
          builder: (ctx, setModalState) {
            return Padding(
              padding: EdgeInsets.only(
                left: 20,
                right: 20,
                top: 20,
                bottom: MediaQuery.of(ctx).viewInsets.bottom + 20,
              ),
              child: SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'Post a Notice',
                      style: TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w700,
                        color: PulseColors.onSurface,
                      ),
                    ),
                    const SizedBox(height: 14),
                    TextField(
                      controller: titleCtrl,
                      decoration: const InputDecoration(
                        labelText: 'Notice Title *',
                        hintText: 'e.g., Clinical Rotation Schedule Update',
                        border: OutlineInputBorder(),
                        isDense: true,
                      ),
                    ),
                    const SizedBox(height: 12),
                    Row(
                      children: [
                        Expanded(
                          child: DropdownButtonFormField<String>(
                            initialValue: audience,
                            isExpanded: true,
                            decoration: const InputDecoration(
                              labelText: 'Send To',
                              border: OutlineInputBorder(),
                              isDense: true,
                            ),
                            items: const [
                              DropdownMenuItem(
                                value: 'all',
                                child: Text('Students & Mentors'),
                              ),
                              DropdownMenuItem(
                                value: 'students',
                                child: Text('Students Only'),
                              ),
                              DropdownMenuItem(
                                value: 'mentors',
                                child: Text('Mentors Only'),
                              ),
                            ],
                            onChanged: (val) =>
                                setModalState(() => audience = val ?? 'all'),
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: DropdownButtonFormField<String>(
                            initialValue: priority,
                            isExpanded: true,
                            decoration: const InputDecoration(
                              labelText: 'Priority',
                              border: OutlineInputBorder(),
                              isDense: true,
                            ),
                            items: const [
                              DropdownMenuItem(
                                value: 'normal',
                                child: Text('Normal'),
                              ),
                              DropdownMenuItem(
                                value: 'important',
                                child: Text('Important'),
                              ),
                              DropdownMenuItem(
                                value: 'urgent',
                                child: Text('Urgent'),
                              ),
                            ],
                            onChanged: (val) =>
                                setModalState(() => priority = val ?? 'normal'),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: msgCtrl,
                      maxLines: 4,
                      decoration: const InputDecoration(
                        labelText: 'Message / Announcement *',
                        hintText: 'Write the notice details...',
                        border: OutlineInputBorder(),
                      ),
                    ),
                    const SizedBox(height: 16),
                    SizedBox(
                      width: double.infinity,
                      child: FilledButton.icon(
                        onPressed: saving
                            ? null
                            : () async {
                                final title = titleCtrl.text.trim();
                                final msg = msgCtrl.text.trim();
                                if (title.isEmpty || msg.isEmpty) {
                                  ScaffoldMessenger.of(ctx).showSnackBar(
                                    const SnackBar(
                                      content: Text(
                                        'Please enter both a title and message.',
                                      ),
                                    ),
                                  );
                                  return;
                                }
                                setModalState(() => saving = true);
                                try {
                                  final auth = NeonAuthService();
                                  final client = auth.client;
                                  final profile = auth.cachedProfile;
                                  if (client != null) {
                                    await client.from('notices').insert({
                                      'institution_id':
                                          'a0000000-0000-0000-0000-000000000001',
                                      'department_code':
                                          (profile?.departmentCode ?? 'ALLIED')
                                              .toUpperCase(),
                                      'title': title,
                                      'message': msg,
                                      'target_audience': audience,
                                      'priority': priority,
                                      if (profile?.id != null)
                                        'created_by': profile!.id,
                                      'created_by_name': profile?.displayName ??
                                          'Head of Department',
                                      'is_active': true,
                                    });
                                  }
                                  if (ctx.mounted) Navigator.pop(ctx);
                                  await _loadNotices();
                                } catch (e) {
                                  setModalState(() => saving = false);
                                  if (ctx.mounted) {
                                    ScaffoldMessenger.of(ctx).showSnackBar(
                                      SnackBar(
                                        content:
                                            Text('Failed to post notice: $e'),
                                      ),
                                    );
                                  }
                                }
                              },
                        icon: const Icon(Icons.send_rounded, size: 16),
                        label:
                            Text(saving ? 'Publishing...' : 'Publish Notice'),
                      ),
                    ),
                  ],
                ),
              ),
            );
          },
        );
      },
    );

    titleCtrl.dispose();
    msgCtrl.dispose();
  }

  String _formatDate(dynamic raw) {
    final dt = DateTime.tryParse(raw?.toString() ?? '')?.toLocal();
    if (dt == null) return '';
    final hr = dt.hour % 12 == 0 ? 12 : dt.hour % 12;
    final min = dt.minute.toString().padLeft(2, '0');
    final ampm = dt.hour >= 12 ? 'PM' : 'AM';
    return '${dt.day}/${dt.month}/${dt.year} • $hr:$min $ampm';
  }

  String _audienceLabel(String raw) {
    switch (raw.toLowerCase()) {
      case 'students':
        return 'Students Only';
      case 'mentors':
        return 'Mentors Only';
      default:
        return 'Students & Mentors';
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: PulseColors.background,
      appBar: AppBar(
        title: const Text(
          'Notice Board',
          style: TextStyle(fontWeight: FontWeight.w700, fontSize: 18),
        ),
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh_rounded),
            tooltip: 'Refresh Notices',
            onPressed: _loading ? null : _loadNotices,
          ),
        ],
      ),
      floatingActionButton: widget.canManage
          ? FloatingActionButton.extended(
              onPressed: _showPostNoticeDialog,
              icon: const Icon(Icons.campaign_rounded),
              label: const Text('Post Notice'),
            )
          : null,
      body: _loading && _notices.isEmpty
          ? const Center(child: CircularProgressIndicator())
          : _notices.isEmpty
              ? Center(
                  child: Padding(
                    padding: const EdgeInsets.all(32),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const Icon(
                          Icons.campaign_outlined,
                          size: 48,
                          color: PulseColors.outline,
                        ),
                        const SizedBox(height: 12),
                        const Text(
                          'No notices posted yet',
                          style: TextStyle(
                            fontSize: 15,
                            fontWeight: FontWeight.w600,
                            color: PulseColors.onSurface,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          widget.canManage
                              ? 'Tap "Post Notice" to share updates with students and mentors.'
                              : 'Official announcements from your HOD will appear here.',
                          textAlign: TextAlign.center,
                          style: const TextStyle(
                            fontSize: 12,
                            color: PulseColors.onSurfaceVariant,
                          ),
                        ),
                      ],
                    ),
                  ),
                )
              : RefreshIndicator(
                  onRefresh: _loadNotices,
                  child: ListView.separated(
                    padding: const EdgeInsets.all(16),
                    itemCount: _notices.length,
                    separatorBuilder: (_, __) => const SizedBox(height: 12),
                    itemBuilder: (context, index) {
                      final n = _notices[index];
                      final priority =
                          (n['priority'] ?? 'normal').toString().toLowerCase();
                      final audience =
                          (n['target_audience'] ?? 'all').toString();
                      final isUrgent = priority == 'urgent';
                      final isImportant = priority == 'important';

                      return Container(
                        padding: const EdgeInsets.all(14),
                        decoration: BoxDecoration(
                          color: PulseColors.surfaceContainerLowest,
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(
                            color: isUrgent
                                ? PulseColors.error.withValues(alpha: 0.45)
                                : isImportant
                                    ? PulseColors.warning
                                        .withValues(alpha: 0.45)
                                    : PulseColors.outlineVariant,
                          ),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Expanded(
                                  child: Wrap(
                                    spacing: 6,
                                    runSpacing: 4,
                                    crossAxisAlignment:
                                        WrapCrossAlignment.center,
                                    children: [
                                      Text(
                                        (n['title'] ?? '').toString(),
                                        style: const TextStyle(
                                          fontSize: 14,
                                          fontWeight: FontWeight.w700,
                                          color: PulseColors.onSurface,
                                        ),
                                      ),
                                      if (isUrgent || isImportant)
                                        Container(
                                          padding: const EdgeInsets.symmetric(
                                            horizontal: 8,
                                            vertical: 2,
                                          ),
                                          decoration: BoxDecoration(
                                            color: (isUrgent
                                                    ? PulseColors.error
                                                    : PulseColors.warning)
                                                .withValues(alpha: 0.12),
                                            borderRadius:
                                                BorderRadius.circular(8),
                                          ),
                                          child: Text(
                                            isUrgent ? 'Urgent' : 'Important',
                                            style: TextStyle(
                                              fontSize: 10,
                                              fontWeight: FontWeight.w700,
                                              color: isUrgent
                                                  ? PulseColors.error
                                                  : PulseColors.warning,
                                            ),
                                          ),
                                        ),
                                      if (widget.canManage)
                                        Container(
                                          padding: const EdgeInsets.symmetric(
                                            horizontal: 8,
                                            vertical: 2,
                                          ),
                                          decoration: BoxDecoration(
                                            color:
                                                PulseColors.surfaceContainerLow,
                                            borderRadius:
                                                BorderRadius.circular(8),
                                          ),
                                          child: Text(
                                            _audienceLabel(audience),
                                            style: const TextStyle(
                                              fontSize: 10,
                                              fontWeight: FontWeight.w600,
                                              color:
                                                  PulseColors.onSurfaceVariant,
                                            ),
                                          ),
                                        ),
                                    ],
                                  ),
                                ),
                                if (widget.canManage)
                                  IconButton(
                                    icon: const Icon(
                                      Icons.delete_outline_rounded,
                                      size: 18,
                                      color: PulseColors.error,
                                    ),
                                    tooltip: 'Delete Notice',
                                    visualDensity: VisualDensity.compact,
                                    onPressed: () =>
                                        _deleteNotice(n['id'].toString()),
                                  ),
                              ],
                            ),
                            const SizedBox(height: 6),
                            Text(
                              (n['message'] ?? '').toString(),
                              style: const TextStyle(
                                fontSize: 13,
                                height: 1.4,
                                color: PulseColors.onSurface,
                              ),
                            ),
                            const SizedBox(height: 10),
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                Text(
                                  'By ${(n['created_by_name'] ?? 'Head of Department').toString()}',
                                  style: const TextStyle(
                                    fontSize: 11,
                                    color: PulseColors.onSurfaceVariant,
                                  ),
                                ),
                                Text(
                                  _formatDate(n['created_at']),
                                  style: const TextStyle(
                                    fontSize: 11,
                                    color: PulseColors.onSurfaceVariant,
                                  ),
                                ),
                              ],
                            ),
                          ],
                        ),
                      );
                    },
                  ),
                ),
    );
  }
}
