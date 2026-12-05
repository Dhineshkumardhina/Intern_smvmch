import 'package:flutter/material.dart';
import '../../core/theme/color_schemes.dart';

class OfflineScreen extends StatefulWidget {
  final Future<bool> Function() onRetry;

  const OfflineScreen({
    super.key,
    required this.onRetry,
  });

  @override
  State<OfflineScreen> createState() => _OfflineScreenState();
}

class _OfflineScreenState extends State<OfflineScreen> {
  bool _checking = false;
  bool _stillOffline = false;

  Future<void> _handleRetry() async {
    setState(() {
      _checking = true;
      _stillOffline = false;
    });
    try {
      final online = await widget.onRetry();
      if (mounted && !online) {
        setState(() => _stillOffline = true);
      }
    } finally {
      if (mounted) setState(() => _checking = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Material(
      color: PulseColors.background,
      child: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: Container(
                padding: const EdgeInsets.all(28),
                decoration: BoxDecoration(
                  color: PulseColors.surfaceContainerLowest,
                  borderRadius: BorderRadius.circular(20),
                  border: Border.all(color: PulseColors.outlineVariant),
                ),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Container(
                      width: 68,
                      height: 68,
                      decoration: BoxDecoration(
                        color: PulseColors.surfaceContainerLow,
                        borderRadius: BorderRadius.circular(18),
                        border: Border.all(color: PulseColors.outlineVariant),
                      ),
                      child: const Icon(
                        Icons.wifi_off_rounded,
                        size: 34,
                        color: PulseColors.primary,
                      ),
                    ),
                    const SizedBox(height: 20),
                    const Text(
                      "You're Offline",
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontSize: 20,
                        fontWeight: FontWeight.w700,
                        color: PulseColors.onSurface,
                      ),
                    ),
                    const SizedBox(height: 8),
                    const Text(
                      'No internet connection detected. Please check your Wi-Fi or mobile data to reconnect to InternPulse — SMVMCH.',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontSize: 13,
                        height: 1.45,
                        color: PulseColors.onSurfaceVariant,
                      ),
                    ),
                    if (_stillOffline) ...[
                      const SizedBox(height: 14),
                      Container(
                        width: double.infinity,
                        padding: const EdgeInsets.symmetric(
                          horizontal: 12,
                          vertical: 8,
                        ),
                        decoration: BoxDecoration(
                          color: PulseColors.warningContainer
                              .withValues(alpha: 0.5),
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(
                            color: PulseColors.warning.withValues(alpha: 0.5),
                          ),
                        ),
                        child: const Text(
                          'Still offline. Please enable internet access and try again.',
                          textAlign: TextAlign.center,
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w500,
                            color: PulseColors.onSurface,
                          ),
                        ),
                      ),
                    ],
                    const SizedBox(height: 20),
                    SizedBox(
                      width: double.infinity,
                      child: FilledButton.icon(
                        onPressed: _checking ? null : _handleRetry,
                        icon: _checking
                            ? const SizedBox(
                                width: 16,
                                height: 16,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2,
                                  color: Colors.white,
                                ),
                              )
                            : const Icon(Icons.refresh_rounded, size: 18),
                        label: Text(
                          _checking ? 'Checking Connection...' : 'Try Again',
                        ),
                        style: FilledButton.styleFrom(
                          padding: const EdgeInsets.symmetric(vertical: 13),
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(12),
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(height: 16),
                    const Divider(height: 1),
                    const SizedBox(height: 12),
                    const Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Icon(
                          Icons.verified_user_outlined,
                          size: 14,
                          color: PulseColors.onSurfaceVariant,
                        ),
                        SizedBox(width: 6),
                        Flexible(
                          child: Text(
                            'Your session is safe and will resume once back online.',
                            textAlign: TextAlign.center,
                            style: TextStyle(
                              fontSize: 11,
                              color: PulseColors.onSurfaceVariant,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
