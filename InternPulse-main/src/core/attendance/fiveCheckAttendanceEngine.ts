/**
 * Phase 42 Authoritative 5-Check Randomized Geofence Attendance Engine
 * Sri Manakula Vinayagar Engineering College (SMVEC)
 *
 * Single authoritative attendance calculation & verification engine for Web,
 * backed by Supabase RPCs when connected and deterministic server-equivalent
 * verification rules for offline/local/test execution.
 */

import { getSupabaseClient } from '../../lib/supabase';
import { AuthUser } from '../auth/authUser';
import { AuthorizationPolicy, ForbiddenException } from '../auth/rbac/authorizationPolicy';
import { auditLogService } from '../audit/auditLogService';
import { calculateHaversineDistance } from '../geolocation/geospatialCalculator';
import { locationRepository, SMVMCH_PERMANENT_GEOFENCE_ID } from '../repository/locationRepository';

export const CANONICAL_SMVMCH_LAT = 11.9213856;
export const CANONICAL_SMVMCH_LNG = 79.6282350;
export const CANONICAL_SMVMCH_ID = SMVMCH_PERMANENT_GEOFENCE_ID; // 'loc-smvmch-permanent-001'
export const CANONICAL_SMVMCH_MAPS_URL = 'https://maps.app.goo.gl/mscJ9XW8PCtCVoFj7';

export const MSG_INSIDE_ZONE = 'You are inside the institutional attendance zone.';
export const MSG_OUTSIDE_ZONE = 'You are currently outside the institutional attendance zone.';

export type CheckResultState =
  | 'WITHIN_GEOFENCE'
  | 'OUTSIDE_GEOFENCE'
  | 'LOCATION_UNAVAILABLE'
  | 'PERMISSION_DENIED';

export type CheckLifecycleStatus = 'SCHEDULED' | 'WAITING' | 'VERIFIED' | 'TECHNICAL_FAILURE';

export type SessionAttendanceStatus = 'IN_PROGRESS' | 'PRESENT' | 'ABSENT' | 'PENDING_REVIEW';

export interface RandomizedCheckItem {
  id: string;
  studentId: string;
  assignmentId: string;
  targetDate: string;
  checkIndex: number; // 1..5
  /** Hidden from student-facing views while SCHEDULED */
  windowStart: string | null;
  /** Hidden from student-facing views while SCHEDULED */
  windowEnd: string | null;
  status: CheckLifecycleStatus;
  resultState: CheckResultState | null;
  distanceMeters: number | null;
  geofenceRadiusMeters: number;
  completedAt: string | null;
  failureReason: string | null;
  submissionNonce?: string | null;
}

export interface FiveCheckSessionProgress {
  studentId: string;
  targetDate: string;
  totalChecks: number;
  completedChecks: number;
  insideCount: number;
  outsideCount: number;
  technicalFailureCount: number;
  attendanceStatus: SessionAttendanceStatus;
  checks: RandomizedCheckItem[];
  lastReviewReason?: string;
  reviewedBy?: string;
  reviewedAt?: string;
}

export interface GeofenceVerificationInput {
  latitude: number | null;
  longitude: number | null;
  accuracyMeters?: number | null;
  timestamp: string | Date;
  gpsAvailable: boolean;
  permissionGranted: boolean;
  isMockLocation?: boolean;
  connectivityStatus?: 'WIFI' | 'CELLULAR' | 'OFFLINE';
  failureReason?: string;
  nonce?: string;
  /** Optional tampered coordinates from untrusted client — always ignored in favor of canonical SMVMCH */
  clientSuppliedTargetLat?: number;
  clientSuppliedTargetLng?: number;
}

export interface GeofenceVerificationOutput {
  geofenceId: string;
  canonicalLatitude: number;
  canonicalLongitude: number;
  geofenceRadiusMeters: number;
  distanceMeters: number | null;
  resultState: CheckResultState;
  message: string;
  isTechnicalFailure: boolean;
  timestamp: string;
}

const STORAGE_KEY = 'internpulse_phase42_five_checks_v1';

export class FiveCheckAttendanceEngine {
  private sessions = new Map<string, FiveCheckSessionProgress>();
  private usedNonces = new Set<string>();
  private listeners = new Set<() => void>();

  constructor() {
    this.loadFromStorage();
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    this.listeners.forEach((fn) => fn());
  }

