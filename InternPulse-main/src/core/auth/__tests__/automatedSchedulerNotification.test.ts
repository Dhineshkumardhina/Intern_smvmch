import { describe, it, expect, beforeEach, vi } from 'vitest';
import { VerificationSchedulerEngine } from '../../scheduler/verificationSchedulerEngine';
import { EligibleAssignment, VerificationScheduleWindow } from '../../scheduler/schedulerTypes';
import { NotificationService } from '../../notifications/notificationService';
import { FcmGateway } from '../../notifications/fcmGateway';
import { NotificationAuthorizationPolicy } from '../../notifications/notificationAuthorizationPolicy';
import { AuthUser } from '../authUser';

/**
 * Phase 20E: Automated Scheduler & Notification Delivery Test Suite
 * Sri Manakula Vinayagar Engineering College (SMVEC)
 *
 * Verifies:
 * 1. Scheduler execution: Automated window transitions (SCHEDULED -> OPEN -> MISSED)
 * 2. Duplicate execution & Idempotency: Multiple sweeps do not duplicate records
 * 3. Retry handling: FCM exponential backoff & dead token revocation
 * 4. Notification payload privacy: Strict stripping of raw GPS coordinates
 * 5. Role-based notification routing: Student, Mentor, and HOD escalation
 */
