import 'package:flutter/material.dart';
import '../../core/theme/color_schemes.dart';
import '../../repositories/neon_verification_repository.dart';

class SessionOversightSection extends StatefulWidget {
  final bool isHod;

  const SessionOversightSection({super.key, required this.isHod});

  @override
  State<SessionOversightSection> createState() =>
      _SessionOversightSectionState();
}

class _SessionOversightSectionState extends State<SessionOversightSection> {
  final _repo = NeonVerificationRepository();
  bool _loading = true;
  List<Map<String, dynamic>> _sessions = [];
  List<Map<String, dynamic>> _alerts = [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final data = await _repo.getSupervisorSessionOversight();
      if (!mounted) return;
      final rawSessions = (data['sessions'] as List<dynamic>? ?? []);
      final rawAlerts = (data['alerts'] as List<dynamic>? ?? []);
      setState(() {
        _sessions = rawSessions
            .map((e) => Map<String, dynamic>.from(e as Map))
            .toList();
        _alerts =
            rawAlerts.map((e) => Map<String, dynamic>.from(e as Map)).toList();
      });
    } catch (_) {
      // Keep quiet on offline / test environments
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  String _fmtTime(dynamic raw) {
    final s = raw?.toString();
    if (s == null || s.isEmpty) return '--';
    final dt = DateTime.tryParse(s)?.toLocal();
    if (dt == null) return '--';
    return '${dt.hour.toString().padLeft(2, '0')}:${dt.minute.toString().padLeft(2, '0')}';
  }

  String _checkLabel(Map<String, dynamic> c) {
    final res = c['result_state']?.toString();
    final st = c['status']?.toString() ?? 'SCHEDULED';
    if (st == 'CANCELLED') return 'CANCELLED';
    if (st == 'MISSED' || res == 'MISSED') return 'MISSED';
    if (res == 'PASS' || res == 'WITHIN_GEOFENCE') return 'PASS';
    if (res == 'OUTSIDE' || res == 'OUTSIDE_GEOFENCE') return 'OUTSIDE';
    if (res == 'GPS_UNAVAILABLE' || res == 'LOCATION_UNAVAILABLE') {
      return 'GPS_UNAVAIL';
    }
    if (res == 'PERMISSION_DENIED') return 'PERM_DENIED';
    if (res == 'NETWORK_UNAVAILABLE') return 'NET_UNAVAIL';
    if (st == 'OPEN') return 'OPEN';
    return 'SCHED';
  }

  Color _checkColor(String lbl) {
    if (lbl == 'PASS') return PulseColors.success;
    if (lbl == 'OUTSIDE') return PulseColors.error;
    if (lbl == 'OPEN') return PulseColors.primary;
    if (lbl == 'GPS_UNAVAIL' ||
        lbl == 'PERM_DENIED' ||
        lbl == 'NET_UNAVAIL' ||
        lbl == 'MISSED') {
      return PulseColors.warning;
    }
    return PulseColors.onSurfaceVariant;
  }

  @override
  Widget build(BuildContext context) {
    final activeCount =
        _sessions.where((s) => s['session_status'] == 'ACTIVE').length;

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
              const Icon(Icons.radar_rounded,
                  color: PulseColors.primary, size: 20),
              const SizedBox(width: 8),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      widget.isHod
                          ? 'Institution Sessions & 3-Check Monitor'
                          : 'Assigned Students — Sessions & 3 Checks',
                      style: const TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w700,
                        color: PulseColors.onSurface,
                      ),
                    ),
                    Text(
                      'Active: $activeCount • Total Records: ${_sessions.length} • Alerts: ${_alerts.length}',
                      style: const TextStyle(
                        fontSize: 11,
                        color: PulseColors.onSurfaceVariant,
                      ),
                    ),
                  ],
                ),
              ),
              IconButton(
                onPressed: _loading ? null : _load,
                icon: _loading
                    ? const SizedBox(
                        width: 16,
                        height: 16,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Icon(Icons.refresh_rounded, size: 18),
                tooltip: 'Refresh Sessions',
              ),
            ],
          ),
          if (_alerts.isNotEmpty) ...[
            const SizedBox(height: 10),
            Container(
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: PulseColors.warningContainer.withValues(alpha: 0.45),
                borderRadius: BorderRadius.circular(10),
                border: Border.all(
                    color: PulseColors.warning.withValues(alpha: 0.45)),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Geofence & Verification Alerts (${_alerts.length})',
                    style: const TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                      color: PulseColors.onSurface,
                    ),
                  ),
                  const SizedBox(height: 6),
                  ..._alerts.take(4).map((a) {
                    return Padding(
                      padding: const EdgeInsets.only(bottom: 4),
                      child: Text(
                        '• ${a['student_name'] ?? 'Student'} (${a['register_number'] ?? ''}): ${a['verification_result'] ?? ''} — ${a['remarks'] ?? ''}',
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          fontSize: 11,
                          color: PulseColors.onSurface,
                        ),
                      ),
                    );
                  }),
                ],
              ),
            ),
          ],
          const SizedBox(height: 12),
          if (_sessions.isEmpty)
            Text(
              _loading
                  ? 'Loading session telemetry...'
                  : 'No active or recent student internship sessions recorded yet.',
              style: const TextStyle(
                fontSize: 12,
                color: PulseColors.onSurfaceVariant,
              ),
            )
          else
            Column(
              children: _sessions.take(12).map((s) {
                final isActive = s['session_status'] == 'ACTIVE';
                final isConnected = s['is_connected'] == true;
                final checks = (s['checks'] as List<dynamic>? ?? [])
                    .map((e) => Map<String, dynamic>.from(e as Map))
                    .toList();

                return Container(
                  margin: const EdgeInsets.only(bottom: 10),
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: PulseColors.background,
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: PulseColors.outlineVariant),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              '${s['student_name'] ?? 'Student'} (${s['register_number'] ?? ''})',
                              style: const TextStyle(
                                fontSize: 13,
                                fontWeight: FontWeight.w700,
                                color: PulseColors.onSurface,
                              ),
                            ),
                          ),
                          Container(
                            padding: const EdgeInsets.symmetric(
                                horizontal: 8, vertical: 2),
                            decoration: BoxDecoration(
                              color: (isActive && isConnected
                                      ? PulseColors.success
                                      : PulseColors.onSurfaceVariant)
                                  .withValues(alpha: 0.12),
                              borderRadius: BorderRadius.circular(8),
                            ),
                            child: Text(
                              isActive
                                  ? (isConnected ? 'CONNECTED' : 'OFFLINE')
                                  : 'COMPLETED',
                              style: TextStyle(
                                fontSize: 10,
                                fontWeight: FontWeight.w700,
                                color: isActive && isConnected
                                    ? PulseColors.success
                                    : PulseColors.onSurfaceVariant,
                              ),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 4),
                      Text(
                        '${s['session_date'] ?? ''} • Start ${_fmtTime(s['started_at'])} • End ${_fmtTime(s['ended_at'])}',
                        style: const TextStyle(
                          fontSize: 11,
                          color: PulseColors.onSurfaceVariant,
                        ),
                      ),
                      const SizedBox(height: 8),
                      Row(
                        children: checks.map((c) {
                          final lbl = _checkLabel(c);
                          final col = _checkColor(lbl);
                          return Expanded(
                            child: Container(
                              margin: const EdgeInsets.only(right: 6),
                              padding: const EdgeInsets.symmetric(
                                  horizontal: 6, vertical: 6),
                              decoration: BoxDecoration(
                                color: col.withValues(alpha: 0.08),
                                borderRadius: BorderRadius.circular(8),
                                border: Border.all(
                                    color: col.withValues(alpha: 0.3)),
                              ),
                              child: Column(
                                children: [
                                  Text(
                                    'C${c['check_index'] ?? ''}',
                                    style: const TextStyle(
                                      fontSize: 10,
                                      fontWeight: FontWeight.w700,
                                    ),
                                  ),
                                  Text(
                                    lbl,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: TextStyle(
                                      fontSize: 10,
                                      fontWeight: FontWeight.w700,
                                      color: col,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          );
                        }).toList(),
                      ),
                    ],
                  ),
                );
              }).toList(),
            ),
        ],
      ),
    );
  }
}
