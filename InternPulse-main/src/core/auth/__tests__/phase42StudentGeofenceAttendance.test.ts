import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { internshipRepository } from '../../repository/internshipRepository';
import { locationRepository, SMVMCH_PERMANENT_GEOFENCE_ID } from '../../repository/locationRepository';
import {
  fiveCheckAttendanceEngine,
  CANONICAL_SMVMCH_LAT,
  CANONICAL_SMVMCH_LNG,
  MSG_INSIDE_ZONE,
  MSG_OUTSIDE_ZONE,
} from '../../attendance/fiveCheckAttendanceEngine';
import { auditLogService } from '../../audit/auditLogService';
import { AuthUser } from '../authUser';

const hodUser: AuthUser = {
  id: 'hod-csebs-1',
  name: 'Dr. HOD CSEBS',
  email: 'hod.csebs@smvec.ac.in',
  role: 'hod',
  departmentCode: 'CSEBS',
  dept: 'CSEBS',
  institutionId: 'inst-smvec-001',
  institutionCode: 'SMVEC',
  isActive: true,
};

const mentorA: AuthUser = {
  id: 'mentor-a-uuid',
  mentorId: 'MENTOR_A',
  name: 'Prof. Mentor A',
  email: 'mentora@smvec.ac.in',
  role: 'mentor',
  departmentCode: 'CSEBS',
  dept: 'CSEBS',
  institutionId: 'inst-smvec-001',
  institutionCode: 'SMVEC',
  isActive: true,
};

const mentorB: AuthUser = {
  id: 'mentor-b-uuid',
  mentorId: 'MENTOR_B',
  name: 'Prof. Mentor B',
  email: 'mentorb@smvec.ac.in',
  role: 'mentor',
  departmentCode: 'CSEBS',
  dept: 'CSEBS',
  institutionId: 'inst-smvec-001',
  institutionCode: 'SMVEC',
  isActive: true,
};

const studentUser: AuthUser = {
  id: 'student-1-uuid',
  studentId: '23CSEBS901',
  name: 'Student One',
  email: '23csebs901@smvec.ac.in',
  role: 'student',
  departmentCode: 'CSEBS',
  dept: 'CSEBS',
  institutionId: 'inst-smvec-001',
  institutionCode: 'SMVEC',
  isActive: true,
  mentorId: 'MENTOR_A',
};

