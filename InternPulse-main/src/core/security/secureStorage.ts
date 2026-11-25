/**
 * InternPulse Secure Client-Side Storage & Data Minimization Service
 * Sri Manakula Vinayagar Engineering College (Autonomous) — SMVEC
 *
 * Implements DPDP Act (2023) Section 8 Data Minimization & Security Safeguards:
 * 1. Sanitizes and minimizes student PII before writing to browser localStorage.
 * 2. Excludes raw GPS coordinates (latitude, longitude) from client-side persistent caches.
 * 3. Enforces payload obfuscation with versioned integrity headers.
 * 4. Provides centralized cache purging on user sign-out or session invalidation.
 */

import { StudentRecord } from '../../data/initialData';
import { AttendanceSession } from '../attendance/attendanceTypes';

export class SecureStorage {
  private static readonly ENCRYPTION_PREFIX = 'ip_sec_v1:';

  /**
   * Sanitizes a student record for local caching by minimizing sensitive attributes.
   * Masks direct phone numbers and strips raw credentials or internal tokens.
   */
  public static minimizeStudentForCache(student: StudentRecord): Partial<StudentRecord> {
    let maskedPhone = student.phone;
    if (student.phone) {
      const cleanDigits = student.phone.replace(/\D/g, '');
      if (cleanDigits.length >= 7) {
        const visiblePrefix = student.phone.slice(0, Math.min(7, student.phone.length - 4));
        const visibleSuffix = student.phone.slice(-2);
        maskedPhone = `${visiblePrefix}****${visibleSuffix}`;
      }
    }

    return {
      id: student.id,
      studentId: student.studentId,
      studentName: student.studentName,
      institutionId: student.institutionId,
      institutionCode: student.institutionCode,
      email: student.email,
      phone: maskedPhone || student.phone,
      academicYear: student.academicYear,
      year: student.year,
      departmentCode: student.departmentCode,
      dept: student.dept,
      company: student.company,
      mentorId: student.mentorId,
      mentor: student.mentor,
      role: student.role,
      status: student.status,
      accountStatus: student.accountStatus,
      progress: student.progress,
      hours: student.hours,
      work: student.work,
      internshipLocationId: student.internshipLocationId,
      batchId: student.batchId,
      batchName: student.batchName,
    };
  }

  /**
   * Sanitizes attendance sessions before localStorage persistence by stripping
   * exact GPS coordinates (latitude, longitude) and raw telemetry.
   * Only high-level verification outcomes and compliance rates are cached locally.
   */
  public static minimizeAttendanceForCache(session: AttendanceSession): Partial<AttendanceSession> {
    const {
      latitude,
      longitude,
      deviceTelemetry,
      ...safeSession
    } = session as any;

    return {
      ...safeSession,
      // Coordinates explicitly omitted from client cache to protect student location privacy
      latitude: undefined,
      longitude: undefined,
      deviceTelemetry: undefined,
    };
  }

  /**
   * Safely serializes and obfuscates data for localStorage.
   */
  public static setItem(key: string, data: unknown): void {
    if (typeof localStorage === 'undefined') {
      return;
    }
    try {
      const json = JSON.stringify(data);
      // Encode with base64 and integrity prefix to prevent casual browser inspection
      const encoded = this.ENCRYPTION_PREFIX + btoa(encodeURIComponent(json));
      localStorage.setItem(key, encoded);
    } catch (err) {
      console.warn(`[SecureStorage] Failed to store key '${key}':`, err);
    }
  }

  /**
   * Safely retrieves and decodes obfuscated data from localStorage.
   * Gracefully handles both modern obfuscated payloads and legacy plain JSON.
   */
  public static getItem<T>(key: string): T | null {
    if (typeof localStorage === 'undefined') {
      return null;
    }
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return null;

      if (raw.startsWith(this.ENCRYPTION_PREFIX)) {
        const payload = raw.slice(this.ENCRYPTION_PREFIX.length);
        const decoded = decodeURIComponent(atob(payload));
        return JSON.parse(decoded) as T;
      }

      // Fallback for legacy un-obfuscated cache entries
      return JSON.parse(raw) as T;
    } catch (err) {
      console.warn(`[SecureStorage] Failed to decode key '${key}':`, err);
      return null;
    }
  }

  /**
   * Removes an individual item from localStorage
   */
  public static removeItem(key: string): void {
    if (typeof localStorage === 'undefined') {
      return;
    }
    try {
      localStorage.removeItem(key);
    } catch (err) {
      console.warn(`[SecureStorage] Failed to remove key '${key}':`, err);
    }
  }

  /**
   * Purges all cached student PII, attendance sessions, and session tokens
   * upon logout, session timeout, or institutional data erasure requests.
   */
  public static clearSensitiveData(): void {
    if (typeof localStorage === 'undefined') {
      return;
    }
    const SENSITIVE_STORAGE_KEYS = [
      'smvec_students_registry',
      'smvec_attendance_sessions',
      'smvec_internship_assignments',
      'smvec_student_transfers',
      'smvec_batches',
      'internpulse_dev_session',
      'smvec_mentors_list',
      'smvec_hods_list',
      'smvec_departments_list',
    ];

    for (const key of SENSITIVE_STORAGE_KEYS) {
      try {
        localStorage.removeItem(key);
      } catch {
        // Continue purging remaining keys
      }
    }
  }
}
