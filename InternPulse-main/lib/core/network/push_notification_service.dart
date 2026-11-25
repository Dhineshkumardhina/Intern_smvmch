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
  debugPrint('[PushNotificationService] Handling background message: ${message.messageId}');
}

/// Production Mobile Push Notification Service
class PushNotificationService {
  static final PushNotificationService _instance = PushNotificationService._internal();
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

      debugPrint('[PushNotificationService] Permission authorization status: ${settings?.authorizationStatus}');

      // 3. Retrieve Device Registration Token
      try {
        _fcmToken = await _messaging?.getToken();
        _tokenController.add(_fcmToken);
        debugPrint('[PushNotificationService] FCM Registration Token obtained: ${_fcmToken?.substring(0, 10)}...');
      } catch (e) {
        debugPrint('[PushNotificationService] Error retrieving FCM token: $e');
      }

      // 4. Listen for Token Refreshes
      _messaging?.onTokenRefresh.listen((newToken) {
        _fcmToken = newToken;
        _tokenController.add(newToken);
        debugPrint('[PushNotificationService] FCM Token refreshed: ${newToken.substring(0, 10)}...');
      });

      // 5. Setup Foreground Message Stream
      FirebaseMessaging.onMessage.listen((RemoteMessage message) {
        debugPrint('[PushNotificationService] Foreground notification received: ${message.notification?.title}');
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