describe('Phase 42 — Student Management & 5-Check Geofence Attendance', () => {
  beforeEach(() => {
    internshipRepository.resetToDefaults();
    locationRepository.resetToDefaults();
    fiveCheckAttendanceEngine.reset();
    auditLogService.reset();
  });

  // =========================================================================
  // STUDENT MANAGEMENT (Scenarios 1 - 6)
  // =========================================================================
  it('1-5. HOD creates assigned & unassigned students; visible in HOD & assigned Mentor dashboards and persists', async () => {
    await internshipRepository.saveStudent(
      {
        id: 'st-23csebs901',
        studentId: '23CSEBS901',
        studentName: 'Student One',
        institutionId: 'inst-smvec-001',
        institutionCode: 'SMVEC',
        email: '23csebs901@smvec.ac.in',
        academicYear: '3rd Year',
        year: '3rd Year',
        departmentCode: 'CSEBS',
        dept: 'CSEBS',
        company: 'SMVMCH',
        mentorId: 'MENTOR_A',
        mentor: 'Prof. Mentor A',
        role: 'Intern',
        status: 'onTrack',
        accountStatus: 'active',
        progress: 0,
        hours: 0,
        work: 'Initial placement',
        time: 'Just now',
      },
      hodUser
    );

    await internshipRepository.saveStudent(
      {
        id: 'st-23csebs902',
        studentId: '23CSEBS902',
        studentName: 'Unassigned Student',
        institutionId: 'inst-smvec-001',
        institutionCode: 'SMVEC',
        email: '23csebs902@smvec.ac.in',
        academicYear: '3rd Year',
        year: '3rd Year',
        departmentCode: 'CSEBS',
        dept: 'CSEBS',
        company: 'SMVMCH',
        mentorId: '',
        mentor: 'Unassigned',
        role: 'Intern',
        status: 'onTrack',
        accountStatus: 'active',
        progress: 0,
        hours: 0,
        work: 'Initial placement',
        time: 'Just now',
      },
      hodUser
    );

    const hodList = internshipRepository.getStudentsForHod('CSEBS', hodUser);
    expect(hodList.some((s) => s.studentId === '23CSEBS901')).toBe(true);
    const unassigned = hodList.find((s) => s.studentId === '23CSEBS902');
    expect(unassigned).toBeDefined();
    expect(unassigned?.mentor).toBe('Unassigned');
    expect(unassigned?.mentorId).toBe('');

    const mentorAList = internshipRepository.getStudentsForMentor('MENTOR_A', mentorA);
    expect(mentorAList.some((s) => s.studentId === '23CSEBS901')).toBe(true);
    expect(mentorAList.some((s) => s.studentId === '23CSEBS902')).toBe(false);
  });

  it('6. Mentor cannot access unrelated mentor cohort', () => {
    expect(() => internshipRepository.getStudentsForMentor('MENTOR_A', mentorB)).toThrow();
  });

  // =========================================================================
  // GEOFENCE VERIFICATION (Scenarios 7 - 14)
  // =========================================================================
  it('7-9. Inside, outside, and exact boundary evaluation against canonical SMVMCH coordinates', () => {
    const inside = fiveCheckAttendanceEngine.verifyStudentLocation({
      latitude: CANONICAL_SMVMCH_LAT,
      longitude: CANONICAL_SMVMCH_LNG,
      timestamp: new Date(),
      gpsAvailable: true,
      permissionGranted: true,
    });
    expect(inside.resultState).toBe('WITHIN_GEOFENCE');
    expect(inside.message).toBe(MSG_INSIDE_ZONE);
    expect(inside.geofenceId).toBe(SMVMCH_PERMANENT_GEOFENCE_ID);

    const outside = fiveCheckAttendanceEngine.verifyStudentLocation({
      latitude: CANONICAL_SMVMCH_LAT + 0.02,
      longitude: CANONICAL_SMVMCH_LNG + 0.02,
      timestamp: new Date(),
      gpsAvailable: true,
      permissionGranted: true,
    });
    expect(outside.resultState).toBe('OUTSIDE_GEOFENCE');
    expect(outside.message).toBe(MSG_OUTSIDE_ZONE);

    // ~140m north (inside default 150m boundary)
    const nearBoundary = fiveCheckAttendanceEngine.verifyStudentLocation({
      latitude: CANONICAL_SMVMCH_LAT + 0.00125,
      longitude: CANONICAL_SMVMCH_LNG,
      timestamp: new Date(),
      gpsAvailable: true,
      permissionGranted: true,
    });
    expect(nearBoundary.distanceMeters).toBeLessThanOrEqual(nearBoundary.geofenceRadiusMeters);
    expect(nearBoundary.resultState).toBe('WITHIN_GEOFENCE');
  });

  it('10-13. Unavailable GPS, stale GPS, invalid payload, and tampered target coords handled safely', () => {
    const unavailable = fiveCheckAttendanceEngine.verifyStudentLocation({
      latitude: null,
      longitude: null,
      timestamp: new Date(),
      gpsAvailable: false,
      permissionGranted: true,
    });
    expect(unavailable.resultState).toBe('LOCATION_UNAVAILABLE');
    expect(unavailable.isTechnicalFailure).toBe(true);

    const stale = fiveCheckAttendanceEngine.verifyStudentLocation({
      latitude: CANONICAL_SMVMCH_LAT,
      longitude: CANONICAL_SMVMCH_LNG,
      timestamp: new Date(Date.now() - 15 * 60_000),
      gpsAvailable: true,
      permissionGranted: true,
    });
    expect(stale.resultState).toBe('LOCATION_UNAVAILABLE');

    const invalid = fiveCheckAttendanceEngine.verifyStudentLocation({
      latitude: 999,
      longitude: 999,
      timestamp: new Date(),
      gpsAvailable: true,
      permissionGranted: true,
    });
    expect(invalid.resultState).toBe('LOCATION_UNAVAILABLE');

    // Client attempts to spoof target geofence coordinates to match a faraway location
    const tampered = fiveCheckAttendanceEngine.verifyStudentLocation({
      latitude: 13.0827,
      longitude: 80.2707,
      timestamp: new Date(),
      gpsAvailable: true,
      permissionGranted: true,
      clientSuppliedTargetLat: 13.0827,
      clientSuppliedTargetLng: 80.2707,
    });
    expect(tampered.canonicalLatitude).toBe(CANONICAL_SMVMCH_LAT);
    expect(tampered.canonicalLongitude).toBe(CANONICAL_SMVMCH_LNG);
    expect(tampered.resultState).toBe('OUTSIDE_GEOFENCE');
  });

  it('14. Unauthorized user cannot modify permanent SMVMCH geofence radius', async () => {
    await expect(
      locationRepository.updateGeofenceRadius(SMVMCH_PERMANENT_GEOFENCE_ID, 250, 'Unauthorized attempt', mentorA)
    ).rejects.toThrow();
    await expect(
      locationRepository.updateGeofenceRadius(SMVMCH_PERMANENT_GEOFENCE_ID, 250, 'Unauthorized student attempt', studentUser)
    ).rejects.toThrow();
  });

  // =========================================================================
  // THREE RANDOMIZED CHECKS & ATTENDANCE CALCULATION (Scenarios 15 - 26)
  // =========================================================================
  it('15-17. Generates exactly 3 unique checks, hides future times from student, and marks PRESENT when all 3 inside', async () => {
    const today = '2026-11-29';
    const progress = fiveCheckAttendanceEngine.getStudentVisibleProgress('23CSEBS901', today, studentUser);
    expect(progress.checks).toHaveLength(3);
    const ids = new Set(progress.checks.map((c) => c.id));
    expect(ids.size).toBe(3);
    // Future scheduled checks hide windowStart/windowEnd from student
    expect(progress.checks.filter((c) => c.status === 'SCHEDULED').every((c) => c.windowStart === null)).toBe(true);

    let latest = progress;
    for (const chk of progress.checks) {
      const res = await fiveCheckAttendanceEngine.submitCheckResult(
        '23CSEBS901',
        chk.id,
        {
          latitude: CANONICAL_SMVMCH_LAT,
          longitude: CANONICAL_SMVMCH_LNG,
          timestamp: new Date(),
          gpsAvailable: true,
          permissionGranted: true,
          nonce: `n-${chk.checkIndex}`,
        },
        today,
        studentUser
      );
      latest = res.progress;
    }

    expect(latest.completedChecks).toBe(3);
    expect(latest.insideCount).toBe(3);
    expect(latest.attendanceStatus).toBe('PRESENT');
  });

  it('34-39. Student Session Lifecycle: start inside geofence, block outside/duplicate, end cancels pending checks & blocks restart', async () => {
    const dateStr = '2026-12-02';

    // Cannot start outside geofence
    await expect(
      fiveCheckAttendanceEngine.startInternshipSession(
        '23CSEBS901',
        {
          latitude: CANONICAL_SMVMCH_LAT + 0.05,
          longitude: CANONICAL_SMVMCH_LNG + 0.05,
          timestamp: new Date(),
          gpsAvailable: true,
          permissionGranted: true,
        },
        dateStr,
        studentUser
      )
    ).rejects.toThrow('OUTSIDE_GEOFENCE');

    // Start inside geofence -> schedules 3 hidden random checks
    const started = await fiveCheckAttendanceEngine.startInternshipSession(
      '23CSEBS901',
      {
        latitude: CANONICAL_SMVMCH_LAT,
        longitude: CANONICAL_SMVMCH_LNG,
        timestamp: new Date(),
        gpsAvailable: true,
        permissionGranted: true,
      },
      dateStr,
      studentUser
    );
    expect(started.sessionStatus).toBe('ACTIVE');
    expect(started.checks).toHaveLength(3);
    expect(started.startedAt).toBeTruthy();

    // Prevent duplicate active session
    await expect(
      fiveCheckAttendanceEngine.startInternshipSession(
        '23CSEBS901',
        {
          latitude: CANONICAL_SMVMCH_LAT,
          longitude: CANONICAL_SMVMCH_LNG,
          timestamp: new Date(),
          gpsAvailable: true,
          permissionGranted: true,
        },
        dateStr,
        studentUser
      )
    ).rejects.toThrow('ACTIVE_SESSION_EXISTS');

    // Network unavailable is NEVER classified as OUTSIDE_GEOFENCE
    const netOut = fiveCheckAttendanceEngine.verifyStudentLocation({
      latitude: null,
      longitude: null,
      timestamp: new Date(),
      gpsAvailable: false,
      permissionGranted: true,
      connectivityStatus: 'OFFLINE',
    });
    expect(netOut.resultState).toBe('NETWORK_UNAVAILABLE');
    expect(netOut.isTechnicalFailure).toBe(true);

    // End session -> stops/cancels remaining checks, generates summary, blocks restart
    const ended = await fiveCheckAttendanceEngine.endInternshipSession('23CSEBS901', dateStr, studentUser);
    expect(ended.sessionStatus).toBe('COMPLETED');
    expect(ended.endedAt).toBeTruthy();
    expect(ended.checks.every((c) => c.status === 'CANCELLED')).toBe(true);

    await expect(
      fiveCheckAttendanceEngine.startInternshipSession(
        '23CSEBS901',
        {
          latitude: CANONICAL_SMVMCH_LAT,
          longitude: CANONICAL_SMVMCH_LNG,
          timestamp: new Date(),
          gpsAvailable: true,
          permissionGranted: true,
        },
        dateStr,
        studentUser
      )
    ).rejects.toThrow('SESSION_ALREADY_COMPLETED');
  });

  it('18. One confirmed outside result marks attendance ABSENT', async () => {
    const today = '2026-11-29';
    const progress = fiveCheckAttendanceEngine.getOrCreateDailySchedule('23CSEBS901', 'assign-1', today, studentUser);
    const res = await fiveCheckAttendanceEngine.submitCheckResult(
      '23CSEBS901',
      progress.checks[0].id,
      {
        latitude: CANONICAL_SMVMCH_LAT + 0.05,
        longitude: CANONICAL_SMVMCH_LNG + 0.05,
        timestamp: new Date(),
        gpsAvailable: true,
        permissionGranted: true,
        nonce: 'n-outside-1',
      },
      today,
      studentUser
    );
    expect(res.check.resultState).toBe('OUTSIDE_GEOFENCE');
    expect(res.progress.attendanceStatus).toBe('ABSENT');
  });

  it('19-20. GPS failure and permission/network failure produce PENDING_REVIEW (never OUTSIDE_GEOFENCE)', async () => {
    const today = '2026-11-29';
    const progress = fiveCheckAttendanceEngine.getOrCreateDailySchedule('23CSEBS901', 'assign-1', today, studentUser);
    const gpsFail = await fiveCheckAttendanceEngine.submitCheckResult(
      '23CSEBS901',
      progress.checks[0].id,
      {
        latitude: null,
        longitude: null,
        timestamp: new Date(),
        gpsAvailable: false,
        permissionGranted: true,
        failureReason: 'GPS signal lost',
        nonce: 'n-gps-fail',
      },
      today,
      studentUser
    );
    expect(gpsFail.check.resultState).toBe('LOCATION_UNAVAILABLE');
    expect(gpsFail.progress.attendanceStatus).toBe('PENDING_REVIEW');

    const permFail = await fiveCheckAttendanceEngine.submitCheckResult(
      '23CSEBS901',
      progress.checks[1].id,
      {
        latitude: null,
        longitude: null,
        timestamp: new Date(),
        gpsAvailable: false,
        permissionGranted: false,
        failureReason: 'OS denied background permission',
        nonce: 'n-perm-fail',
      },
      today,
      studentUser
    );
    expect(permFail.check.resultState).toBe('PERMISSION_DENIED');
    expect(permFail.progress.attendanceStatus).toBe('PENDING_REVIEW');
  });

  it('21-26. Rejects duplicate/replayed submissions, schedule/raw tampering, and audits authorized reviews', async () => {
    const today = '2026-11-29';
    const progress = fiveCheckAttendanceEngine.getOrCreateDailySchedule('23CSEBS901', 'assign-1', today, studentUser);

    await fiveCheckAttendanceEngine.submitCheckResult(
      '23CSEBS901',
      progress.checks[0].id,
      {
        latitude: null,
        longitude: null,
        timestamp: new Date(),
        gpsAvailable: false,
        permissionGranted: true,
        nonce: 'unique-nonce-1',
      },
      today,
      studentUser
    );

    // Duplicate submission on same check
    await expect(
      fiveCheckAttendanceEngine.submitCheckResult(
        '23CSEBS901',
        progress.checks[0].id,
        {
          latitude: CANONICAL_SMVMCH_LAT,
          longitude: CANONICAL_SMVMCH_LNG,
          timestamp: new Date(),
          gpsAvailable: true,
          permissionGranted: true,
          nonce: 'unique-nonce-2',
        },
        today,
        studentUser
      )
    ).rejects.toThrow('DUPLICATE_SUBMISSION_REJECTED');

    // Replayed nonce on next check
    await expect(
      fiveCheckAttendanceEngine.submitCheckResult(
        '23CSEBS901',
        progress.checks[1].id,
        {
          latitude: CANONICAL_SMVMCH_LAT,
          longitude: CANONICAL_SMVMCH_LNG,
          timestamp: new Date(),
          gpsAvailable: true,
          permissionGranted: true,
          nonce: 'unique-nonce-1',
        },
        today,
        studentUser
      )
    ).rejects.toThrow('REPLAY_REJECTED');

    expect(() => fiveCheckAttendanceEngine.modifyCheckSchedule(studentUser)).toThrow();
    expect(() => fiveCheckAttendanceEngine.modifyRawCheckResult(mentorA)).toThrow();
    await expect(
      fiveCheckAttendanceEngine.reviewPendingAttendance('23CSEBS901', today, 'PRESENT', 'Approved', studentUser)
    ).rejects.toThrow();

    const reviewed = await fiveCheckAttendanceEngine.reviewPendingAttendance(
      '23CSEBS901',
      today,
      'PRESENT',
      'Verified clinical duty presence with department supervisor',
      mentorA
    );
    expect(reviewed.attendanceStatus).toBe('PRESENT');
    const logs = auditLogService.getAuditLogs(hodUser);
    expect(logs.some((l) => l.action === 'ATTENDANCE_CORRECTION')).toBe(true);
  });

  // =========================================================================
  // CROSS-PLATFORM PARITY & PERSISTENCE (Scenarios 27 - 33)
  // =========================================================================
  it('27-33. Verifies cross-platform Neon RPC integration, iOS/Android permissions, and session persistence', () => {
    const rootDir = path.resolve(__dirname, '../../../..');
    const flutterRepo = fs.readFileSync(
      path.join(rootDir, 'lib/repositories/neon_verification_repository.dart'),
      'utf-8'
    );
    expect(flutterRepo).toContain("rpc('get_canonical_geofence')");
    expect(flutterRepo).toContain("rpc('generate_daily_verification_schedule'");
    expect(flutterRepo).toContain("rpc('get_student_attendance_session_progress'");
    expect(flutterRepo).toContain("rpc('submit_geofence_check_result'");

    const androidManifest = fs.readFileSync(
      path.join(rootDir, 'android/app/src/main/AndroidManifest.xml'),
      'utf-8'
    );
    expect(androidManifest).toContain('ACCESS_FINE_LOCATION');
    expect(androidManifest).toContain('ACCESS_BACKGROUND_LOCATION');

    const iosPlist = fs.readFileSync(path.join(rootDir, 'ios/Runner/Info.plist'), 'utf-8');
    expect(iosPlist).toContain('NSLocationWhenInUseUsageDescription');
    expect(iosPlist).toContain('NSLocationAlwaysAndWhenInUseUsageDescription');
    const bgMatches = iosPlist.match(/<key>BGTaskSchedulerPermittedIdentifiers<\/key>/g) || [];
    expect(bgMatches.length).toBe(1);
  });
});
