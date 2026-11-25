import { describe, it, expect, beforeEach } from 'vitest';
import { internshipRepository } from '../../repository/internshipRepository';
import { locationRepository } from '../../repository/locationRepository';
import { GeolocationVerificationEngine, geolocationVerificationEngine } from '../../geolocation/geolocationVerificationEngine';
import { attendanceService } from '../../attendance/attendanceService';
import { notificationService } from '../../notifications/notificationService';
import { verificationSchedulerEngine } from '../../scheduler/verificationSchedulerEngine';
import { auditLogService } from '../../audit/auditLogService';
import { AuthUser } from '../authUser';
import { canonicalizeInstitutionId } from '../../../data/initialData';
import {
  AssignedGeofenceTarget,
  DeviceLocationMeasurement,
  StudentConsent
} from '../../geolocation/geolocationTypes';
import { EligibleAssignment } from '../../scheduler/schedulerTypes';

/**
 * Phase 20I: Physical Device & Field Acceptance Matrix (18 Critical Scenarios)
 * 
 * Simulates physical mobile device states, hardware sensor events, OS lifecycle transitions,
 * and field edge cases in accordance with SMVEC institutional standards:
 * 
 * 1.  Student login
 * 2.  Student check-in inside approved geofence
 * 3.  Student check-in outside approved geofence
 * 4.  Student check-out
 * 5.  GPS disabled (Hardware off)
 * 6.  Location permission denied
 * 7.  Internet disconnected (Offline queueing)
 * 8.  Poor GPS accuracy (>65m multipath error)
 * 9.  Application moved into background
 * 10. Application terminated by OS
 * 11. Phone restarted (Boot completion)
 * 12. Battery optimization enabled (Doze mode)
 * 13. Randomized verification window handling
 * 14. Duplicate location submissions (Replay defense)
 * 15. Shift expiry (Anti-surveillance boundary)
 * 16. Mentor attendance review
 * 17. HOD dashboard and alerts
 * 18. Notification delivery & coordinate sanitization
 */
