import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import '../auth/neon_auth_service.dart';

/// Top-level background message handler required by Firebase Messaging
@pragma('vm:entry-point')
Future<void> firebaseMessagingBackgroundHandler(RemoteMessage message) async {
  try {
    await Firebase.initializeApp();
  } catch (_) {
    // If Firebase core already initialized or unconfigured
  }
  debugPrint(
      '[PushNotificationService] Handling background message: ${message.messageId}');
}

/// Production Mobile Push Notification Service
class PushNotificationService {
  static final PushNotificationService _instance =
      PushNotificationService._internal();
  factory PushNotificationService() => _instance;
  PushNotificationService._internal();

  FirebaseMessaging? _messaging;
  String? _fcmToken;
  bool _isInitialized = false;

  final _tokenController = StreamController<String?>.broadcast();
  final _messageController = StreamController<RemoteMessage>.broadcast();
  final _openedMessageController = StreamController<RemoteMessage>.broadcast();

  String? get currentToken => _fcmToken;
  Stream<String?> get tokenStream => _tokenController.stream;
  Stream<RemoteMessage> get messageStream => _messageController.stream;
  Stream<RemoteMessage> get openedMessageStream =>
      _openedMessageController.stream;

  /// Initialize Firebase Messaging and register handlers
  Future<void> initialize() async {
    if (_isInitialized) return;

    try {
      // 1. Initialize Firebase Core if not already initialized
      try {
        await Firebase.initializeApp();
      } catch (e) {
        debugPrint('[PushNotificationService] Firebase.initializeApp note: $e');
      }

      if (Firebase.apps.isEmpty) {
        debugPrint(
            '[PushNotificationService] Firebase not configured (no google-services.json); skipping FCM setup.');
        return;
      }

      _messaging = FirebaseMessaging.instance;

      // 2. Request Notification Permissions (iOS & Android 13+)
      final settings = await _messaging?.requestPermission(
        alert: true,
        announcement: false,
        badge: true,
        carPlay: false,
        criticalAlert: false,
        provisional: false,
        sound: true,
      );

      debugPrint(
          '[PushNotificationService] Permission authorization status: ${settings?.authorizationStatus}');

      // 2b. Enable foreground notification presentation on iOS
      await _messaging?.setForegroundNotificationPresentationOptions(
        alert: true,
        badge: true,
        sound: true,
      );

      // 2c. Query APNs token on Apple platforms (non-fatal if simulator/unprovisioned)
      if (!kIsWeb && defaultTargetPlatform == TargetPlatform.iOS) {
        try {
          final apnsToken = await _messaging?.getAPNSToken();
          if (kDebugMode) {
            debugPrint(
                '[PushNotificationService] APNs token status: ${apnsToken != null ? "present" : "unavailable"}');
          }
        } catch (e) {
          debugPrint('[PushNotificationService] APNs token check note: $e');
        }
      }

      // 3. Retrieve Device Registration Token (check APNs token on iOS first)
      try {
        if (defaultTargetPlatform == TargetPlatform.iOS) {
          final apnsToken = await _messaging?.getAPNSToken();
          if (kDebugMode) {
            debugPrint(
                '[PushNotificationService] iOS APNs token: ${apnsToken != null ? "present" : "unavailable"}');
          }
        }
        _fcmToken = await _messaging?.getToken();
        _tokenController.add(_fcmToken);
        if (kDebugMode) {
          debugPrint(
              '[PushNotificationService] FCM Registration Token obtained: ${_fcmToken != null ? "present" : "null"}');
        }
      } catch (e) {
        if (kDebugMode) {
          debugPrint(
              '[PushNotificationService] Error retrieving FCM token: $e');
        }
      }

      // 4. Listen for Token Refreshes
      _messaging?.onTokenRefresh.listen((newToken) {
        _fcmToken = newToken;
        _tokenController.add(newToken);
        if (kDebugMode) {
          debugPrint('[PushNotificationService] FCM Token refreshed');
        }
      });

      // 5. Setup Foreground & Notification-Tap Streams
      FirebaseMessaging.onMessage.listen((RemoteMessage message) {
        debugPrint(
            '[PushNotificationService] Foreground notification received: ${message.notification?.title}');
        _messageController.add(message);
      });

      FirebaseMessaging.onMessageOpenedApp.listen((RemoteMessage message) {
        debugPrint(
            '[PushNotificationService] Notification opened app: ${message.messageId}');
        _openedMessageController.add(message);
      });

      final initialMsg = await _messaging?.getInitialMessage();
      if (initialMsg != null) {
        _openedMessageController.add(initialMsg);
      }

      // 6. Register Background Handler
      FirebaseMessaging.onBackgroundMessage(firebaseMessagingBackgroundHandler);

      _isInitialized = true;
    } catch (e) {
      debugPrint('[PushNotificationService] Initialization fallback: $e');
    }
  }

  /// Registers the current APNs/FCM device token in Neon (`public.fcm_device_tokens`)
  /// so backend alerts and HOD notices can target this iOS or Android device.
  Future<void> registerDeviceTokenWithBackend(String userId) async {
    final token = _fcmToken;
    if (token == null || token.isEmpty || userId.trim().isEmpty) return;
    try {
      final client = NeonAuthService().client;
      if (client == null) return;
      final platform = (!kIsWeb && defaultTargetPlatform == TargetPlatform.iOS)
          ? 'ios'
          : 'android';
      await client.from('fcm_device_tokens').upsert({
        'user_id': userId,
        'token': token,
        'platform': platform,
        'updated_at': DateTime.now().toUtc().toIso8601String(),
      }, onConflict: 'token');
    } catch (e) {
      debugPrint(
          '[PushNotificationService] Backend token registration note: $e');
    }
  }

  /// In-memory token simulation for headless test environments
  @visibleForTesting
  void simulateToken(String token) {
    _fcmToken = token;
    _tokenController.add(token);
  }
}
