import { StudentRecord } from '../../data/initialData';
import { getNeonClient, isNeonConfigured } from '../../lib/neonClient';

export type PermissionState = 'granted' | 'denied' | 'prompt';

export interface StudentPermissionReport {
  studentId: string;
  studentName: string;
  departmentCode: string;
  locationPermission: PermissionState;
  gpsEnabled: boolean;
  backgroundLocation: PermissionState;
  notificationsPermission: PermissionState;
  updatedAt: string;
}

const STORAGE_KEY = 'internpulse_student_permissions_v1';

class StudentPermissionStatusService {
  private reports: Map<string, StudentPermissionReport> = new Map();
  private listeners: Set<() => void> = new Set();

  constructor() {
    this.loadFromStorage();
  }

  private loadFromStorage(): void {
    try {
      if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        parsed.forEach((item: StudentPermissionReport) => {
          if (item?.studentId) {
            this.reports.set(item.studentId.toUpperCase(), item);
          }
        });
      }
    } catch {
      // Ignore corrupt storage
    }
  }

  private saveToStorage(): void {
    try {
      if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(this.reports.values())));
    } catch {
      // Ignore storage quota errors
    }
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    this.listeners.forEach(fn => fn());
  }

  public reportStudentPermissions(
    report: StudentPermissionReport,
    options: { syncRemote?: boolean } = { syncRemote: true }
  ): void {
    const normalized: StudentPermissionReport = {
      ...report,
      updatedAt: report.updatedAt || new Date().toISOString(),
    };
    this.reports.set(report.studentId.toUpperCase(), normalized);
    this.saveToStorage();
    this.notify();

    if (options.syncRemote !== false && isNeonConfigured) {
      const client = getNeonClient();
      if (client) {
        void Promise.resolve(
          client.rpc('report_student_connection_status', {
            p_location_granted: normalized.locationPermission === 'granted',
            p_gps_enabled: Boolean(normalized.gpsEnabled),
            p_notifications_granted: normalized.notificationsPermission === 'granted',
          })
        ).catch(() => {
          // Non-fatal in offline/local preview sessions
        });
      }
    }
  }

  public hydrateFromProfiles(profiles: any[]): void {
    if (!Array.isArray(profiles) || profiles.length === 0) return;
    let changed = false;
    for (const p of profiles) {
      const sid = (p?.student_id || p?.register_number || p?.id || '').toString().trim();
      if (!sid) continue;
      if (
        p.location_permission_granted === undefined &&
        p.gps_enabled === undefined &&
        !p.permissions_updated_at
      ) {
        continue;
      }
      const locGranted = Boolean(p.location_permission_granted);
      const gpsOn = Boolean(p.gps_enabled);
      const notifGranted = Boolean(p.notifications_permission_granted);
      this.reports.set(sid.toUpperCase(), {
        studentId: sid,
        studentName: (p.full_name || p.name || 'Student').toString(),
        departmentCode: (p.department_code || 'ALLIED').toString().toUpperCase(),
        locationPermission: locGranted ? 'granted' : 'denied',
        gpsEnabled: gpsOn,
        backgroundLocation: locGranted ? 'granted' : 'denied',
        notificationsPermission: notifGranted ? 'granted' : 'prompt',
        updatedAt: (p.permissions_updated_at || p.updated_at || new Date().toISOString()).toString(),
      });
      changed = true;
    }
    if (changed) {
      this.saveToStorage();
      this.notify();
    }
  }

  public isStudentConnected(studentId: string): boolean {
    if (!studentId) return false;
    const report = this.reports.get(studentId.trim().toUpperCase());
    if (!report) return false;
    return report.locationPermission === 'granted' && Boolean(report.gpsEnabled);
  }

  public getReport(studentId: string): StudentPermissionReport | undefined {
    return this.reports.get(studentId.toUpperCase());
  }

  public getMissingPermissionsList(report: StudentPermissionReport): string[] {
    const missing: string[] = [];
    if (report.locationPermission !== 'granted') missing.push('Location');
    if (!report.gpsEnabled) missing.push('GPS');
    if (report.backgroundLocation !== 'granted') missing.push('Background Location');
    if (report.notificationsPermission !== 'granted') missing.push('Notifications');
    return missing;
  }

  public getStudentsWithMissingPermissions(
    students: StudentRecord[]
  ): Array<{ student: StudentRecord; report: StudentPermissionReport; missing: string[] }> {
    const results: Array<{ student: StudentRecord; report: StudentPermissionReport; missing: string[] }> = [];
    for (const student of students) {
      const report = this.reports.get(student.studentId.toUpperCase());
      if (!report) continue;
      const missing = this.getMissingPermissionsList(report);
      if (missing.length > 0) {
        results.push({ student, report, missing });
      }
    }
    return results;
  }
}

export const studentPermissionStatusService = new StudentPermissionStatusService();