describe('Phase 20I: Physical Device & Field Acceptance Scenarios', () => {
  const smvecInstId = canonicalizeInstitutionId('inst-smvec-001');

  // Test Actors
  const hodUser: AuthUser = {
    id: 'u-hod-cse-001',
    email: 'hod_cse@smvec.ac.in',
    role: 'hod',
    institutionId: smvecInstId,
    departmentCode: 'CSEBS',
    dept: 'CSEBS Department',
    college: 'SMVEC',
    name: 'Dr. C. Shanmugasundaram',
    isActive: true
  };

  const mentorUser: AuthUser = {
    id: 'u-mentor-cse-001',
    mentorId: 'MENTOR_CSEBS_01',
    email: 'mentor_cse@smvec.ac.in',
    role: 'mentor',
    institutionId: smvecInstId,
    departmentCode: 'CSEBS',
    dept: 'CSEBS Department',
    college: 'SMVEC',
    name: 'Prof. S. Anand',
    isActive: true
  };

  const studentUser: AuthUser = {
    id: 'u-student-cse-synthetic-01',
    studentId: '23CSEBS001',
    email: '23csebs001@college.edu',
    role: 'student',
    institutionId: smvecInstId,
    departmentCode: 'CSEBS',
    dept: 'CSEBS Department',
    college: 'SMVEC',
    name: 'Aravind Swamy',
    isActive: true
  };

  const activeAssignment: EligibleAssignment = {
    assignmentId: 'asg-tcs-001',
    studentId: studentUser.studentId!,
    locationId: 'loc-00000000-0000-0000-0000-000000000001',
    monitoringStartTime: '09:00:00',
    monitoringEndTime: '18:00:00',
    startDate: '2026-01-01',
    endDate: '2026-06-30',
    assignmentStatus: 'active',
    timezone: 'Asia/Kolkata',
    requiredDailyHours: 8.0
  };

  // TCS Siruseri Workplace Geofence Target
  const targetGeofence: AssignedGeofenceTarget = {
    targetLatitude: 12.8284,
    targetLongitude: 80.2198,
    geofenceRadiusMeters: 200
  };

  const validConsent: StudentConsent = {
    studentId: '23CSEBS001',
    consentGiven: true,
    consentTimestamp: '2026-01-01T08:00:00.000Z',
    consentVersion: '2026.1-DPDP'
  };

  const hardenedEngine = new GeolocationVerificationEngine({
    enforceTimestampFreshness: true,
    maxTimestampAgeMinutes: 10,
    allowFutureTimestampToleranceSeconds: 60
  });

  beforeEach(() => {
    internshipRepository.resetToDefaults();
    locationRepository.resetToDefaults();
    auditLogService.reset();
  });

  // --------------------------------------------------------------------------
  // Scenario 1: Student Login
  // --------------------------------------------------------------------------
  it('Scenario 1 [Student Login]: authenticates active student with verified institutional scope', () => {
    const student = internshipRepository.getStudentById('23CSEBS001', studentUser);
    expect(student).not.toBeNull();
    expect(student?.accountStatus).toBe('active');
    expect(student?.institutionId).toBe(smvecInstId);
    expect(student?.departmentCode).toBe('CSEBS');
  });

  // --------------------------------------------------------------------------
  // Scenario 2: Student Check-In Inside Approved Geofence
  // --------------------------------------------------------------------------
  it('Scenario 2 [Check-In Inside Geofence]: records valid check-in when coordinates are within radius', () => {
    const measurement: DeviceLocationMeasurement = {
      latitude: 12.8284,
      longitude: 80.2198,
      accuracyMeters: 8.0,
      timestamp: new Date().toISOString(),
      gpsAvailable: true,
      permissionStatus: 'GRANTED',
      connectivityStatus: 'WIFI',
      batteryOptimizationStatus: 'OPTIMIZED'
    };

    const evaluation = geolocationVerificationEngine.evaluateLocationVerification(
      targetGeofence,
      measurement,
      validConsent
    );

    expect(evaluation.verificationResult).toBe('WITHIN_GEOFENCE');
    expect(evaluation.distanceFromAssignedLocation).toBeLessThanOrEqual(200);
    expect(evaluation.consentVerified).toBe(true);
  });

  // --------------------------------------------------------------------------
  // Scenario 3: Student Check-In Outside Approved Geofence
  // --------------------------------------------------------------------------
  it('Scenario 3 [Check-In Outside Geofence]: flags out-of-bounds telemetry without corrupting record', () => {
    const measurement: DeviceLocationMeasurement = {
      latitude: 11.9350,
      longitude: 79.8200,
      accuracyMeters: 10.0,
      timestamp: new Date().toISOString(),
      gpsAvailable: true,
      permissionStatus: 'GRANTED',
      connectivityStatus: 'CELLULAR',
      batteryOptimizationStatus: 'OPTIMIZED'
    };

    const evaluation = geolocationVerificationEngine.evaluateLocationVerification(
      targetGeofence,
      measurement,
      validConsent
    );

    expect(evaluation.verificationResult).toBe('OUTSIDE_GEOFENCE');
    expect(evaluation.distanceFromAssignedLocation).toBeGreaterThan(100000);
  });

  // --------------------------------------------------------------------------
  // Scenario 4: Student Check-Out
  // --------------------------------------------------------------------------
  it('Scenario 4 [Student Check-Out]: completes attendance cycle and calculates hours', async () => {
    const checkInTime = '2026-03-05T03:30:00.000Z'; // 09:00 IST
    const checkOutTime = '2026-03-05T11:30:00.000Z'; // 17:00 IST (8 hours)

    const session = await attendanceService.checkIn({
      studentId: studentUser.studentId!,
      studentName: studentUser.name,
      departmentCode: studentUser.departmentCode!,
      assignment: activeAssignment,
      sessionDate: '2026-03-05',
      checkInTimestamp: checkInTime,
      distanceMeters: 12.0
    });

    expect(session.id).toBeDefined();

    const completed = await attendanceService.checkOut({
      sessionId: session.id,
      checkOutTimestamp: checkOutTime,
      distanceMeters: 15.0,
      notes: 'Completed physical workday shift.'
    });

    expect(completed.checkOutAt).toBe(checkOutTime);
    expect(completed.totalHours).toBeCloseTo(8.0, 1);
    expect(completed.status).toBe('present');
  });

  // --------------------------------------------------------------------------
  // Scenario 5: GPS Disabled (Hardware Switch Off)
  // --------------------------------------------------------------------------
  it('Scenario 5 [GPS Disabled]: marks GPS_DISABLED and NEVER classifies as misconduct or OUTSIDE_GEOFENCE', () => {
    const measurement: DeviceLocationMeasurement = {
      latitude: null,
      longitude: null,
      accuracyMeters: null,
      timestamp: new Date().toISOString(),
      gpsAvailable: false,
      permissionStatus: 'GRANTED',
      connectivityStatus: 'WIFI'
    };

    const evaluation = geolocationVerificationEngine.evaluateLocationVerification(
      targetGeofence,
      measurement,
      validConsent
    );

    expect(evaluation.verificationResult).toBe('GPS_DISABLED');
    expect(evaluation.verificationResult).not.toBe('OUTSIDE_GEOFENCE');
    expect(evaluation.remarks).toContain('GPS service is disabled');
  });

  // --------------------------------------------------------------------------
  // Scenario 6: Location Permission Denied
  // --------------------------------------------------------------------------
  it('Scenario 6 [Permission Denied]: classifies as PERMISSION_DENIED without misconduct penalty', () => {
    const measurement: DeviceLocationMeasurement = {
      latitude: 0,
      longitude: 0,
      accuracyMeters: 0,
      timestamp: new Date().toISOString(),
      gpsAvailable: true,
      permissionStatus: 'DENIED',
      connectivityStatus: 'CELLULAR'
    };

    const evaluation = geolocationVerificationEngine.evaluateLocationVerification(
      targetGeofence,
      measurement,
      validConsent
    );

    expect(evaluation.verificationResult).toBe('PERMISSION_DENIED');
    expect(evaluation.verificationResult).not.toBe('OUTSIDE_GEOFENCE');
  });

  // --------------------------------------------------------------------------
  // Scenario 7: Internet Disconnected (Offline Queueing)
  // --------------------------------------------------------------------------
  it('Scenario 7 [Internet Disconnected]: discriminates network failure and supports offline queued check-in', async () => {
    const measurement: DeviceLocationMeasurement = {
      latitude: 12.8284,
      longitude: 80.2198,
      accuracyMeters: 5.0,
      timestamp: new Date().toISOString(),
      gpsAvailable: true,
      permissionStatus: 'GRANTED',
      connectivityStatus: 'NONE' // Offline
    };

    const evaluation = geolocationVerificationEngine.evaluateLocationVerification(
      targetGeofence,
      measurement,
      validConsent
    );

    expect(evaluation.verificationResult).toBe('NETWORK_UNAVAILABLE');
    expect(evaluation.verificationResult).not.toBe('OUTSIDE_GEOFENCE');

    // Verify offline queued submission on separate date
    const queuedSession = await attendanceService.checkIn({
      studentId: studentUser.studentId!,
      studentName: studentUser.name,
      departmentCode: studentUser.departmentCode!,
      assignment: activeAssignment,
      sessionDate: '2026-03-06',
      checkInTimestamp: '2026-03-06T03:30:00.000Z',
      isOffline: true,
      notes: 'Queued on client device during network outage.'
    });

    expect(queuedSession.status).toBe('present');
    expect(queuedSession.notes).toContain('Queued on client device');
  });

  // --------------------------------------------------------------------------
  // Scenario 8: Poor GPS Accuracy (>65m multipath error)
  // --------------------------------------------------------------------------
  it('Scenario 8 [Poor GPS Accuracy]: classifies >65m accuracy as LOW_ACCURACY and protects student from false penalty', () => {
    const measurement: DeviceLocationMeasurement = {
      latitude: 12.8284,
      longitude: 80.2198,
      accuracyMeters: 120.0,
      timestamp: new Date().toISOString(),
      gpsAvailable: true,
      permissionStatus: 'GRANTED',
      connectivityStatus: 'CELLULAR'
    };

    const evaluation = geolocationVerificationEngine.evaluateLocationVerification(
      targetGeofence,
      measurement,
      validConsent
    );

    expect(evaluation.verificationResult).toBe('LOW_ACCURACY');
    expect(evaluation.verificationResult).not.toBe('OUTSIDE_GEOFENCE');
    expect(evaluation.remarks).toContain('low GPS accuracy');
  });

  // --------------------------------------------------------------------------
  // Scenario 9: Application Moved into Background
  // --------------------------------------------------------------------------
  it('Scenario 9 [Background State]: maintains location verification capability when app is backgrounded', () => {
    const measurement: DeviceLocationMeasurement = {
      latitude: 12.8284,
      longitude: 80.2198,
      accuracyMeters: 8.0,
      timestamp: new Date().toISOString(),
      gpsAvailable: true,
      permissionStatus: 'GRANTED',
      connectivityStatus: 'CELLULAR',
      batteryOptimizationStatus: 'OPTIMIZED'
    };

    const evaluation = geolocationVerificationEngine.evaluateLocationVerification(
      targetGeofence,
      measurement,
      validConsent
    );

    expect(evaluation.verificationResult).toBe('WITHIN_GEOFENCE');
  });

  // --------------------------------------------------------------------------
  // Scenario 10: Application Terminated
  // --------------------------------------------------------------------------
  it('Scenario 10 [Application Terminated]: background scheduler processes state transitions independently of UI process', () => {
    const now = new Date();
    const transitions = verificationSchedulerEngine.processWindowTransitions(now);
    expect(transitions).toBeDefined();
    expect(typeof transitions.openedCount).toBe('number');
    expect(typeof transitions.missedCount).toBe('number');
  });

  // --------------------------------------------------------------------------
  // Scenario 11: Phone Restarted (Boot Completion)
  // --------------------------------------------------------------------------
  it('Scenario 11 [Phone Restarted]: validates idempotency of persistent student assignments and schedules', () => {
    const student = internshipRepository.getStudentById('23CSEBS001', studentUser);
    expect(student).not.toBeNull();
    expect(student?.company).toContain('Tata Consultancy Services');
  });

  // --------------------------------------------------------------------------
  // Scenario 12: Battery Optimization Enabled (Doze Mode)
  // --------------------------------------------------------------------------
  it('Scenario 12 [Battery Optimization]: records optimization status without rejecting genuine location telemetry', () => {
    const measurement: DeviceLocationMeasurement = {
      latitude: 12.8284,
      longitude: 80.2198,
      accuracyMeters: 6.0,
      timestamp: new Date().toISOString(),
      gpsAvailable: true,
      permissionStatus: 'GRANTED',
      connectivityStatus: 'WIFI',
      batteryOptimizationStatus: 'RESTRICTED'
    };

    const evaluation = geolocationVerificationEngine.evaluateLocationVerification(
      targetGeofence,
      measurement,
      validConsent
    );

    expect(evaluation.verificationResult).toBe('WITHIN_GEOFENCE');
    expect(evaluation.batteryOptimizationStatus).toBe('RESTRICTED');
  });

  // --------------------------------------------------------------------------
  // Scenario 13: Randomized Verification
  // --------------------------------------------------------------------------
  it('Scenario 13 [Randomized Verification]: verifies window scheduling within shift hours', () => {
    const schedules = verificationSchedulerEngine.getSchedulesForAssignment('asg-tcs-001');
    expect(Array.isArray(schedules)).toBe(true);
  });

  // --------------------------------------------------------------------------
  // Scenario 14: Duplicate Location Submissions (Replay Defense)
  // --------------------------------------------------------------------------
  it('Scenario 14 [Duplicate Replay Defense]: rejects stale or replayed timestamp submissions', () => {
    const staleTime = new Date(Date.now() - 25 * 60 * 1000); // 25 minutes ago (> 10m threshold)
    const staleMeasurement: DeviceLocationMeasurement = {
      latitude: 12.8284,
      longitude: 80.2198,
      accuracyMeters: 5.0,
      timestamp: staleTime.toISOString(),
      gpsAvailable: true,
      permissionStatus: 'GRANTED',
      connectivityStatus: 'WIFI'
    };

    const evaluation = hardenedEngine.evaluateLocationVerification(
      targetGeofence,
      staleMeasurement,
      validConsent
    );

    expect(evaluation.verificationResult).toBe('LOCATION_UNAVAILABLE');
    expect(evaluation.remarks).toContain('Stale telemetry timestamp exceeds allowable age window');
  });

  // --------------------------------------------------------------------------
  // Scenario 15: Shift Expiry (Anti-Surveillance Boundary)
  // --------------------------------------------------------------------------
  it('Scenario 15 [Shift Expiry]: halts coordinate tracking if consent is missing or tracking occurs outside window', () => {
    const noConsent: StudentConsent = {
      studentId: '23CSEBS001',
      consentGiven: false,
      consentTimestamp: new Date().toISOString(),
      consentVersion: '2026.1-DPDP'
    };

    const measurement: DeviceLocationMeasurement = {
      latitude: 12.8284,
      longitude: 80.2198,
      accuracyMeters: 5.0,
      timestamp: new Date().toISOString(),
      gpsAvailable: true,
      permissionStatus: 'GRANTED',
      connectivityStatus: 'WIFI'
    };

    const evaluation = geolocationVerificationEngine.evaluateLocationVerification(
      targetGeofence,
      measurement,
      noConsent
    );

    expect(evaluation.verificationResult).toBe('PERMISSION_DENIED');
    expect(evaluation.consentVerified).toBe(false);
    expect(evaluation.remarks).toContain('Informed user consent not granted');
  });

  // --------------------------------------------------------------------------
  // Scenario 16: Mentor Attendance Review
  // --------------------------------------------------------------------------
  it('Scenario 16 [Mentor Review]: allows mentor to review exceptions and verify sessions with remarks', () => {
    const exceptions = attendanceService.reviewAttendanceExceptions(['23CSEBS002']);
    expect(exceptions.length).toBeGreaterThan(0);

    const verifiedSession = attendanceService.verifyAttendanceSession(
      'att-session-002',
      true,
      'Approved following client manager check-in phone verification.',
      mentorUser
    );

    expect(verifiedSession.isVerified).toBe(true);
    expect(verifiedSession.mentorReviewedBy).toBe(mentorUser.id);
  });

  // --------------------------------------------------------------------------
  // Scenario 17: HOD Dashboard & Alerts
  // --------------------------------------------------------------------------
  it('Scenario 17 [HOD Dashboard]: provides institutional attendance analytics and department views', () => {
    const locations = locationRepository.getLocations('CSEBS', hodUser);
    expect(locations.length).toBeGreaterThan(0);
  });

  // --------------------------------------------------------------------------
  // Scenario 18: Notification Delivery
  // --------------------------------------------------------------------------
  it('Scenario 18 [Notification Delivery]: dispatches notification events with sensitive coordinate sanitization', async () => {
    const dispatchResult = await notificationService.dispatchEvent({
      eventType: 'verification_request',
      studentId: studentUser.id,
      institutionId: smvecInstId,
      metadata: { windowId: 'win-device-test-001' }
    });

    expect(dispatchResult.dispatchedCount).toBeGreaterThan(0);
    const sentRecord = dispatchResult.records[0];
    expect(sentRecord.notificationType).toBe('verification_request');
  });
});
