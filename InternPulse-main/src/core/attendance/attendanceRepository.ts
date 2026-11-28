/**
 * Attendance Repository
 * Sri Manakula Vinayagar Engineering College (SMVEC)
 */

import { AttendanceSession, AttendanceStatus } from './attendanceTypes';
import { AttendanceService, attendanceService, CheckInRequest, CheckOutRequest } from './attendanceService';
import { getSupabaseClient } from '../../lib/supabase';
import { AuthUser } from '../auth/authUser';

export interface AttendanceQueryFilter {
  studentId?: string;
  assignmentId?: string;
  departmentCode?: string;
  targetDate?: string;
  startDate?: string;
  endDate?: string;
  status?: AttendanceStatus;
  limit?: number;
}

export class AttendanceRepository {
  private service: AttendanceService;

  constructor(service: AttendanceService = attendanceService) {
    this.service = service;
  }

  /**
   * Maps snake_case Supabase attendance_sessions rows to camelCase AttendanceSession
   */
  public mapDbRowToSession(row: Record<string, any>): AttendanceSession {
    return {
      id: row.id,
      assignmentId: row.assignment_id ?? row.assignmentId ?? '',
      institutionId: row.institution_id ?? row.institutionId,
      studentId: row.student_id ?? row.studentId ?? '',
      studentName: row.student_name ?? row.studentName ?? 'Student',
      departmentCode: row.department_code ?? row.departmentCode ?? 'ALL',
      sessionDate: row.session_date ?? row.sessionDate ?? '',
      checkInAt: row.check_in_at ?? row.checkInAt ?? null,
      checkOutAt: row.check_out_at ?? row.checkOutAt ?? null,
      scheduledStartTime: row.scheduled_start_time ?? row.scheduledStartTime ?? '09:00:00',
      scheduledEndTime: row.scheduled_end_time ?? row.scheduledEndTime ?? '18:00:00',
      totalHours: Number(row.total_hours ?? row.totalHours ?? 0),
      requiredHours: Number(row.required_hours ?? row.requiredHours ?? 8),
      status: (row.status ?? 'present') as AttendanceStatus,
      isVerified: Boolean(row.is_verified ?? row.isVerified ?? false),
      locationId: row.check_in_location_id ?? row.location_id ?? row.locationId,
      locationName: row.location_name ?? row.locationName,
      geofenceStatus: row.geofence_status ?? row.geofenceStatus ?? 'pending',
      checkInDistanceMeters: row.check_in_distance_meters ?? row.checkInDistanceMeters ?? null,
      checkOutDistanceMeters: row.check_out_distance_meters ?? row.checkOutDistanceMeters ?? null,
      complianceRate: Number(row.compliance_rate ?? row.complianceRate ?? 100),
      offlineQueued: Boolean(row.offline_queued ?? row.offlineQueued ?? false),
      clientTimestamp: row.client_timestamp ?? row.clientTimestamp,
      notes: row.notes ?? null,
      exceptionReason: row.exception_reason ?? row.exceptionReason ?? null,
      mentorReviewedAt: row.mentor_reviewed_at ?? row.mentorReviewedAt ?? null,
      mentorReviewedBy: row.mentor_reviewed_by ?? row.mentorReviewedBy ?? null,
      createdAt: row.created_at ?? row.createdAt ?? new Date().toISOString(),
      updatedAt: row.updated_at ?? row.updatedAt ?? new Date().toISOString(),
    };
  }

  public async getSessions(filter: AttendanceQueryFilter = {}): Promise<AttendanceSession[]> {
    const supabase = getSupabaseClient();
    if (supabase) {
      let query = supabase.from('attendance_sessions').select('*');

      if (filter.studentId) {
        query = query.eq('student_id', filter.studentId);
      }
      if (filter.assignmentId) {
        query = query.eq('assignment_id', filter.assignmentId);
      }
      if (filter.targetDate) {
        query = query.eq('session_date', filter.targetDate);
      }
      if (filter.status) {
        query = query.eq('status', filter.status);
      }
      if (filter.startDate) {
        query = query.gte('session_date', filter.startDate);
      }
      if (filter.endDate) {
        query = query.lte('session_date', filter.endDate);
      }

      const res = await query.order('session_date', { ascending: false }).limit(filter.limit ?? 100);
      if (res.error) {
        throw new Error(`ATTENDANCE_QUERY_FAILED: ${res.error.message}`);
      }
      return (res.data ?? []).map((row: Record<string, any>) => this.mapDbRowToSession(row));
    }

    if (filter.studentId) {
      return this.service.getAttendanceHistory(filter.studentId, filter);
    }

    return this.service.getAssignedStudentAttendance([], filter);
  }

  public async checkIn(request: CheckInRequest): Promise<AttendanceSession> {
    const session = await this.service.checkIn(request);
    const supabase = getSupabaseClient();
    if (supabase) {
      const res = await supabase.from('attendance_sessions').insert({
        id: session.id,
        institution_id: session.institutionId,
        assignment_id: session.assignmentId,
        student_id: session.studentId,
        session_date: session.sessionDate,
        check_in_at: session.checkInAt,
        check_in_location_id: session.locationId,
        status: session.status,
        is_verified: session.isVerified,
        notes: session.notes,
      });
      if (res.error) {
        throw new Error(`ATTENDANCE_CHECKIN_PERSISTENCE_FAILED: ${res.error.message}`);
      }
    }
    return session;
  }

  public async checkOut(request: CheckOutRequest): Promise<AttendanceSession> {
    const session = await this.service.checkOut(request);
    const supabase = getSupabaseClient();
    if (supabase) {
      const res = await supabase
        .from('attendance_sessions')
        .update({
          check_out_at: session.checkOutAt,
          total_hours: session.totalHours,
          status: session.status,
          updated_at: session.updatedAt,
        })
        .eq('id', session.id);
      if (res.error) {
        throw new Error(`ATTENDANCE_CHECKOUT_PERSISTENCE_FAILED: ${res.error.message}`);
      }
    }
    return session;
  }

  public async correctAttendance(
    sessionId: string,
    updates: { status?: AttendanceStatus; totalHours?: number; notes?: string },
    reason: string,
    actor: AuthUser
  ): Promise<AttendanceSession> {
    const updated = this.service.correctAttendance(sessionId, updates, reason, actor);
    const supabase = getSupabaseClient();
    if (supabase) {
      const res = await supabase
        .from('attendance_sessions')
        .update({
          status: updated.status,
          total_hours: updated.totalHours,
          notes: updated.notes,
          mentor_reviewed_at: updated.mentorReviewedAt,
          mentor_reviewed_by: updated.mentorReviewedBy,
          updated_at: updated.updatedAt,
        })
        .eq('id', sessionId);
      if (res.error) {
        throw new Error(`ATTENDANCE_CORRECTION_PERSISTENCE_FAILED: ${res.error.message}`);
      }
    }
    return updated;
  }
}

export const attendanceRepository = new AttendanceRepository();
