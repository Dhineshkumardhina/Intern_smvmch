import 'dart:async';
import 'dart:io';
import 'package:flutter/foundation.dart';
import '../config/neon_config.dart';
import 'neon_api_client.dart';

/// Custom Exception types for clean, user-friendly presentation
sealed class AppException implements Exception {
  final String message;
  final String? technicalDetails;

  const AppException(this.message, [this.technicalDetails]);

  @override
  String toString() => message;
}

class NetworkException extends AppException {
  const NetworkException([
    super.message =
        'Network connection unavailable. Please check your internet connection.',
    super.details,
  ]);
}

class AuthExpiredException extends AppException {
  const AuthExpiredException([
    super.message = 'Your session has expired. Please sign in again.',
    super.details,
  ]);
}

class ServerException extends AppException {
  const ServerException([
    super.message =
        'Unable to reach the institutional server. Please try again.',
    super.details,
  ]);
}

class DataNotFoundException extends AppException {
  const DataNotFoundException([
    super.message = 'Requested institutional record not found.',
    super.details,
  ]);
}

/// Robust Network Retry Engine with Exponential Backoff
class NetworkRetry {
  NetworkRetry._();

  /// Executes an asynchronous operation with retry logic for transient network failures
  static Future<T> execute<T>(
    Future<T> Function() operation, {
    int maxAttempts = NeonConfig.maxRetryAttempts,
    Duration delay = NeonConfig.initialRetryDelay,
    String? operationName,
  }) async {
    int attempt = 0;
    Duration currentDelay = delay;

    while (true) {
      attempt++;
      try {
        return await operation().timeout(NeonConfig.requestTimeout);
      } catch (e, stack) {
        final isLastAttempt = attempt >= maxAttempts;
        final isRetryable = _isTransientError(e);

        if (kDebugMode) {
          debugPrint(
              '[NetworkRetry] ${operationName ?? "Operation"} attempt $attempt/$maxAttempts failed: $e (retryable: $isRetryable)');
        }

        if (!isRetryable || isLastAttempt) {
          throw _mapToAppException(e, stack);
        }

        await Future.delayed(currentDelay);
        currentDelay = currentDelay * 2;
      }
    }
  }

  /// Determines if an error is transient (timeout, socket disconnect, or 5xx glitch)
  static bool _isTransientError(dynamic error) {
    if (error is TimeoutException) return true;
    if (error is SocketException) return true;
    if (error is HttpException) return true;

    if (error is NeonApiException) {
      if ((error.statusCode ?? 0) >= 500) return true;
      final msg = error.message.toLowerCase();
      if (msg.contains('timeout') ||
          msg.contains('connection refused') ||
          msg.contains('network')) {
        return true;
      }
      return false;
    }

    if (error is NeonAuthException) {
      final msg = error.message.toLowerCase();
      if (msg.contains('network') || msg.contains('timeout')) return true;
      return false;
    }

    final str = error.toString().toLowerCase();
    if (str.contains('connection reset') ||
        str.contains('failed host lookup') ||
        str.contains('network is unreachable') ||
        str.contains('connection timed out')) {
      return true;
    }

    return false;
  }

  /// Maps backend errors into human-readable AppExceptions
  static AppException _mapToAppException(dynamic error, StackTrace stack) {
    if (error is AppException) return error;

    if (error is TimeoutException) {
      return const NetworkException(
          'Connection timed out while reaching the backend. Please check your network.');
    }
    if (error is SocketException) {
      return const NetworkException(
          'No internet connection. Please verify your WiFi or mobile data.');
    }

    if (error is NeonAuthException) {
      final msg = error.message.toLowerCase();
      if (msg.contains('invalid login credentials') ||
          msg.contains('invalid email or password')) {
        return const ServerException(
            'Invalid institutional email or password.');
      }
      if (msg.contains('expired') || error.statusCode == '401') {
        return const AuthExpiredException();
      }
      return ServerException(error.message);
    }

    if (error is NeonApiException) {
      final msg = error.message.toLowerCase();
      if (msg.contains('jwt expired') ||
          msg.contains('invalid claim') ||
          error.statusCode == 401) {
        return const AuthExpiredException();
      }
      if (error.code == 'NOT_FOUND' ||
          error.statusCode == 404 ||
          error.statusCode == 406) {
        return const DataNotFoundException(
            'No record found matching the request.');
      }
      if (msg.contains('permission denied') || msg.contains('forbidden')) {
        return const ServerException(
            'Access denied by institutional security policy.');
      }
      return ServerException(error.message);
    }

    return ServerException(
        'An unexpected error occurred: ${error.toString().split("\n").first}');
  }
}
