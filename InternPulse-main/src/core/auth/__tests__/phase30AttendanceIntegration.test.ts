import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { AttendanceRepository } from '../../attendance/attendanceRepository';
import { AttendanceService } from '../../attendance/attendanceService';
import { setCustomSupabaseClient } from '../../../lib/supabase';
import { AuthUser } from '../authUser';

describe('Phase 30: Attendance Repository & Audit Integration', () => {
  let service: AttendanceService;
  let repo: AttendanceRepository;

  const mentor: AuthUser = {
    id: 'mentor-p30-01',
    name: 'Dr. Mentor P30',
    email: 'mentor@smvmch.ac.in',
    role: 'mentor',
    college: 'SMVMCH',
    institutionId: 'a0000000-0000-0000-0000-000000000002',
    isActive: true,
  };

  const student: AuthUser = {
    id: 'student-p30-01',
    name: 'Student P30',
    email: 'student@smvmch.ac.in',
    role: 'student',
    college: 'SMVMCH',
    institutionId: 'a0000000-0000-0000-0000-000000000002',
    isActive: true,
  };

  const sampleAssignment = {
    assignmentId: 'assign-1',
    studentId: student.id,
    institutionId: 'a0000000-0000-0000-0000-000000000002',
    locationId: 'c0000000-0000-0000-0000-000000000000',
    locationName: 'SMVMCH',
    departmentCode: 'ALL',
    assignmentStatus: 'active' as const,
    startDate: '2026-01-01',
    endDate: '2026-12-31',
    monitoringStartTime: '08:00:00',
    monitoringEndTime: '18:00:00',
    geofenceRadiusMeters: 150,
    requiredDailyHours: 8,
  };

  beforeEach(() => {
    setCustomSupabaseClient(null);
    service = new AttendanceService();
    repo = new AttendanceRepository(service);
  });

  afterEach(() => {
    setCustomSupabaseClient(null);
  });

  it('maps snake_case Supabase attendance_sessions rows to camelCase AttendanceSession', () => {
    const mapped = repo.mapDbRowToSession({
      id: 'att-1',
      assignment_id: 'assign-1',
      institution_id: 'a0000000-0000-0000-0000-000000000002',
      student_id: 'student-p30-01',
      session_date: '2026-11-28',
      check_in_at: '2026-11-28T03:30:00Z',
      check_out_at: '2026-11-28T11:30:00Z',
      total_hours: 8.0,
      required_hours: 8.0,
      status: 'present',
      is_verified: true,
    });

    expect(mapped.id).toBe('att-1');
    expect(mapped.assignmentId).toBe('assign-1');
    expect(mapped.studentId).toBe('student-p30-01');
    expect(mapped.sessionDate).toBe('2026-11-28');
    expect(mapped.totalHours).toBe(8.0);
    expect(mapped.isVerified).toBe(true);
  });

  it('enforces RBAC and mandatory reason for attendance corrections', async () => {
    const session = await repo.checkIn({
      assignment: sampleAssignment,
      studentId: student.id,
      studentName: student.name,
      departmentCode: 'ALL',
      sessionDate: '2026-11-28',
      checkInTimestamp: '2026-11-28T03:30:00Z',
      latitude: 11.9213856,
      longitude: 79.6282350,
      distanceMeters: 10,
    });

    expect(() =>
      service.correctAttendance(session.id, { status: 'present' }, 'Valid reason', student)
    ).toThrow(/Access denied/);

    expect(() =>
      service.correctAttendance(session.id, { status: 'present' }, 'ok', mentor)
    ).toThrow('CORRECTION_REASON_REQUIRED');

    const corrected = await repo.correctAttendance(
      session.id,
      { status: 'present', totalHours: 8 },
      'Verified clinical shift logbook',
      mentor
    );
    expect(corrected.status).toBe('present');
    expect(corrected.totalHours).toBe(8);
    expect(corrected.notes).toContain('Verified clinical shift logbook');
  });

  it('throws on Supabase persistence failure instead of silently succeeding', async () => {
    const failingClient = {
      from: () => ({
        insert: async () => ({ error: { message: 'RLS_DENIED' } }),
      }),
    } as any;

    setCustomSupabaseClient(failingClient);

    await expect(
      repo.checkIn({
        assignment: sampleAssignment,
        studentId: student.id,
        studentName: student.name,
        departmentCode: 'ALL',
        sessionDate: '2026-11-28',
        checkInTimestamp: '2026-11-28T03:30:00Z',
        latitude: 11.9213856,
        longitude: 79.6282350,
        distanceMeters: 10,
      })
    ).rejects.toThrow('ATTENDANCE_CHECKIN_PERSISTENCE_FAILED');
  });
});
