/// Centralized Neon Lakebase Postgres Backend API Configuration for InternPulse
/// Sri Manakula Vinayagar Medical College & Hospital (SMVMCH)
class NeonConfig {
  NeonConfig._();

  static const String defaultProductionApiUrl =
      'https://internpulse-main-production.up.railway.app';

  static const String _envApiBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: '',
  );

  /// Resolves the backend API base URL (defaults to live Railway cloud backend,
  /// overridable at build time via `--dart-define=API_BASE_URL=...`).
  static String get apiBaseUrl {
    if (_envApiBaseUrl.isNotEmpty) {
      return _envApiBaseUrl.replaceAll(RegExp(r'/+$'), '');
    }
    return defaultProductionApiUrl;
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
