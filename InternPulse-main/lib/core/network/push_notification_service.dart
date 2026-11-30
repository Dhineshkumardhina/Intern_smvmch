import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';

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

  String? get currentToken => _fcmToken;
  Stream<String?> get tokenStream => _tokenController.stream;
  Stream<RemoteMessage> get messageStream => _messageController.stream;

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

      // 5. Setup Foreground Message Stream
      FirebaseMessaging.onMessage.listen((RemoteMessage message) {
        debugPrint(
            '[PushNotificationService] Foreground notification received: ${message.notification?.title}');
        _messageController.add(message);
      });

      // 6. Register Background Handler
      FirebaseMessaging.onBackgroundMessage(firebaseMessagingBackgroundHandler);

      _isInitialized = true;
    } catch (e) {
      debugPrint('[PushNotificationService] Initialization fallback: $e');
    }
  }

  /// In-memory token simulation for headless test environments
  @visibleForTesting
  void simulateToken(String token) {
    _fcmToken = token;
    _tokenController.add(token);
  }
}
