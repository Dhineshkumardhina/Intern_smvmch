import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../core/theme/app_theme.dart';
import '../shared/widgets/logo_splash_overlay.dart';
import '../shared/widgets/offline_gate.dart';
import 'router.dart';

class InternPulseApp extends ConsumerStatefulWidget {
  const InternPulseApp({super.key});

  @override
  ConsumerState<InternPulseApp> createState() => _InternPulseAppState();
}

class _InternPulseAppState extends ConsumerState<InternPulseApp> {
  bool _showSplash = true;

  @override
  Widget build(BuildContext context) {
    return MaterialApp.router(
      title: 'InternPulse - SMVMCH',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.lightTheme,
      darkTheme: AppTheme.darkTheme,
      themeMode: ThemeMode.system,
      routerConfig: appRouter,
      builder: (context, child) {
        return OfflineGate(
          child: Stack(
            children: [
              if (child != null) child,
              if (_showSplash)
                Positioned.fill(
                  child: LogoSplashOverlay(
                    onCompleted: () {
                      if (mounted) {
                        setState(() => _showSplash = false);
                      }
                    },
                  ),
                ),
            ],
          ),
        );
      },
    );
  }
}