describe('Phase 20E: Automated Scheduler & Notification Delivery Suite', () => {
  let scheduler: VerificationSchedulerEngine;
  let fcmGateway: FcmGateway;
  let notificationService: NotificationService;

  const testStudentUser: AuthUser = {
    id: 'usr-student-001',
    studentId: '23CSEBS001',
    name: 'Harish V',
    email: '23csebs001@smvec.ac.in',
    role: 'student',
    college: 'SMVEC',
    departmentCode: 'CSEBS',
    dept: 'Computer Science and Business Systems',
    isActive: true,
  };

  const testMentorUser: AuthUser = {
    id: 'usr-mentor-001',
    mentorId: 'MENTOR_CSEBS_01',
    name: 'Prof. Anitha Kumar',
    email: 'anitha.mentor@smvec.ac.in',
    role: 'mentor',
    college: 'SMVEC',
    departmentCode: 'CSEBS',
    dept: 'Computer Science and Business Systems',
    isActive: true,
  };

  const testHodUser: AuthUser = {
    id: 'usr-hod-001',
    name: 'Dr. K. Balamurugan',
    email: 'hod.csebs@smvec.ac.in',
    role: 'hod',
    college: 'SMVEC',
    departmentCode: 'CSEBS',
    dept: 'Computer Science and Business Systems',
    isActive: true,
  };

  const sampleAssignment: EligibleAssignment = {
    assignmentId: 'asg-tcs-001',
    studentId: 'usr-student-001',
    mentorId: 'usr-mentor-001',
    departmentCode: 'CSEBS',
    institutionId: 'inst-smvec-001',
    monitoringStartTime: '09:00:00',
    monitoringEndTime: '18:00:00',
    startDate: '2026-01-01',
    endDate: '2026-12-31',
    assignmentStatus: 'active',
  };

  beforeEach(() => {
    fcmGateway = new FcmGateway({ maxRetries: 3, initialBackoffMs: 10 });
    notificationService = new NotificationService(fcmGateway);
    scheduler = new VerificationSchedulerEngine();
    scheduler.reset();
    notificationService.reset();
  });

  // =========================================================================
  // 1. Scheduler Execution Tests (SCHEDULED -> OPEN -> MISSED)
  // =========================================================================
  describe('1. Scheduler Window Transition Execution', () => {
    it('generates 5 stratified randomized windows idempotently', () => {
      const result = scheduler.generateDailySchedules([sampleAssignment], '2026-03-10');
      expect(result.generatedCount).toBe(5);
      expect(result.schedules).toHaveLength(5);

      // Verify assignment mentor and department code are preserved
      expect(result.schedules[0].mentorId).toBe('usr-mentor-001');
      expect(result.schedules[0].departmentCode).toBe('CSEBS');
    });

    it('transitions SCHEDULED window to OPEN when window_start arrives', () => {
      scheduler.generateDailySchedules([sampleAssignment], '2026-03-10');
      const schedules = scheduler.getSchedulesForAssignment('asg-tcs-001');
      const targetWindow = schedules[0];

      // Simulate wall clock at windowStart + 1 minute
      const simulatedNow = new Date(new Date(targetWindow.windowStart).getTime() + 60 * 1000);

      const transition = scheduler.processWindowTransitions(simulatedNow);
      expect(transition.openedCount).toBe(1);

      // Verify window status changed to OPEN
      const updatedWindow = scheduler.getSchedulesForAssignment('asg-tcs-001')[0];
      expect(updatedWindow.status).toBe('OPEN');
      expect(updatedWindow.notificationDispatchedAt).not.toBeNull();

      // Verify prompt notification was generated for student
      expect(transition.dispatchedNotifications).toHaveLength(1);
      expect(transition.dispatchedNotifications[0].recipientId).toBe('usr-student-001');
      expect(transition.dispatchedNotifications[0].notificationType).toBe('verification_request');
    });

    it('transitions unattended OPEN window to MISSED when window_end expires', () => {
      scheduler.generateDailySchedules([sampleAssignment], '2026-03-10');
      const schedules = scheduler.getSchedulesForAssignment('asg-tcs-001');
      const targetWindow = schedules[0];

      // 1. Open the window
      const duringWindow = new Date(new Date(targetWindow.windowStart).getTime() + 60 * 1000);
      scheduler.processWindowTransitions(duringWindow);

      // 2. Advance time past windowEnd
      const afterWindowEnd = new Date(new Date(targetWindow.windowEnd).getTime() + 60 * 1000);
      const transition2 = scheduler.processWindowTransitions(afterWindowEnd);

      expect(transition2.missedCount).toBe(1);

      const updatedWindow = scheduler.getSchedulesForAssignment('asg-tcs-001')[0];
      expect(updatedWindow.status).toBe('MISSED');
      expect(updatedWindow.missedReason).toContain('expired without student location submission');

      // Student and Mentor must both receive missed notification
      const studentMissed = transition2.dispatchedNotifications.find(
        (n) => n.recipientId === 'usr-student-001' && n.notificationType === 'missed_verification'
      );
      const mentorMissed = transition2.dispatchedNotifications.find(
        (n) => n.recipientId === 'usr-mentor-001' && n.notificationType === 'missed_verification'
      );

      expect(studentMissed).toBeDefined();
      expect(mentorMissed).toBeDefined();
    });
  });

  // =========================================================================
  // 2. Duplicate Execution & Idempotency Tests
  // =========================================================================
  describe('2. Duplicate Execution & Idempotency', () => {
    it('executing processWindowTransitions repeatedly at same time produces zero duplicate transitions', () => {
      scheduler.generateDailySchedules([sampleAssignment], '2026-03-10');
      const schedules = scheduler.getSchedulesForAssignment('asg-tcs-001');
      const targetWindow = schedules[0];
      const duringWindow = new Date(new Date(targetWindow.windowStart).getTime() + 60 * 1000);

      // First run opens 1 window
      const run1 = scheduler.processWindowTransitions(duringWindow);
      expect(run1.openedCount).toBe(1);

      // Immediate second run (simulated duplicate cron trigger) opens 0 windows
      const run2 = scheduler.processWindowTransitions(duringWindow);
      expect(run2.openedCount).toBe(0);
      expect(run2.dispatchedNotifications).toHaveLength(0);
    });

    it('idempotently deduplicates notifications with same deduplication key', async () => {
      const eventParams = {
        eventType: 'verification_request' as const,
        studentId: testStudentUser.id,
        entityId: 'sch-window-001',
        title: 'Verification Prompt',
        message: 'Window is open',
      };

      // First dispatch
      const result1 = await notificationService.dispatchEvent(eventParams);
      expect(result1.dispatchedCount).toBe(1);
      expect(result1.suppressedCount).toBe(0);

      // Replay identical dispatch
      const result2 = await notificationService.dispatchEvent(eventParams);
      expect(result2.dispatchedCount).toBe(0);
      expect(result2.suppressedCount).toBe(1); // Successfully suppressed duplicate
    });
  });

  // =========================================================================
  // 3. Retry Handling & FCM Delivery
  // =========================================================================
  describe('3. Retry Handling & Push Delivery', () => {
    const validPushPayload = {
      notification: { title: 'Test Alert', body: 'Test Message' },
      data: {
        notificationId: 'notif-test-01',
        notificationType: 'verification_request' as const,
        category: 'ATTENDANCE_PROMPT' as const,
        priority: 'NORMAL' as const,
      },
    };

    it('retries transient failures with exponential backoff and succeeds', async () => {
      const token = 'device-token-retry-success';
      // Simulate 2 transient 503 failures, succeeding on attempt 3
      fcmGateway.simulateTransientFailures(token, 2);

      const result = await fcmGateway.sendPushNotification(token, validPushPayload);

      expect(result.success).toBe(true);
      expect(result.messageId).toBeDefined();
    });

    it('marks delivery as failed after max retries without throwing exceptions', async () => {
      const token = 'device-token-permanent-fail';
      // Simulate 5 failures (exceeds maxRetries = 3)
      fcmGateway.simulateTransientFailures(token, 5);

      const result = await fcmGateway.sendPushNotification(token, validPushPayload);

      expect(result.success).toBe(false);
      expect(result.error).toContain('FCM Service Unavailable (503)');
      expect(result.isTokenExpired).toBe(false);
    });

    it('identifies expired FCM tokens and marks isTokenExpired for lifecycle revocation', async () => {
      const expiredToken = 'expired_fcm_token_device_abc';
      fcmGateway.registerExpiredToken(expiredToken);

      const result = await fcmGateway.sendPushNotification(expiredToken, validPushPayload);

      expect(result.success).toBe(false);
      expect(result.isTokenExpired).toBe(true);
      expect(result.error).toContain('registration-token-not-registered');
    });
  });

  // =========================================================================
  // 4. Notification Payload Privacy & Sanitization
  // =========================================================================
  describe('4. Notification Payload Privacy & Sanitization', () => {
    it('throws SECURITY EXCEPTION if raw GPS coordinates are passed to FCM gateway', async () => {
      const illegalPayload = {
        notification: { title: 'Breach Alert', body: 'Outside bounds' },
        data: {
          latitude: 12.8284, // Forbidden raw coordinates
          longitude: 80.2198,
        },
      };

      await expect(
        fcmGateway.sendPushNotification('device-token-123', illegalPayload as any)
      ).rejects.toThrow('SECURITY EXCEPTION: Push notification payload contains sensitive GPS coordinates');
    });

    it('sanitizes notification payloads in NotificationService before dispatch', async () => {
      notificationService.registerDeviceToken(testStudentUser.id, 'device-1', 'valid-fcm-token');

      const result = await notificationService.dispatchEvent({
        eventType: 'verification_request',
        studentId: testStudentUser.id,
        metadata: {
          scheduleId: 'sch-001',
          latitude: 12.8284, // Will be sanitized
          longitude: 80.2198, // Will be sanitized
          cleanData: 'allowed_attribute',
        },
      });

      expect(result.dispatchedCount).toBe(1);
      const record = result.records[0];
      expect(record.payload.cleanData).toBe('allowed_attribute');
      expect(record.payload.latitude).toBeUndefined();
      expect(record.payload.longitude).toBeUndefined();
    });
  });

  // =========================================================================
  // 5. Role-Based Notification Routing & Inbox Preservation
  // =========================================================================
  describe('5. Role-Based Notification Routing & Inbox Preservation', () => {
    it('verification_request routes strictly to Student only', () => {
      const recipients = NotificationAuthorizationPolicy.determineRecipientsForEvent({
        eventType: 'verification_request',
        studentId: testStudentUser.id,
        mentorId: testMentorUser.id,
        hodId: testHodUser.id,
      });

      expect(recipients).toEqual([testStudentUser.id]);
    });

    it('missed_verification routes to both Student and Assigned Mentor', () => {
      const recipients = NotificationAuthorizationPolicy.determineRecipientsForEvent({
        eventType: 'missed_verification',
        studentId: testStudentUser.id,
        mentorId: testMentorUser.id,
        hodId: testHodUser.id,
      });

      expect(recipients).toContain(testStudentUser.id);
      expect(recipients).toContain(testMentorUser.id);
      expect(recipients).not.toContain(testHodUser.id);
    });

    it('confirmed_outside_geofence escalates to Student, Mentor, AND Department HOD', () => {
      const recipients = NotificationAuthorizationPolicy.determineRecipientsForEvent({
        eventType: 'confirmed_outside_geofence',
        studentId: testStudentUser.id,
        mentorId: testMentorUser.id,
        hodId: testHodUser.id,
      });

      expect(recipients).toContain(testStudentUser.id);
      expect(recipients).toContain(testMentorUser.id);
      expect(recipients).toContain(testHodUser.id);
      expect(recipients).toHaveLength(3);
    });

    it('preserves in-app inbox records with unread state tracking', async () => {
      const dispatch = await notificationService.dispatchEvent({
        eventType: 'missed_verification',
        studentId: testStudentUser.id,
        mentorId: testMentorUser.id,
        title: 'Missed Window',
        message: 'Window closed without submission',
      });

      expect(dispatch.dispatchedCount).toBe(2);

      // Student checks inbox
      const studentInbox = notificationService.getNotificationsForUser(testStudentUser.id);
      expect(studentInbox).toHaveLength(1);
      expect(studentInbox[0].isRead).toBe(false);

      // Student marks notification as read
      notificationService.markAsRead(studentInbox[0].id, testStudentUser.id);
      const studentInboxAfter = notificationService.getNotificationsForUser(testStudentUser.id);
      expect(studentInboxAfter[0].isRead).toBe(true);

      // Mentor inbox remains independent and unread
      const mentorInbox = notificationService.getNotificationsForUser(testMentorUser.id);
      expect(mentorInbox).toHaveLength(1);
      expect(mentorInbox[0].isRead).toBe(false);
    });
  });
});