  public reset(): void {
    this.sessions.clear();
    this.usedNonces.clear();
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(STORAGE_KEY);
    }
    this.notify();
  }

  private sessionKey(studentId: string, targetDate: string): string {
    return `${studentId.trim().toLowerCase()}::${targetDate}`;
  }

  private loadFromStorage(): void {
    try {
      if (typeof localStorage === 'undefined') return;
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Record<string, FiveCheckSessionProgress>;
      Object.entries(parsed).forEach(([k, v]) => this.sessions.set(k, v));
    } catch {
      // ignore storage errors
    }
  }

  private saveToStorage(): void {
    try {
      if (typeof localStorage === 'undefined') return;
      const obj: Record<string, FiveCheckSessionProgress> = {};
      this.sessions.forEach((v, k) => {
        obj[k] = v;
      });
      localStorage.setItem(STORAGE_KEY, JSON.stringify(obj));
    } catch {
      // ignore storage errors
    }
  }

  /**
   * Returns the canonical SMVMCH institutional geofence configuration.
   */
  public getCanonicalGeofence() {
    const loc = locationRepository.getPermanentInstitutionalGeofence();
    return {
      id: CANONICAL_SMVMCH_ID,
      locationName: loc?.locationName || 'Sri Manakula Vinayagar Medical College and Hospital (SMVMCH)',
      latitude: CANONICAL_SMVMCH_LAT,
      longitude: CANONICAL_SMVMCH_LNG,
      geofenceRadiusMeters: loc?.geofenceRadiusMeters ?? 150,
      mapsUrl: CANONICAL_SMVMCH_MAPS_URL,
      monitoringStartTime: loc?.monitoringStartTime || '08:00',
      monitoringEndTime: loc?.monitoringEndTime || '18:00',
      isPermanentInstitutional: true,
      isLocked: true,
    };
  }

  /**
   * Evaluates a device location against the canonical SMVMCH geofence (ignores any client-supplied target coords).
   */
  public verifyStudentLocation(
    input: GeofenceVerificationInput,
    now: Date = new Date()
  ): GeofenceVerificationOutput {
    const geofence = this.getCanonicalGeofence();
    const ts = input.timestamp instanceof Date ? input.timestamp : new Date(input.timestamp);
    const tsIso = isNaN(ts.getTime()) ? now.toISOString() : ts.toISOString();

    if (isNaN(ts.getTime())) {
      return {
        geofenceId: geofence.id,
        canonicalLatitude: CANONICAL_SMVMCH_LAT,
        canonicalLongitude: CANONICAL_SMVMCH_LNG,
        geofenceRadiusMeters: geofence.geofenceRadiusMeters,
        distanceMeters: null,
        resultState: 'LOCATION_UNAVAILABLE',
        message: 'Invalid GPS timestamp payload.',
        isTechnicalFailure: true,
        timestamp: now.toISOString(),
      };
    }

    const ageMs = now.getTime() - ts.getTime();
    if (ageMs < -60_000) {
      return {
        geofenceId: geofence.id,
        canonicalLatitude: CANONICAL_SMVMCH_LAT,
        canonicalLongitude: CANONICAL_SMVMCH_LNG,
        geofenceRadiusMeters: geofence.geofenceRadiusMeters,
        distanceMeters: null,
        resultState: 'LOCATION_UNAVAILABLE',
        message: 'Future-dated GPS timestamp rejected.',
        isTechnicalFailure: true,
        timestamp: tsIso,
      };
    }

    if (ageMs > 10 * 60_000) {
      return {
        geofenceId: geofence.id,
        canonicalLatitude: CANONICAL_SMVMCH_LAT,
        canonicalLongitude: CANONICAL_SMVMCH_LNG,
        geofenceRadiusMeters: geofence.geofenceRadiusMeters,
        distanceMeters: null,
        resultState: 'LOCATION_UNAVAILABLE',
        message: 'Stale GPS location rejected (exceeded 10-minute freshness window).',
        isTechnicalFailure: true,
        timestamp: tsIso,
      };
    }

    if (input.isMockLocation) {
      return {
        geofenceId: geofence.id,
        canonicalLatitude: CANONICAL_SMVMCH_LAT,
        canonicalLongitude: CANONICAL_SMVMCH_LNG,
        geofenceRadiusMeters: geofence.geofenceRadiusMeters,
        distanceMeters: null,
        resultState: 'LOCATION_UNAVAILABLE',
        message: 'Mock location provider detected. Physical GPS required.',
        isTechnicalFailure: true,
        timestamp: tsIso,
      };
    }

    if (!input.permissionGranted) {
      return {
        geofenceId: geofence.id,
        canonicalLatitude: CANONICAL_SMVMCH_LAT,
        canonicalLongitude: CANONICAL_SMVMCH_LNG,
        geofenceRadiusMeters: geofence.geofenceRadiusMeters,
        distanceMeters: null,
        resultState: 'PERMISSION_DENIED',
        message: input.failureReason || 'Location permission denied. Please enable GPS permission and retry.',
        isTechnicalFailure: true,
        timestamp: tsIso,
      };
    }

    if (
      !input.gpsAvailable ||
      input.latitude === null ||
      input.longitude === null ||
      !Number.isFinite(input.latitude) ||
      !Number.isFinite(input.longitude) ||
      input.latitude < -90 ||
      input.latitude > 90 ||
      input.longitude < -180 ||
      input.longitude > 180
    ) {
      return {
        geofenceId: geofence.id,
        canonicalLatitude: CANONICAL_SMVMCH_LAT,
        canonicalLongitude: CANONICAL_SMVMCH_LNG,
        geofenceRadiusMeters: geofence.geofenceRadiusMeters,
        distanceMeters: null,
        resultState: 'LOCATION_UNAVAILABLE',
        message: input.failureReason || 'GPS location unavailable or invalid coordinates.',
        isTechnicalFailure: true,
        timestamp: tsIso,
      };
    }

    // Always calculate against canonical SMVMCH coordinates (never trust clientSuppliedTargetLat/Lng)
    const distance = calculateHaversineDistance(
      CANONICAL_SMVMCH_LAT,
      CANONICAL_SMVMCH_LNG,
      input.latitude,
      input.longitude
    );

    const isInside = distance <= geofence.geofenceRadiusMeters;
    return {
      geofenceId: geofence.id,
      canonicalLatitude: CANONICAL_SMVMCH_LAT,
      canonicalLongitude: CANONICAL_SMVMCH_LNG,
      geofenceRadiusMeters: geofence.geofenceRadiusMeters,
      distanceMeters: Math.round(distance * 100) / 100,
      resultState: isInside ? 'WITHIN_GEOFENCE' : 'OUTSIDE_GEOFENCE',
      message: isInside ? MSG_INSIDE_ZONE : MSG_OUTSIDE_ZONE,
      isTechnicalFailure: false,
      timestamp: tsIso,
    };
  }

  /**
   * Generates exactly 5 non-overlapping randomized checks for a student's session (idempotent).
   */
  public getOrCreateDailySchedule(
    studentId: string,
    assignmentId: string,
    targetDate: string = new Date().toISOString().slice(0, 10),
    caller?: AuthUser,
    sessionStartHour = 9,
    sessionEndHour = 17
  ): FiveCheckSessionProgress {
    if (caller && caller.role === 'student') {
      const callerSid = (caller.studentId || caller.id).trim().toLowerCase();
      if (callerSid !== studentId.trim().toLowerCase() && caller.id.trim().toLowerCase() !== studentId.trim().toLowerCase()) {
        throw new ForbiddenException('Students cannot generate or access another student schedule.');
      }
    }

    const key = this.sessionKey(studentId, targetDate);
    const existing = this.sessions.get(key);
    if (existing && existing.checks.length === 5) {
      return this.recalculateProgress(existing);
    }

    const geofence = this.getCanonicalGeofence();
    const totalMinutes = Math.max(150, (sessionEndHour - sessionStartHour) * 60);
    const stratumMinutes = Math.floor(totalMinutes / 5);
    const windowDuration = 15;
    const checks: RandomizedCheckItem[] = [];

    for (let i = 1; i <= 5; i++) {
      const randBytes = new Uint32Array(1);
      if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
        crypto.getRandomValues(randBytes);
      } else {
        randBytes[0] = Math.floor(Math.random() * 0xffffffff);
      }
      const maxOffset = Math.max(1, stratumMinutes - windowDuration);
      const offsetWithinStratum = randBytes[0] % maxOffset;
      const startTotalMins = sessionStartHour * 60 + (i - 1) * stratumMinutes + offsetWithinStratum;
      const startH = Math.floor(startTotalMins / 60);
      const startM = startTotalMins % 60;
      const endTotalMins = startTotalMins + windowDuration;
      const endH = Math.floor(endTotalMins / 60);
      const endM = endTotalMins % 60;

      const pad = (n: number) => n.toString().padStart(2, '0');
      const windowStart = `${targetDate}T${pad(startH)}:${pad(startM)}:00.000Z`;
      const windowEnd = `${targetDate}T${pad(endH)}:${pad(endM)}:00.000Z`;

      checks.push({
        id: `chk-${studentId.trim().toLowerCase()}-${targetDate}-${i}`,
        studentId,
        assignmentId,
        targetDate,
        checkIndex: i,
        windowStart,
        windowEnd,
        status: i === 1 ? 'WAITING' : 'SCHEDULED',
        resultState: null,
        distanceMeters: null,
        geofenceRadiusMeters: geofence.geofenceRadiusMeters,
        completedAt: null,
        failureReason: null,
      });
    }

    const session: FiveCheckSessionProgress = {
      studentId,
      targetDate,
      totalChecks: 5,
      completedChecks: 0,
      insideCount: 0,
      outsideCount: 0,
      technicalFailureCount: 0,
      attendanceStatus: 'IN_PROGRESS',
      checks,
    };

    this.sessions.set(key, session);
    this.saveToStorage();
    this.notify();
    return session;
  }

  /**
   * Student-safe view: hides future scheduled check times so students cannot predict them.
   */
  public getStudentVisibleProgress(
    studentId: string,
    targetDate: string = new Date().toISOString().slice(0, 10),
    caller?: AuthUser
  ): FiveCheckSessionProgress {
    const session = this.getOrCreateDailySchedule(studentId, `assign-${studentId}`, targetDate, caller);
    return {
      ...session,
      checks: session.checks.map((c) => ({
        ...c,
        windowStart: c.status === 'SCHEDULED' ? null : c.windowStart,
        windowEnd: c.status === 'SCHEDULED' ? null : c.windowEnd,
      })),
    };
  }

  /**
   * Mentor/HOD inspection view (enforces RBAC; never exposes raw manipulation).
   */
  public getSupervisorInspectionProgress(
    studentId: string,
    targetDate: string = new Date().toISOString().slice(0, 10),
    caller?: AuthUser
  ): FiveCheckSessionProgress {
    if (caller) {
      AuthorizationPolicy.validateIdentity(caller);
      if (caller.role === 'student') {
        throw new ForbiddenException('Students cannot access supervisor inspection views.');
      }
    }
    return this.getOrCreateDailySchedule(studentId, `assign-${studentId}`, targetDate);
  }

  /**
   * Submits a check result, enforcing anti-replay, anti-stale, idempotency, and Module 4.4 rules.
   */
  public async submitCheckResult(
    studentId: string,
    checkId: string,
    input: GeofenceVerificationInput,
    targetDate: string = new Date().toISOString().slice(0, 10),
    caller?: AuthUser,
    now: Date = new Date()
  ): Promise<{ check: RandomizedCheckItem; verification: GeofenceVerificationOutput; progress: FiveCheckSessionProgress }> {
    if (caller) {
      AuthorizationPolicy.validateIdentity(caller);
      if (caller.role !== 'student') {
        throw new ForbiddenException('Only the authenticated student can submit their own location check.');
      }
      const callerSid = (caller.studentId || caller.id).trim().toLowerCase();
      if (callerSid !== studentId.trim().toLowerCase() && caller.id.trim().toLowerCase() !== studentId.trim().toLowerCase()) {
        throw new ForbiddenException('Cannot submit location check for another student.');
      }
    }

    if (input.nonce) {
      if (this.usedNonces.has(input.nonce)) {
        throw new Error('REPLAY_REJECTED: Duplicate submission nonce detected.');
      }
      this.usedNonces.add(input.nonce);
    }

    const session = this.getOrCreateDailySchedule(studentId, `assign-${studentId}`, targetDate);
    const idx = session.checks.findIndex((c) => c.id === checkId);
    if (idx === -1) {
      throw new Error('NOT_FOUND: Scheduled verification check not found.');
    }

    const existingCheck = session.checks[idx];
    if (existingCheck.resultState !== null && existingCheck.completedAt !== null) {
      throw new Error('DUPLICATE_SUBMISSION_REJECTED: Check is already finalized and cannot be modified.');
    }

    const verification = this.verifyStudentLocation(input, now);

    // Also attempt authoritative Supabase RPC if connected & UUID-backed
    const client = getSupabaseClient();
    if (client && /^[0-9a-f-]{36}$/i.test(checkId)) {
      try {
        await client.rpc('submit_geofence_check_result', {
          p_schedule_id: checkId,
          p_captured_latitude: input.latitude,
          p_captured_longitude: input.longitude,
          p_accuracy_meters: input.accuracyMeters ?? null,
          p_timestamp: verification.timestamp,
          p_gps_available: input.gpsAvailable,
          p_permission_granted: input.permissionGranted,
          p_is_mock_location: input.isMockLocation ?? false,
          p_connectivity_status: input.connectivityStatus ?? 'WIFI',
          p_failure_reason: input.failureReason ?? null,
        });
      } catch {
        // Non-fatal in offline/test mode
      }
    }

    const updatedCheck: RandomizedCheckItem = {
      ...existingCheck,
      status: verification.isTechnicalFailure ? 'TECHNICAL_FAILURE' : 'VERIFIED',
      resultState: verification.resultState,
      distanceMeters: verification.distanceMeters,
      geofenceRadiusMeters: verification.geofenceRadiusMeters,
      completedAt: now.toISOString(),
      failureReason: verification.isTechnicalFailure ? verification.message : null,
      submissionNonce: input.nonce || null,
    };

    session.checks[idx] = updatedCheck;
    // Promote next scheduled check to WAITING
    const nextScheduled = session.checks.find((c) => c.status === 'SCHEDULED');
    if (nextScheduled) {
      nextScheduled.status = 'WAITING';
    }

    const updatedProgress = this.recalculateProgress(session);
    this.sessions.set(this.sessionKey(studentId, targetDate), updatedProgress);
    this.saveToStorage();
    this.notify();

    return {
      check: updatedCheck,
      verification,
      progress: updatedProgress,
    };
  }

  /**
   * Prevents students or mentors from altering raw check results directly.
   */
  public modifyRawCheckResult(_caller: AuthUser): never {
    throw new ForbiddenException('FORBIDDEN: Raw GPS verification check results are immutable and cannot be modified.');
  }

  /**
   * Prevents students from modifying their randomized check schedule.
   */
  public modifyCheckSchedule(caller: AuthUser): never {
    if (caller.role === 'student') {
      throw new ForbiddenException('FORBIDDEN: Students cannot view or modify randomized check schedules.');
    }
    throw new ForbiddenException('FORBIDDEN: Randomized check schedules are locked once generated.');
  }

  /**
   * Authorized Mentor/HOD review for PENDING_REVIEW cases (requires reason, generates immutable audit log).
   */
  public async reviewPendingAttendance(
    studentId: string,
    targetDate: string,
    newStatus: 'PRESENT' | 'ABSENT',
    reason: string,
    caller: AuthUser
  ): Promise<FiveCheckSessionProgress> {
    AuthorizationPolicy.validateIdentity(caller);
    if (caller.role === 'student') {
      throw new ForbiddenException('Students cannot review or finalize attendance.');
    }
    if (!reason || reason.trim().length < 5) {
      throw new Error('REASON_REQUIRED: Authorized attendance review requires a reason (minimum 5 characters).');
    }

    const key = this.sessionKey(studentId, targetDate);
    const session = this.sessions.get(key) || this.getOrCreateDailySchedule(studentId, `assign-${studentId}`, targetDate);

    session.attendanceStatus = newStatus;
    session.lastReviewReason = reason.trim();
    session.reviewedBy = caller.id;
    session.reviewedAt = new Date().toISOString();

    this.sessions.set(key, session);
    this.saveToStorage();
    this.notify();

    await auditLogService.logEvent(
      caller,
      'ATTENDANCE_CORRECTION',
      'AttendanceSession',
      `${studentId}:${targetDate}`,
      {
        studentId,
        targetDate,
        newStatus,
        reason: reason.trim(),
        rawChecksPreserved: true,
      },
      'SUCCESS'
    );

    return session;
  }

  private recalculateProgress(session: FiveCheckSessionProgress): FiveCheckSessionProgress {
    let insideCount = 0;
    let outsideCount = 0;
    let technicalFailureCount = 0;

    for (const c of session.checks) {
      if (c.resultState === 'WITHIN_GEOFENCE') insideCount++;
      else if (c.resultState === 'OUTSIDE_GEOFENCE') outsideCount++;
      else if (c.resultState === 'LOCATION_UNAVAILABLE' || c.resultState === 'PERMISSION_DENIED') technicalFailureCount++;
    }

    const completedChecks = insideCount + outsideCount + technicalFailureCount;
    let attendanceStatus: SessionAttendanceStatus = 'IN_PROGRESS';

    if (outsideCount > 0) {
      attendanceStatus = 'ABSENT';
    } else if (technicalFailureCount > 0) {
      attendanceStatus = 'PENDING_REVIEW';
    } else if (session.checks.length === 5 && insideCount === 5) {
      attendanceStatus = 'PRESENT';
    }

    // Preserve manual Mentor/HOD review if already finalized from PENDING_REVIEW
    if (session.reviewedBy && session.lastReviewReason && (session.attendanceStatus === 'PRESENT' || session.attendanceStatus === 'ABSENT')) {
      attendanceStatus = session.attendanceStatus;
    }

    return {
      ...session,
      totalChecks: 5,
      completedChecks,
      insideCount,
      outsideCount,
      technicalFailureCount,
      attendanceStatus,
    };
  }
}

export const fiveCheckAttendanceEngine = new FiveCheckAttendanceEngine();
