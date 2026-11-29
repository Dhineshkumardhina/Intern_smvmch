/**
 * InternPulse Administrative Audit Logging Service
 * Sri Manakula Vinayagar Engineering College (Autonomous) — SMVEC
 *
 * Implements immutable audit logging for sensitive governance, administrative,
 * and data protection actions:
 * 1. Bulk Student Onboarding / CSV Import
 * 2. Faculty Mentor Reassignments & Transfers
 * 3. Workplace Geofence Location Boundary Modifications
 * 4. Statutory DPDP Act Section 12 Data Erasure Requests
 * 5. Report Exports (CSV / PDF / Excel)
 * 6. Manual Attendance Overrides & Dispute Adjustments
 */

import { AuthUser } from '../auth/authUser';
import { AuthorizationPolicy, ForbiddenException, UnauthorizedException } from '../auth/rbac/authorizationPolicy';
import { canonicalizeInstitutionId } from '../../data/initialData';
import { getSupabaseClient } from '../../lib/supabase';

export type SensitiveAdminAction =
  | 'STUDENT_BULK_IMPORT'
  | 'MENTOR_REASSIGNMENT'
  | 'STUDENT_TRANSFER'
  | 'GEOFENCE_LOCATION_CREATE'
  | 'GEOFENCE_LOCATION_UPDATE'
  | 'GEOFENCE_LOCATION_DELETE'
  | 'GEOFENCE_RADIUS_UPDATE'
  | 'DATA_ERASURE_REQUEST'
  | 'REPORT_EXPORT'
  | 'ATTENDANCE_OVERRIDE'
  | 'ATTENDANCE_SESSION_VERIFY'
  | 'ATTENDANCE_CORRECTION'
  | 'PARENTAL_CONSENT_RECORDED';

export interface AuditLogEntry {
  id: string;
  institutionId: string;
  timestamp: string;
  actorId: string;
  actorRole: string;
  actorName: string;
  action: SensitiveAdminAction;
  entityType: string;
  entityId: string;
  details: Record<string, unknown>;
  ipAddress?: string;
  userAgent?: string;
  status: 'SUCCESS' | 'FAILURE' | 'BLOCKED';
}

export class AuditLogService {
  private static instance: AuditLogService;
  private inMemoryLogs: AuditLogEntry[] = [];

  private constructor() {}

  public static getInstance(): AuditLogService {
    if (!AuditLogService.instance) {
      AuditLogService.instance = new AuditLogService();
    }
    return AuditLogService.instance;
  }

  /**
   * Logs a sensitive administrative or governance event.
   * Persists to Supabase public.audit_logs if available and mirrors in-memory.
   */
  public async logEvent(
    actor: AuthUser,
    action: SensitiveAdminAction,
    entityType: string,
    entityId: string,
    details: Record<string, unknown> = {},
    status: 'SUCCESS' | 'FAILURE' | 'BLOCKED' = 'SUCCESS',
    metadata?: { ipAddress?: string; userAgent?: string }
  ): Promise<AuditLogEntry> {
    const instId = canonicalizeInstitutionId(actor.institutionId || actor.college || 'inst-smvec-001');

    const entry: AuditLogEntry = {
      id: `audit-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`,
      institutionId: instId,
      timestamp: new Date().toISOString(),
      actorId: actor.id,
      actorRole: actor.role,
      actorName: actor.name,
      action,
      entityType,
      entityId,
      details,
      ipAddress: metadata?.ipAddress,
      userAgent: metadata?.userAgent,
      status,
    };

    this.inMemoryLogs.unshift(entry);

    // Sync with Supabase public.audit_logs table
    const client = getSupabaseClient();
    if (client) {
      try {
        await client.from('audit_logs').insert({
          id: entry.id,
          institution_id: entry.institutionId,
          actor_id: entry.actorId,
          action: entry.action,
          entity_type: entry.entityType,
          entity_id: entry.entityId,
          new_values: entry.details,
          ip_address: entry.ipAddress,
          user_agent: entry.userAgent,
          created_at: entry.timestamp,
        });
      } catch (err) {
        console.warn('[AuditLogService] Supabase audit log persistence note:', err);
      }
    }

    return entry;
  }

  /**
   * Retrieves audit logs with strict role and multi-tenant scoping.
   * Platform Super Admin: Can view across institutions.
   * Institution Super Admin / Admin: Can view only within their own institution.
   * HOD: Can view records pertaining to their department within their institution.
   */
  public getAuditLogs(
    caller: AuthUser,
    filter?: {
      action?: SensitiveAdminAction;
      entityType?: string;
      limit?: number;
    }
  ): AuditLogEntry[] {
    if (!caller) {
      throw new UnauthorizedException('Authentication required to inspect audit logs.');
    }

    // Role check: Only admin, super_admin, platform_super_admin, and hod can view audit logs
    if (caller.role !== 'admin' && caller.role !== 'super_admin' && caller.role !== 'platform_super_admin' && caller.role !== 'hod') {
      throw new ForbiddenException('Access denied. Audit logs are restricted to institutional administrators and department heads.');
    }

    let logs = this.inMemoryLogs;

    // Multi-tenant isolation:
    if (!AuthorizationPolicy.isPlatformAdmin(caller)) {
      const callerInst = canonicalizeInstitutionId(caller.institutionId || caller.college || 'inst-smvec-001');
      logs = logs.filter((l) => canonicalizeInstitutionId(l.institutionId) === callerInst);
    }

    // Departmental isolation for HODs
    if (caller.role === 'hod') {
      const hodDept = (caller.departmentCode || caller.dept?.split(' ')[0] || '').trim().toUpperCase();
      logs = logs.filter((l) => {
        const logDept = (l.details?.departmentCode as string)?.toUpperCase();
        return !logDept || logDept === hodDept;
      });
    }

    if (filter?.action) {
      logs = logs.filter((l) => l.action === filter.action);
    }

    if (filter?.entityType) {
      logs = logs.filter((l) => l.entityType === filter.entityType);
    }

    const limit = filter?.limit || 100;
    return logs.slice(0, limit);
  }

  /**
   * Clears in-memory audit logs (testing only)
   */
  public reset(): void {
    this.inMemoryLogs = [];
  }
}

export const auditLogService = AuditLogService.getInstance();
