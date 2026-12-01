import 'dart:io' show Platform;
import 'package:flutter/foundation.dart';

/// Centralized Neon Lakebase Postgres Backend API Configuration for InternPulse
/// Sri Manakula Vinayagar Medical College & Hospital (SMVMCH)
class NeonConfig {
  NeonConfig._();

  static const String _envApiBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: '',
  );

  /// Resolves the backend API base URL for Android emulator, iOS simulator, or desktop/web.
  static String get apiBaseUrl {
    if (_envApiBaseUrl.isNotEmpty) {
      return _envApiBaseUrl.replaceAll(RegExp(r'/+$'), '');
    }
    if (!kIsWeb && Platform.isAndroid) {
      return 'http://10.0.2.2:3000';
    }
    return 'http://localhost:3000';
  }

  /// Network timeout duration
  static const Duration requestTimeout = Duration(seconds: 15);

  /// Maximum network retry attempts on transient network failures
  static const int maxRetryAttempts = 3;

  /// Base backoff delay for exponential retry algorithm
  static const Duration initialRetryDelay = Duration(milliseconds: 500);

  /// Determines if Neon API endpoint is configured
  static bool get isConfigured => apiBaseUrl.isNotEmpty;
}
