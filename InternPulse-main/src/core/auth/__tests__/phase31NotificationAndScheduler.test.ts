import { describe, it, expect, beforeEach } from 'vitest';
import { NotificationService } from '../../notifications/notificationService';
import { FcmGateway } from '../../notifications/fcmGateway';
import { VerificationSchedulerEngine } from '../../scheduler/verificationSchedulerEngine';
import { GeolocationVerificationEngine } from '../../geolocation/geolocationVerificationEngine';
import { GeolocationVerificationRepository } from '../../geolocation/geolocationVerificationRepository';

describe('Phase 31: Reliable Notification Delivery & Randomized Verification', () => {
  let gateway: FcmGateway;
  let notificationService: NotificationService;
  let scheduler: VerificationSchedulerEngine;

  const studentId = 'student-phase31-001';
  const mentorId = 'mentor-phase31-001';
  const hodId = 'hod-phase31-001';
  const instId = 'a0000000-0000-0000-0000-000000000002';

  beforeEach(() => {
    gateway = new FcmGateway({ maxRetries: 2, initialBackoffMs: 5 });
    notificationService = new NotificationService(gateway);
    const geoEngine = new GeolocationVerificationEngine();
    const geoRepo = new GeolocationVerificationRepository(geoEngine);
    scheduler = new VerificationSchedulerEngine(geoEngine, geoRepo);
  });

  it('records SENT on API submission and DELIVERED only after provider confirmation', async () => {
    notificationService.registerDeviceToken(studentId, 'ios-dev-1', 'apns_fcm_ios_token_1', 'ios');
    notificationService.registerDeviceToken(studentId, 'android-dev-1', 'fcm_android_token_1', 'android');

    const res = await notificationService.dispatchEvent({
      eventType: 'verification_request',
      studentId,
      institutionId: instId,
      entityId: 'win-p31-1',
    });

    expect(res.dispatchedCount).toBe(1);
    const record = res.records[0];
    expect(record.providerStatus).toBe('SENT');
    expect(record.providerConfirmedDelivery).toBe(false);
    expect(record.sentAt).toBeDefined();
    expect(record.deliveredAt).toBeUndefined();

    const confirmed = notificationService.confirmProviderDelivery(record.id, record.providerMessageId);
    expect(confirmed).not.toBeNull();
    expect(confirmed!.providerStatus).toBe('DELIVERED');
    expect(confirmed!.providerConfirmedDelivery).toBe(true);
    expect(confirmed!.deliveredAt).toBeDefined();
    expect(confirmed!.deliveryTimeline?.map((e) => e.status)).toEqual(['SENT', 'SENT', 'DELIVERED']);
  });

  it('records FAILED, RETRIED, and EXPIRED states accurately', async () => {
    const token = 'fcm_flaky_token';
    notificationService.registerDeviceToken(studentId, 'android-dev-2', token, 'android');
    gateway.simulateTransientFailures(token, 5); // Exhausts maxRetries=2

    const res = await notificationService.dispatchEvent({
      eventType: 'upcoming_verification',
      studentId,
      institutionId: instId,
      entityId: 'win-p31-2',
    });

    const record = res.records[0];
    expect(record.deliveryStatus).toBe('FAILED');
    expect(record.providerStatus).toBe('FAILED');
    expect(record.failedAt).toBeDefined();

    // Retry when transient error clears
    gateway.simulateTransientFailures(token, 0);
    const retried = await notificationService.retryFailedNotification(record.id);
    expect(retried).not.toBeNull();
    expect(retried!.retriedAt).toBeDefined();
    expect(retried!.providerStatus).toBe('SENT');
    expect(retried!.deliveryTimeline?.some((e) => e.status === 'RETRIED')).toBe(true);

    // Mark expired when TTL lapses
    const expired = notificationService.markNotificationExpired(record.id, 'Verification window closed');
    expect(expired!.deliveryStatus).toBe('EXPIRED');
    expect(expired!.providerStatus).toBe('EXPIRED');
    expect(expired!.expiredAt).toBeDefined();
  });

  it('discriminates GPS/network failures as TECHNICAL_FAILURE rather than VIOLATION', async () => {
    const res = await notificationService.dispatchEvent({
      eventType: 'gps_disabled',
      studentId,
      mentorId,
      hodId,
      institutionId: instId,
      entityId: 'win-p31-gps',
    });

    expect(res.dispatchedCount).toBeGreaterThan(0);
    for (const rec of res.records) {
      expect(rec.category).toBe('TECHNICAL_FAILURE');
      expect(rec.category).not.toBe('VIOLATION');
    }
  });

  it('enforces scheduler idempotency, anti-prediction, and IST timezone windowing', () => {
    const assignment = {
      assignmentId: 'assign-p31-1',
      studentId,
      mentorId,
      institutionId: instId,
      assignmentStatus: 'active' as const,
      startDate: '2026-11-01',
      endDate: '2026-12-31',
      monitoringStartTime: '09:00:00',
      monitoringEndTime: '18:00:00',
      timezone: 'Asia/Kolkata',
    };

    const first = scheduler.generateDailySchedules([assignment], '2026-11-28');
    expect(first.generatedCount).toBe(5);
    expect(first.existingCount).toBe(0);

    // Idempotent repeat call
    const second = scheduler.generateDailySchedules([assignment], '2026-11-28');
    expect(second.generatedCount).toBe(0);
    expect(second.existingCount).toBe(5);

    // Anti-prediction: before 09:00 IST (03:30 UTC), student sees 0 future SCHEDULED windows
    const earlyUtc = '2026-11-28T03:00:00.000Z';
    expect(scheduler.getStudentVisibleSchedules(studentId, earlyUtc)).toHaveLength(0);
  });
});
