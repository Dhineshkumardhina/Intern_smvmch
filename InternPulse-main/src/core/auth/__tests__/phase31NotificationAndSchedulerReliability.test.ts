import { describe, it, expect, beforeEach } from 'vitest';
import { NotificationService } from '../../notifications/notificationService';
import { FcmGateway } from '../../notifications/fcmGateway';
import { VerificationSchedulerEngine } from '../../scheduler/verificationSchedulerEngine';
import { GeolocationVerificationEngine } from '../../geolocation/geolocationVerificationEngine';
import { GeolocationVerificationRepository } from '../../geolocation/geolocationVerificationRepository';
import { EligibleAssignment } from '../../scheduler/schedulerTypes';
import { AssignedGeofenceTarget, StudentConsent } from '../../geolocation/geolocationTypes';

describe('Phase 31: Reliable Notification Delivery & Randomized Attendance Verification', () => {
  let gateway: FcmGateway;
  let notifService: NotificationService;
  let scheduler: VerificationSchedulerEngine;

  const studentId = 'st-p31-001';
  const mentorId = 'mentor-p31-001';
  const hodId = 'hod-p31-001';

  const assignment: EligibleAssignment = {
    assignmentId: 'assign-p31-001',
    studentId,
    mentorId,
    locationId: 'loc-smvmch-permanent-001',
    institutionId: 'a0000000-0000-0000-0000-000000000002',
    assignmentStatus: 'active',
    monitoringStartTime: '08:00:00',
    monitoringEndTime: '18:00:00',
    startDate: '2026-01-01',
    endDate: '2026-12-31',
    timezone: 'Asia/Kolkata',
  };

  const target: AssignedGeofenceTarget = {
    assignmentId: assignment.assignmentId,
    studentId,
    locationId: 'loc-smvmch-permanent-001',
    institutionId: assignment.institutionId,
    targetLatitude: 11.9213856,
    targetLongitude: 79.6282350,
    geofenceRadiusMeters: 150,
    monitoringStartTime: '08:00:00',
    monitoringEndTime: '18:00:00',
    startDate: '2026-01-01',
    endDate: '2026-12-31',
    timezone: 'Asia/Kolkata',
  };

  const consent: StudentConsent = {
    studentId,
    consentGiven: true,
    consentTimestamp: '2026-01-01T00:00:00Z',
  };

  beforeEach(() => {
    gateway = new FcmGateway({ maxRetries: 2, initialBackoffMs: 5 });
    notifService = new NotificationService(gateway);
    const geoEngine = new GeolocationVerificationEngine();
    const geoRepo = new GeolocationVerificationRepository(geoEngine);
    scheduler = new VerificationSchedulerEngine(geoEngine, geoRepo);
  });

  describe('1. Multi-Platform Delivery Lifecycle (Sent, Delivered, Failed, Retried, Expired)', () => {
    it('supports Android, iOS, and Web token registration and records SENT (not DELIVERED) on API submission alone', async () => {
      notifService.registerDeviceToken(studentId, 'android-1', 'fcm_android_tok', 'android');
      notifService.registerDeviceToken(studentId, 'ios-1', 'apns_fcm_ios_tok', 'ios');
      notifService.registerDeviceToken(studentId, 'web-1', 'web_push_tok', 'web');

      const tokens = notifService.getActiveTokensForUser(studentId);
      expect(tokens.map((t) => t.platform)).toEqual(['android', 'ios', 'web']);

      const res = await notifService.dispatchEvent({
        eventType: 'verification_request',
        studentId,
        entityId: 'win-p31-1',
      });

      const record = res.records[0];
      expect(record.providerStatus).toBe('SENT');
      expect(record.providerConfirmedDelivery).toBe(false);
      expect(record.sentAt).toBeDefined();
      expect(record.deliveredAt).toBeUndefined();
      expect(record.deliveryTimeline?.some((e) => e.status === 'SENT')).toBe(true);

      // Provider delivery receipt confirms DELIVERED
      const confirmed = notifService.confirmProviderDelivery(record.id, record.providerMessageId);
      expect(confirmed?.providerStatus).toBe('DELIVERED');
      expect(confirmed?.providerConfirmedDelivery).toBe(true);
      expect(confirmed?.deliveredAt).toBeDefined();
      expect(confirmed?.deliveryTimeline?.some((e) => e.status === 'DELIVERED')).toBe(true);
    });

    it('records FAILED, RETRIED, and EXPIRED states accurately', async () => {
      const failToken = 'fcm_fail_tok';
      notifService.registerDeviceToken(studentId, 'dev-fail', failToken, 'android');
      gateway.simulateTransientFailures(failToken, 5);

      const failRes = await notifService.dispatchEvent({
        eventType: 'upcoming_verification',
        studentId,
        entityId: 'win-p31-fail',
      });
      const failedRecord = failRes.records[0];
      expect(failedRecord.providerStatus).toBe('FAILED');
      expect(failedRecord.failedAt).toBeDefined();

      // Retry after transient failure clears -> records RETRIED and SENT
      gateway.simulateTransientFailures(failToken, 0);
      const retried = await notifService.retryFailedNotification(failedRecord.id);
      expect(retried?.retriedAt).toBeDefined();
      expect(retried?.deliveryTimeline?.some((e) => e.status === 'RETRIED')).toBe(true);
      expect(retried?.providerStatus).toBe('SENT');

      // Expired notification / lapsed token
      const expiredRes = await notifService.dispatchEvent({
        eventType: 'verification_request',
        studentId,
        entityId: 'win-p31-exp',
      });
      const expired = notifService.markNotificationExpired(expiredRes.records[0].id, 'Window closed');
      expect(expired?.providerStatus).toBe('EXPIRED');
      expect(expired?.deliveryStatus).toBe('EXPIRED');
      expect(expired?.expiredAt).toBeDefined();
    });
  });

  describe('2. All Notification Types & Non-Punitive Safety', () => {
    it('dispatches reminders, verification requests, missed alerts, mentor alerts, and HOD alerts while separating technical failures from violations', async () => {
      await notifService.dispatchEvent({ eventType: 'upcoming_verification', studentId, entityId: 'e1' });
      await notifService.dispatchEvent({ eventType: 'verification_request', studentId, entityId: 'e2' });
      await notifService.dispatchEvent({ eventType: 'missed_verification', studentId, mentorId, entityId: 'e3' });
      await notifService.dispatchEvent({ eventType: 'confirmed_outside_geofence', studentId, mentorId, hodId, entityId: 'e4' });
      await notifService.dispatchEvent({ eventType: 'gps_disabled', studentId, mentorId, entityId: 'e5' });

      const studentNotifs = notifService.getNotificationsForUser(studentId);
      const mentorNotifs = notifService.getNotificationsForUser(mentorId);
      const hodNotifs = notifService.getNotificationsForUser(hodId);

      expect(studentNotifs.some((n) => n.notificationType === 'upcoming_verification')).toBe(true);
      expect(studentNotifs.some((n) => n.notificationType === 'verification_request')).toBe(true);
      expect(mentorNotifs.some((n) => n.notificationType === 'missed_verification')).toBe(true);
      expect(mentorNotifs.some((n) => n.notificationType === 'gps_disabled' && n.category === 'TECHNICAL_FAILURE')).toBe(true);
      expect(hodNotifs.some((n) => n.notificationType === 'confirmed_outside_geofence' && n.category === 'VIOLATION')).toBe(true);
    });
  });

  describe('3. Randomized Scheduler Idempotency, Timezone & Safety', () => {
    it('generates 3 idempotent IST windows, hides future windows from students, and handles GPS failure without misconduct', async () => {
      const first = scheduler.generateDailySchedules([assignment], '2026-11-28');
      expect(first.generatedCount).toBe(3);

      const second = scheduler.generateDailySchedules([assignment], '2026-11-28');
      expect(second.generatedCount).toBe(0);
      expect(second.existingCount).toBe(3);

      // Before first window opens, student sees 0 future SCHEDULED windows
      const beforeStart = new Date('2026-11-28T02:00:00Z'); // 07:30 IST
      expect(scheduler.getStudentVisibleSchedules(studentId, beforeStart)).toHaveLength(0);

      // Open first window
      const firstWin = first.schedules[0];
      const openTime = new Date(new Date(firstWin.windowStart).getTime() + 60_000);
      const transition = scheduler.processWindowTransitions(openTime);
      expect(transition.openedCount).toBe(1);

      // GPS disabled inside open window -> LOCATION_UNAVAILABLE with retryAllowed (not OUTSIDE_GEOFENCE)
      const gpsFailResp = await scheduler.submitLocationTelemetry(
        {
          scheduleId: firstWin.id,
          measurement: {
            latitude: null,
            longitude: null,
            accuracyMeters: null,
            timestamp: openTime.toISOString(),
            gpsAvailable: false,
            permissionStatus: 'GRANTED',
            connectivityStatus: 'WIFI',
          },
        },
        target,
        consent
      );
      expect(gpsFailResp.success).toBe(false);
      expect(gpsFailResp.scheduleStatus).toBe('LOCATION_UNAVAILABLE');
      expect(gpsFailResp.verificationResult).toBe('GPS_DISABLED');
      expect(gpsFailResp.retryAllowed).toBe(true);
    });
  });
});
