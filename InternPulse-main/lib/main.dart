import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'app/app.dart';
import 'core/auth/neon_auth_service.dart';
import 'core/network/push_notification_service.dart';
import 'core/scheduler/mobile_workmanager_service.dart';

void main() async {
  WidgetsFlutterBinding.ensureInitialized();

  // Initialize Neon Backend SDK with session persistence
  await NeonAuthService().initialize();

  // Initialize Push Notifications and Background Workmanager
  try {
    await PushNotificationService().initialize();
    await MobileWorkmanagerService().initialize();
  } catch (e) {
    debugPrint('[Main] Mobile background services initialization notice: $e');
  }

  runApp(
    const ProviderScope(
      child: InternPulseApp(),
    ),
  );
}
