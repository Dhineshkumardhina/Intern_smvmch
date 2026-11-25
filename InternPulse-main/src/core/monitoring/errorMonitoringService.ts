/**
 * InternPulse Production Error Monitoring & Structured Logging Service
 * Sri Manakula Vinayagar Engineering College (Autonomous) — SMVEC
 *
 * Implements structured JSON logging, exception tracking, and automatic
 * PII sanitization (passwords, tokens, GPS coordinates, phone numbers)
 * compliant with enterprise audit and DPDP Act standards.
 */

export type LogLevel = 'DEBUG' | 'INFO' | 'WARN' | 'ERROR' | 'FATAL';

export interface StructuredLogEntry {
  timestamp: string;
  level: LogLevel;
  traceId: string;
  message: string;
  context?: Record<string, unknown>;
  environment: string;
  service: string;
}

export interface ErrorReport {
  id: string;
  timestamp: string;
  name: string;
  message: string;
  stack?: string;
  fingerprint: string;
  context?: Record<string, unknown>;
  handled: boolean;
}

export class ErrorMonitoringService {
  private static instance: ErrorMonitoringService;
  private errorBuffer: ErrorReport[] = [];
  private readonly maxBufferSize = 100;
  private readonly serviceName = 'internpulse-client';

  private constructor() {}

  public static getInstance(): ErrorMonitoringService {
    if (!ErrorMonitoringService.instance) {
      ErrorMonitoringService.instance = new ErrorMonitoringService();
    }
    return ErrorMonitoringService.instance;
  }

  /**
   * Generates a unique trace identifier for distributed request correlation
   */
  public generateTraceId(): string {
    return `tr-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
  }

  /**
   * Sanitizes sensitive fields (PII, credentials, location coordinates) from telemetry objects
   */
  public sanitizeContext(context?: Record<string, unknown>): Record<string, unknown> {
    if (!context) return {};

    const SENSITIVE_KEYS = new Set([
      'password',
      'currentpassword',
      'newpassword',
      'token',
      'jwt',
      'authorization',
      'apikey',
      'secret',
      'creditcard',
      'latitude',
      'longitude',
      'coordinates',
    ]);

    const sanitized: Record<string, unknown> = {};

    for (const [key, value] of Object.entries(context)) {
      const lower = key.toLowerCase();
      if (SENSITIVE_KEYS.has(lower)) {
        sanitized[key] = '[REDACTED_SENSITIVE]';
      } else if (lower.includes('phone') && typeof value === 'string') {
        // Mask phone numbers (clean non-digits, keep country code + first 2 and last 2, mask middle with ****)
        const digits = value.replace(/\D/g, '');
        if (digits.length >= 7) {
          sanitized[key] = `+${digits.slice(0, 2)} ${digits.slice(2, 4)}****${digits.slice(-2)}`;
        } else {
          sanitized[key] = '[REDACTED_PHONE]';
        }
      } else if (lower.includes('auth') || lower.includes('token')) {
        sanitized[key] = '[REDACTED_SENSITIVE]';
      } else if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
        sanitized[key] = this.sanitizeContext(value as Record<string, unknown>);
      } else {
        sanitized[key] = value;
      }
    }

    return sanitized;
  }

  /**
   * Emits a structured JSON log entry to the console or telemetry pipeline
   */
  public log(level: LogLevel, message: string, context?: Record<string, unknown>, traceId?: string): StructuredLogEntry {
    const entry: StructuredLogEntry = {
      timestamp: new Date().toISOString(),
      level,
      traceId: traceId || this.generateTraceId(),
      message,
      context: this.sanitizeContext(context),
      environment: (typeof process !== 'undefined' && process.env?.NODE_ENV) || 'production',
      service: this.serviceName,
    };

    const formatted = JSON.stringify(entry);

    switch (level) {
      case 'DEBUG':
        console.debug(formatted);
        break;
      case 'INFO':
        console.info(formatted);
        break;
      case 'WARN':
        console.warn(formatted);
        break;
      case 'ERROR':
      case 'FATAL':
        console.error(formatted);
        break;
    }

    return entry;
  }

  /**
   * Captures an unexpected exception and records it to the error diagnostic buffer
   */
  public captureException(error: Error | unknown, context?: Record<string, unknown>, handled: boolean = true): ErrorReport {
    const err = error instanceof Error ? error : new Error(String(error || 'Unknown runtime error'));
    const id = `err-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;
    const timestamp = new Date().toISOString();

    // Generate deterministic fingerprint from error name and message
    const fingerprint = `${err.name}:${err.message.slice(0, 50)}`;

    const report: ErrorReport = {
      id,
      timestamp,
      name: err.name,
      message: err.message,
      stack: err.stack ? err.stack.split('\n').slice(0, 5).join('\n') : undefined,
      fingerprint,
      context: this.sanitizeContext(context),
      handled,
    };

    this.errorBuffer.unshift(report);
    if (this.errorBuffer.length > this.maxBufferSize) {
      this.errorBuffer.pop();
    }

    this.log('ERROR', `[Exception Captured] ${err.name}: ${err.message}`, {
      errorId: id,
      handled,
      fingerprint,
      ...report.context,
    });

    return report;
  }

  /**
   * Retrieves recorded in-memory error reports
   */
  public getErrorReports(): ErrorReport[] {
    return [...this.errorBuffer];
  }

  /**
   * Resets the error buffer (for testing)
   */
  public reset(): void {
    this.errorBuffer = [];
  }

  /**
   * Hooks into browser global error events for uncaught exceptions
   */
  public initGlobalErrorHandlers(): void {
    if (typeof window === 'undefined') return;

    window.addEventListener('error', (event) => {
      this.captureException(event.error || new Error(event.message), {
        filename: event.filename,
        lineno: event.lineno,
        colno: event.colno,
      }, false);
    });

    window.addEventListener('unhandledrejection', (event) => {
      this.captureException(event.reason || new Error('Unhandled Promise Rejection'), {
        type: 'unhandledrejection',
      }, false);
    });
  }
}

export const errorMonitoringService = ErrorMonitoringService.getInstance();
