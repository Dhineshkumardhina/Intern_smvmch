import { describe, it, expect, vi, beforeEach } from 'vitest';
import { healthCheckService } from '../healthCheckService';
import { errorMonitoringService } from '../errorMonitoringService';

describe('Phase 20G: HealthCheckService & ErrorMonitoringService', () => {
  beforeEach(() => {
    errorMonitoringService.reset();
  });

  it('runs health check diagnostics and reports system health status', async () => {
    const report = await healthCheckService.performHealthCheck();

    expect(['UP', 'DEGRADED', 'DOWN']).toContain(report.status);
    expect(report.institution).toBe('SMVEC');
    expect(report.version).toBe('2026.1.0');
    expect(report.uptimeSeconds).toBeGreaterThanOrEqual(0);
    expect(report.components.database).toBeDefined();
    expect(report.components.storage).toBeDefined();
    expect(report.components.auth).toBeDefined();
    expect(report.components.scheduler).toBeDefined();
    expect(report.components.scheduler.status).toBe('UP');
  }, 10000);

  it('structured logger sanitizes PII and credentials before capturing error logs', () => {
    const sensitiveContext = {
      userEmail: 'student@smvec.ac.in',
      password: 'SuperSecretPassword123!',
      apiKey: 'sb-secret-key-xyz987',
      coordinates: { latitude: 11.9542, longitude: 79.6385 },
      authToken: 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9',
      phoneNumber: '+91 98401 12345'
    };

    const capturedEntry = errorMonitoringService.captureException(
      new Error('Test error with sensitive data'),
      sensitiveContext
    );

    expect(capturedEntry.context?.password).toBe('[REDACTED_SENSITIVE]');
    expect(capturedEntry.context?.apiKey).toBe('[REDACTED_SENSITIVE]');
    expect(capturedEntry.context?.coordinates).toBe('[REDACTED_SENSITIVE]');
    expect(capturedEntry.context?.phoneNumber).toContain('****');
    expect(capturedEntry.fingerprint).toBeDefined();

    const inMemoryLogs = errorMonitoringService.getErrorReports();
    expect(inMemoryLogs).toHaveLength(1);
    expect(inMemoryLogs[0].message).toBe('Test error with sensitive data');
  });

  it('supports structured logging across log levels with trace correlation', () => {
    const logEntry = errorMonitoringService.log('INFO', 'System health diagnostic cycle completed', {
      cycleId: 'cycle-001',
      durationMs: 42
    });

    expect(logEntry.level).toBe('INFO');
    expect(logEntry.service).toBe('internpulse-client');
    expect(logEntry.traceId).toBeDefined();
    expect(logEntry.traceId.length).toBeGreaterThan(0);
    expect(logEntry.message).toBe('System health diagnostic cycle completed');
    expect(logEntry.context?.cycleId).toBe('cycle-001');
  });
});
