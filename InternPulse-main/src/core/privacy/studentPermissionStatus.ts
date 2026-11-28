import { StudentRecord } from '../../data/initialData';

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

  public reportStudentPermissions(report: StudentPermissionReport): void {
    this.reports.set(report.studentId.toUpperCase(), {
      ...report,
      updatedAt: report.updatedAt || new Date().toISOString(),
    });
    this.saveToStorage();
    this.notify();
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
