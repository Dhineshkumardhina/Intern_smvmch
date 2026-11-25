/**
 * InternPulse Data Retention & Deletion Policy Service
 * Sri Manakula Vinayagar Engineering College (Autonomous) — SMVEC
 *
 * Implements DPDP Act (2023) Section 8(7) & Section 12 Compliance:
 * 1. 30-Day Automated GPS Telemetry Purge: Exact coordinates are retained
 *    for 30 days only to allow dispute resolution, then permanently purged.
 * 2. Academic Record Preservation: Aggregate outcomes (attendance rate,
 *    compliance rate, dates) are retained as statutory academic records (Section 17 exemption).
 * 3. Right to Erasure Execution: Immediately purges exact telemetry and device tokens.
 */

import { AuthUser } from '../auth/authUser';
import { consentManager, DataErasureRecord } from './consentManager';
import { auditLogService } from '../audit/auditLogService';
import { internshipRepository } from '../repository/internshipRepository';
import { geolocationVerificationRepository } from '../geolocation/geolocationVerificationRepository';

export interface DataRetentionPolicySummary {
  rawGpsRetentionDays: number;
  academicSummaryRetentionYears: number;
  statutoryBasis: string;
  purgedFields: string[];
  retainedFields: string[];
}

export class DataRetentionService {
  private static instance: DataRetentionService;
  public static readonly DEFAULT_GPS_RETENTION_DAYS = 30;

  private constructor() {}

  public static getInstance(): DataRetentionService {
    if (!DataRetentionService.instance) {
      DataRetentionService.instance = new DataRetentionService();
    }
    return DataRetentionService.instance;
  }

  /**
   * Returns current institutional data retention policy metadata
   */
  public getRetentionPolicySummary(): DataRetentionPolicySummary {
    return {
      rawGpsRetentionDays: DataRetentionService.DEFAULT_GPS_RETENTION_DAYS,
      academicSummaryRetentionYears: 5,
      statutoryBasis:
        'DPDP Act 2023 Section 8(7) (Purpose Fulfillment) & Section 17(1) (Academic Accreditation Exemption)',
      purgedFields: ['latitude', 'longitude', 'deviceTelemetry', 'push_notification_tokens'],
      retainedFields: [
        'studentId',
        'sessionDate',
        'status',
        'complianceRate',
        'isVerified',
        'departmentCode',
        'academicYear',
      ],
    };
  }

  /**
   * Purges raw GPS coordinates older than retention threshold (default: 30 days)
   * while preserving verification outcome indicators and timestamps.
   */
  public purgeExpiredGpsTelemetry(
    sessions: Array<{
      sessionDate?: string;
      createdAt?: string | Date;
      latitude?: number | null;
      longitude?: number | null;
      [key: string]: any;
    }>,
    retentionDays: number = DataRetentionService.DEFAULT_GPS_RETENTION_DAYS
  ): { purgedCount: number; preservedCount: number } {
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - retentionDays);
    const cutoffTime = cutoffDate.getTime();

    let purgedCount = 0;
    let preservedCount = 0;

    for (const s of sessions) {
      const recordDate = s.sessionDate ? new Date(s.sessionDate) : s.createdAt ? new Date(s.createdAt) : null;
      if (recordDate && !isNaN(recordDate.getTime()) && recordDate.getTime() < cutoffTime) {
        if (s.latitude !== null && s.latitude !== undefined) {
          s.latitude = null;
          purgedCount++;
        }
        if (s.longitude !== null && s.longitude !== undefined) {
          s.longitude = null;
        }
        if (s.deviceTelemetry) {
          s.deviceTelemetry = undefined;
        }
      } else {
        preservedCount++;
      }
    }

    return { purgedCount, preservedCount };
  }

  /**
   * Executes Data Principal Right to Erasure under DPDP Act Section 12.
   * Coordinate purge across privacy engine, repositories, and administrative audit trail.
   */
  public async executeRightToErasure(
    studentId: string,
    caller: AuthUser,
    reason: string = 'Student requested personal data erasure under DPDP Section 12'
  ): Promise<DataErasureRecord> {
    // 1. Execute statutory erasure in ConsentManager
    const erasureRecord = consentManager.requestDataErasure(studentId, caller, reason);

    // 2. Scrub coordinates from active repositories
    try {
      const studentSessions = internshipRepository.getAllAttendanceSessions(caller).filter((s) => s.studentId === studentId);
      for (const sess of studentSessions) {
        (sess as any).latitude = null;
        (sess as any).longitude = null;
      }
    } catch {
      // Continue even if repository is in offline mode
    }

    // 3. Log sensitive administrative audit event
    await auditLogService.logEvent(
      caller,
      'DATA_ERASURE_REQUEST',
      'StudentRecord',
      studentId,
      {
        reason,
        erasureId: erasureRecord.id,
        categoriesPurged: erasureRecord.categoriesPurged,
      },
      'SUCCESS'
    );

    return erasureRecord;
  }
}

export const dataRetentionService = DataRetentionService.getInstance();
