/**
 * Phase 42 Authoritative 5-Check Randomized Geofence Attendance Engine
 * Sri Manakula Vinayagar Engineering College (SMVEC)
 *
 * Single authoritative attendance calculation & verification engine for Web,
 * backed by Supabase RPCs when connected and deterministic server-equivalent
 * verification rules for offline/local/test execution.
 */

import { getNeonClient } from '../../lib/neonClient';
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
  | 'PERMISSION_DENIED'
  | 'NETWORK_UNAVAILABLE'
  | 'MISSED';

export type CheckLifecycleStatus =
  | 'SCHEDULED'
  | 'OPEN'
  | 'WAITING'
  | 'VERIFIED'
  | 'TECHNICAL_FAILURE'
  | 'LOCATION_UNAVAILABLE'
  | 'MISSED'
  | 'CANCELLED';

export type SessionLifecycleStatus = 'NOT_STARTED' | 'ACTIVE' | 'COMPLETED';

export type SessionAttendanceStatus =
  | 'NOT_STARTED'
  | 'IN_PROGRESS'
  | 'PRESENT'
  | 'ABSENT'
  | 'PENDING_REVIEW'
  | 'COMPLETED';

export const THREE_CHECK_COUNT = 3;

export function mapDbResultToCheckResultState(raw: string | null | undefined): CheckResultState | null {
  if (!raw) return null;
  const upper = raw.toUpperCase();
  if (upper === 'PASS' || upper === 'WITHIN_GEOFENCE') return 'WITHIN_GEOFENCE';
  if (upper === 'OUTSIDE' || upper === 'OUTSIDE_GEOFENCE') return 'OUTSIDE_GEOFENCE';
  if (upper === 'GPS_UNAVAILABLE' || upper === 'LOCATION_UNAVAILABLE') return 'LOCATION_UNAVAILABLE';
  if (upper === 'PERMISSION_DENIED') return 'PERMISSION_DENIED';
  if (upper === 'NETWORK_UNAVAILABLE') return 'NETWORK_UNAVAILABLE';
  if (upper === 'MISSED') return 'MISSED';
  return null;
}

export function formatCheckResultLabel(state: CheckResultState | null | undefined, status?: CheckLifecycleStatus): string {
  if (status === 'CANCELLED') return 'CANCELLED';
  if (status === 'MISSED' || state === 'MISSED') return 'MISSED';
  if (state === 'WITHIN_GEOFENCE') return 'PASS';
  if (state === 'OUTSIDE_GEOFENCE') return 'OUTSIDE';
  if (state === 'LOCATION_UNAVAILABLE') return 'GPS_UNAVAILABLE';
  if (state === 'PERMISSION_DENIED') return 'PERMISSION_DENIED';
  if (state === 'NETWORK_UNAVAILABLE') return 'NETWORK_UNAVAILABLE';
  if (status === 'OPEN' || status === 'WAITING') return 'OPEN';
  return 'SCHEDULED';
}

export interface RandomizedCheckItem {
  id: string;
  sessionId?: string | null;
  studentId: string;
  assignmentId: string;
  targetDate: string;
  checkIndex: number; // 1..3
  /** Hidden from student-facing views while SCHEDULED */
  windowStart: string | null;
  /** Hidden from student-facing views while SCHEDULED */
  windowEnd: string | null;
  status: CheckLifecycleStatus;
  resultState: CheckResultState | null;
  distanceMeters: number | null;
  geofenceRadiusMeters: number;
  completedAt: string | null;
  cancelledAt?: string | null;
  failureReason: string | null;
  submissionNonce?: string | null;
}

export interface FiveCheckSessionProgress {
  sessionId?: string | null;
  sessionStatus?: SessionLifecycleStatus;
  startedAt?: string | null;
  endedAt?: string | null;
  startDistanceMeters?: number | null;
  totalHours?: number | null;
  studentId: string;
  targetDate: string;
  totalChecks: number;
  completedChecks: number;
  insideCount: number;
  outsideCount: number;
  technicalFailureCount: number;
  missedCount?: number;
  cancelledCount?: number;
  attendanceStatus: SessionAttendanceStatus;
  checks: RandomizedCheckItem[];
  summary?: Record<string, any> | null;
  geofenceName?: string;
  geofenceLatitude?: number;
  geofenceLongitude?: number;
  geofenceRadiusMeters?: number;
  lastReviewReason?: string;
  reviewedBy?: string;
  reviewedAt?: string;
}

export type ThreeCheckSessionProgress = FiveCheckSessionProgress;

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
      input.connectivityStatus === 'OFFLINE' &&
      (!input.gpsAvailable || input.latitude === null || input.longitude === null)
    ) {
      return {
        geofenceId: geofence.id,
        canonicalLatitude: CANONICAL_SMVMCH_LAT,
        canonicalLongitude: CANONICAL_SMVMCH_LNG,
        geofenceRadiusMeters: geofence.geofenceRadiusMeters,
        distanceMeters: null,
        resultState: 'NETWORK_UNAVAILABLE',
        message: input.failureReason || 'Network connection unavailable. Verification queued/recorded safely without violation.',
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

    const accuracyBuffer =
      input.accuracyMeters && Number.isFinite(input.accuracyMeters) && input.accuracyMeters > 0
        ? Math.min(input.accuracyMeters, 50)
        : 0;
    const isInside = distance <= geofence.geofenceRadiusMeters + accuracyBuffer;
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
   * Generates exactly 3 non-overlapping randomized checks for a student's session (idempotent).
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
    if (existing && existing.checks.length === THREE_CHECK_COUNT) {
      return this.recalculateProgress(existing);
    }

    const geofence = this.getCanonicalGeofence();
    const totalMinutes = Math.max(120, (sessionEndHour - sessionStartHour) * 60);
    const stratumMinutes = Math.floor(totalMinutes / THREE_CHECK_COUNT);
    const windowDuration = 15;
    const minBufferMinutes = 20;
    const checks: RandomizedCheckItem[] = [];
    let prevEndMinute = sessionStartHour * 60;

    for (let i = 1; i <= THREE_CHECK_COUNT; i++) {
      const randBytes = new Uint32Array(1);
      if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
        crypto.getRandomValues(randBytes);
      } else {
        randBytes[0] = Math.floor(Math.random() * 0xffffffff);
      }
      const stratumStart = sessionStartHour * 60 + (i - 1) * stratumMinutes;
      const earliestStart = i === 1 ? stratumStart : Math.max(stratumStart, prevEndMinute + minBufferMinutes);
      const latestStart = Math.max(
        earliestStart,
        sessionStartHour * 60 + i * stratumMinutes - windowDuration
      );
      const span = Math.max(1, latestStart - earliestStart);
      const startTotalMins = earliestStart + (randBytes[0] % span);
      const endTotalMins = startTotalMins + windowDuration;
      prevEndMinute = endTotalMins;

      const startH = Math.floor(startTotalMins / 60);
      const startM = startTotalMins % 60;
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
      sessionStatus: 'ACTIVE',
      studentId,
      targetDate,
      totalChecks: THREE_CHECK_COUNT,
      completedChecks: 0,
      insideCount: 0,
      outsideCount: 0,
      technicalFailureCount: 0,
      missedCount: 0,
      cancelledCount: 0,
      attendanceStatus: 'IN_PROGRESS',
      checks,
      geofenceRadiusMeters: geofence.geofenceRadiusMeters,
    };

    this.sessions.set(key, session);
    this.saveToStorage();
    this.notify();
    return session;
  }

  /**
   * Starts a student internship session after verifying location inside SMVMCH geofence,
   * creating an ACTIVE session and scheduling 3 server-side random checks.
   */
  public async startInternshipSession(
    studentId: string,
    input: GeofenceVerificationInput,
    targetDate: string = new Date().toISOString().slice(0, 10),
    caller?: AuthUser,
    durationMinutes = 480
  ): Promise<FiveCheckSessionProgress> {
    if (caller) {
      AuthorizationPolicy.validateIdentity(caller);
      if (caller.role !== 'student') {
        throw new ForbiddenException('Only an authenticated student can start their own internship session.');
      }
      const callerSid = (caller.studentId || caller.id).trim().toLowerCase();
      if (callerSid !== studentId.trim().toLowerCase() && caller.id.trim().toLowerCase() !== studentId.trim().toLowerCase()) {
        throw new ForbiddenException('Cannot start internship session for another student.');
      }
    }

    const client = getNeonClient();
    if (client && typeof (client as any).rpc === 'function' && caller?.id) {
      const rpcRes = await (client as any).rpc('start_internship_session', {
        p_latitude: input.latitude,
        p_longitude: input.longitude,
        p_accuracy_meters: input.accuracyMeters ?? 15.0,
        p_gps_available: input.gpsAvailable,
        p_permission_granted: input.permissionGranted,
        p_is_mock_location: input.isMockLocation ?? false,
        p_connectivity_status: input.connectivityStatus ?? 'WIFI',
        p_duration_minutes: durationMinutes,
        p_failure_reason: input.failureReason ?? null,
      });
      if (rpcRes?.error) {
        throw new Error(rpcRes.error.message || 'Failed to start internship session.');
      }
      if (rpcRes?.data?.rejected) {
        throw new Error(rpcRes.data.message || rpcRes.data.error_code || 'Unable to start internship session.');
      }
      const mapped = this.mapBackendPayloadToProgress(studentId, targetDate, rpcRes.data);
      this.sessions.set(this.sessionKey(studentId, targetDate), mapped);
      this.saveToStorage();
      this.notify();
      return mapped;
    }

    // Local/test execution path enforces identical security & geofence validation
    const key = this.sessionKey(studentId, targetDate);
    const existing = this.sessions.get(key);
    if (existing && existing.sessionStatus === 'ACTIVE') {
      throw new Error('ACTIVE_SESSION_EXISTS: An active internship session is already running.');
    }
    if (existing && existing.sessionStatus === 'COMPLETED') {
      throw new Error('SESSION_ALREADY_COMPLETED: Today’s internship session is already completed and cannot be restarted.');
    }

    const verification = this.verifyStudentLocation(input, new Date());
    if (verification.resultState === 'PERMISSION_DENIED') {
      throw new Error('PERMISSION_DENIED: Grant location permission to start your internship session.');
    }
    if (verification.resultState !== 'WITHIN_GEOFENCE') {
      if (verification.resultState === 'OUTSIDE_GEOFENCE') {
        throw new Error(
          `OUTSIDE_GEOFENCE: You must be inside the SMVMCH geofence (${verification.geofenceRadiusMeters}m) to start a session.`
        );
      }
      throw new Error(verification.message || 'GPS_UNAVAILABLE: Active GPS fix required to start session.');
    }

    const created = this.getOrCreateDailySchedule(studentId, `assign-${studentId}`, targetDate, caller);
    const activeSession: FiveCheckSessionProgress = {
      ...created,
      sessionId: `sess-${studentId.trim().toLowerCase()}-${targetDate}`,
      sessionStatus: 'ACTIVE',
      startedAt: new Date().toISOString(),
      endedAt: null,
      startDistanceMeters: verification.distanceMeters,
      checks: created.checks.map((c) => ({ ...c, status: 'SCHEDULED' })),
    };
    this.sessions.set(key, activeSession);
    this.saveToStorage();
    this.notify();
    return activeSession;
  }

  /**
   * Ends an active internship session, stops/cancels pending verification checks,
   * and finalizes the session attendance summary.
   */
  public async endInternshipSession(
    studentId: string,
    targetDate: string = new Date().toISOString().slice(0, 10),
    caller?: AuthUser,
    input?: Partial<GeofenceVerificationInput>
  ): Promise<FiveCheckSessionProgress> {
    if (caller) {
      AuthorizationPolicy.validateIdentity(caller);
      const callerSid = (caller.studentId || caller.id).trim().toLowerCase();
      if (
        caller.role === 'student' &&
        callerSid !== studentId.trim().toLowerCase() &&
        caller.id.trim().toLowerCase() !== studentId.trim().toLowerCase()
      ) {
        throw new ForbiddenException('Cannot end internship session for another student.');
      }
    }

    const key = this.sessionKey(studentId, targetDate);
    const current = this.sessions.get(key);

    const client = getNeonClient();
    if (client && typeof (client as any).rpc === 'function' && caller?.id) {
      const rpcRes = await (client as any).rpc('end_internship_session', {
        p_session_id: current?.sessionId || null,
        p_latitude: input?.latitude ?? null,
        p_longitude: input?.longitude ?? null,
        p_gps_available: input?.gpsAvailable ?? true,
        p_permission_granted: input?.permissionGranted ?? true,
      });
      if (rpcRes?.error) {
        throw new Error(rpcRes.error.message || 'Failed to end internship session.');
      }
      const synced = await this.syncStudentProgressFromBackend(studentId, targetDate, caller);
      if (synced) return synced;
    }

    if (!current || current.sessionStatus !== 'ACTIVE') {
      throw new Error('NO_ACTIVE_SESSION: No active internship session found to end.');
    }

    const nowIso = new Date().toISOString();
    const endedChecks: RandomizedCheckItem[] = current.checks.map((chk) => {
      if (chk.completedAt === null && chk.resultState === null) {
        return {
          ...chk,
          status: 'CANCELLED',
          cancelledAt: nowIso,
          failureReason: 'Cancelled upon session end.',
        };
      }
      return chk;
    });

    const startMs = current.startedAt ? new Date(current.startedAt).getTime() : Date.now();
    const totalHours = Math.round((Math.max(0, Date.now() - startMs) / 3600000) * 100) / 100;
    const finalized = this.recalculateProgress({
      ...current,
      sessionStatus: 'COMPLETED',
      endedAt: nowIso,
      totalHours,
      checks: endedChecks,
    });

    this.sessions.set(key, finalized);
    this.saveToStorage();
    this.notify();
    return finalized;
  }

  /**
   * Synchronizes student session & 3-check state from Neon Postgres backend RPC.
   */
  public async syncStudentProgressFromBackend(
    studentId: string,
    targetDate: string = new Date().toISOString().slice(0, 10),
    caller?: AuthUser
  ): Promise<FiveCheckSessionProgress | null> {
    const client = getNeonClient();
    if (!client || typeof (client as any).rpc !== 'function' || !caller?.id) {
      return null;
    }

    try {
      const res = await (client as any).rpc('get_student_attendance_session_progress', {
        p_student_id: caller.role === 'student' ? caller.id : studentId,
        p_target_date: targetDate,
      });
      if (res?.error || !res?.data) {
        return null;
      }
      const mapped = this.mapBackendPayloadToProgress(studentId, targetDate, res.data);
      this.sessions.set(this.sessionKey(studentId, targetDate), mapped);
      this.saveToStorage();
      this.notify();
      return mapped;
    } catch {
      return null;
    }
  }

  /**
   * Allows an authorized HOD or Admin to immediately trigger (or schedule) a
   * geofence verification check for a specific student.
   */
  public async triggerHodScheduleCheck(
    studentIdentifier: string,
    caller: AuthUser,
    options?: {
      delayMinutes?: number;
      windowMinutes?: number;
      reason?: string;
    }
  ): Promise<{
    triggered: boolean;
    action_mode?: string;
    message: string;
    schedule?: any;
  }> {
    AuthorizationPolicy.validateIdentity(caller);
    if (!['hod', 'admin', 'super_admin', 'platform_super_admin'].includes(caller.role)) {
      throw new ForbiddenException('Only an authorized HOD or Admin can trigger a student schedule check.');
    }
    const cleanId = studentIdentifier.trim();
    if (!cleanId) {
      throw new Error('Please select a student to perform a schedule check.');
    }

    const delayMinutes = Math.max(0, Math.min(240, Math.round(options?.delayMinutes ?? 0)));
    const windowMinutes = Math.max(5, Math.min(30, Math.round(options?.windowMinutes ?? 15)));
    const reason = options?.reason?.trim() || null;

    const client = getNeonClient();
    if (client && typeof (client as any).rpc === 'function') {
      const res = await (client as any).rpc('hod_trigger_student_check', {
        p_student_identifier: cleanId,
        p_delay_minutes: delayMinutes,
        p_window_minutes: windowMinutes,
        p_reason: reason,
      });
      if (res?.error) {
        throw new Error(res.error.message || 'Failed to trigger student schedule check.');
      }
      this.notify();
      return {
        triggered: Boolean(res?.data?.triggered ?? true),
        action_mode: res?.data?.action_mode,
        message:
          res?.data?.message ||
          (delayMinutes === 0
            ? 'Live geofence check triggered for student.'
            : `Geofence check scheduled in ${delayMinutes} minutes.`),
        schedule: res?.data?.schedule,
      };
    }

    // Offline / local unit-test fallback
    const today = new Date().toISOString().slice(0, 10);
    const key = this.sessionKey(cleanId, today);
    const existing = this.sessions.get(key) || this.getOrCreateDailySchedule(cleanId, `assign-${cleanId}`, today);
    const now = new Date();
    const start = new Date(now.getTime() + delayMinutes * 60000);
    const end = new Date(start.getTime() + windowMinutes * 60000);
    const nextPending = existing.checks.find((c) => c.status === 'SCHEDULED' && c.resultState === null);

    if (nextPending) {
      nextPending.status = delayMinutes === 0 ? 'OPEN' : 'SCHEDULED';
      nextPending.windowStart = start.toISOString();
      nextPending.windowEnd = end.toISOString();
    } else {
      const nextIndex = existing.checks.length + 1;
      existing.checks.push({
        id: `chk-hod-${cleanId.toLowerCase()}-${today}-${nextIndex}`,
        studentId: cleanId,
        assignmentId: `assign-${cleanId}`,
        targetDate: today,
        checkIndex: nextIndex,
        windowStart: start.toISOString(),
        windowEnd: end.toISOString(),
        status: delayMinutes === 0 ? 'OPEN' : 'SCHEDULED',
        resultState: null,
        distanceMeters: null,
        geofenceRadiusMeters: existing.geofenceRadiusMeters ?? 150,
        completedAt: null,
        failureReason: null,
      });
    }

    this.sessions.set(key, existing);
    this.saveToStorage();
    this.notify();

    return {
      triggered: true,
      action_mode: delayMinutes === 0 ? 'TRIGGERED_EXISTING_NOW' : 'RESCHEDULED_EXISTING',
      message:
        delayMinutes === 0
          ? `Live geofence check opened for ${cleanId} (${windowMinutes} min window).`
          : `Geofence check scheduled for ${cleanId} in ${delayMinutes} min.`,
    };
  }

  /**
   * Fetches supervisor oversight data (HOD: institution-wide; Mentor: assigned students only).
   */
  public async fetchSupervisorOversight(
    departmentCode?: string,
    targetDate?: string
  ): Promise<{ sessions: any[]; alerts: any[]; geofence?: any } | null> {
    const client = getNeonClient();
    if (!client || typeof (client as any).rpc !== 'function') {
      return null;
    }
    try {
      const res = await (client as any).rpc('get_supervisor_session_oversight', {
        p_department_code: departmentCode && departmentCode !== 'ALL' ? departmentCode : null,
        p_target_date: targetDate || null,
      });
      if (res?.error || !res?.data) return null;
      return res.data;
    } catch {
      return null;
    }
  }

  private mapBackendPayloadToProgress(
    studentId: string,
    targetDate: string,
    payload: any
  ): FiveCheckSessionProgress {
    const session = payload?.session || null;
    const geofence = payload?.geofence || this.getCanonicalGeofence();
    const radius = Number(geofence?.geofence_radius_meters ?? geofence?.geofenceRadiusMeters ?? 150);
    const rawChecks: any[] = Array.isArray(payload?.checks) ? payload.checks : [];

    const mappedChecks: RandomizedCheckItem[] = rawChecks.map((c: any) => ({
      id: String(c.id),
      sessionId: c.session_id ?? session?.id ?? null,
      studentId,
      assignmentId: session?.assignment_id ?? `assign-${studentId}`,
      targetDate: session?.session_date ?? targetDate,
      checkIndex: Number(c.check_index ?? 1),
      windowStart: c.window_start ?? null,
      windowEnd: c.window_end ?? null,
      status: (c.status || 'SCHEDULED') as CheckLifecycleStatus,
      resultState: mapDbResultToCheckResultState(c.result_state),
      distanceMeters: c.distance_meters !== null && c.distance_meters !== undefined ? Number(c.distance_meters) : null,
      geofenceRadiusMeters: radius,
      completedAt: c.completed_at ?? null,
      cancelledAt: c.cancelled_at ?? null,
      failureReason: c.failure_reason ?? null,
    }));

    const sessionStatus: SessionLifecycleStatus = session
      ? ((session.session_status || 'ACTIVE') as SessionLifecycleStatus)
      : 'NOT_STARTED';

    return this.recalculateProgress({
      sessionId: session?.id ?? null,
      sessionStatus,
      startedAt: session?.started_at ?? session?.check_in_at ?? null,
      endedAt: session?.ended_at ?? session?.check_out_at ?? null,
      startDistanceMeters:
        session?.start_distance_meters !== null && session?.start_distance_meters !== undefined
          ? Number(session.start_distance_meters)
          : null,
      totalHours:
        session?.total_hours !== null && session?.total_hours !== undefined
          ? Number(session.total_hours)
          : null,
      summary: session?.summary_json ?? null,
      geofenceName: geofence?.location_name ?? geofence?.locationName ?? 'SMVMCH Campus',
      geofenceLatitude: Number(geofence?.latitude ?? CANONICAL_SMVMCH_LAT),
      geofenceLongitude: Number(geofence?.longitude ?? CANONICAL_SMVMCH_LNG),
      geofenceRadiusMeters: radius,
      studentId,
      targetDate,
      totalChecks: THREE_CHECK_COUNT,
      completedChecks: 0,
      insideCount: 0,
      outsideCount: 0,
      technicalFailureCount: 0,
      attendanceStatus: (payload?.attendance_status || (sessionStatus === 'NOT_STARTED' ? 'NOT_STARTED' : 'IN_PROGRESS')) as SessionAttendanceStatus,
      checks: mappedChecks,
    });
  }

  /**
   * Student-safe view: hides future scheduled check times so students cannot predict them.
   */
  public getStudentVisibleProgress(
    studentId: string,
    targetDate: string = new Date().toISOString().slice(0, 10),
    caller?: AuthUser
  ): FiveCheckSessionProgress {
    const key = this.sessionKey(studentId, targetDate);
    const existing = this.sessions.get(key);
    if (!existing && typeof window !== 'undefined' && getNeonClient()) {
      const geofence = this.getCanonicalGeofence();
      return {
        sessionId: null,
        sessionStatus: 'NOT_STARTED',
        startedAt: null,
        endedAt: null,
        studentId,
        targetDate,
        totalChecks: THREE_CHECK_COUNT,
        completedChecks: 0,
        insideCount: 0,
        outsideCount: 0,
        technicalFailureCount: 0,
        missedCount: 0,
        cancelledCount: 0,
        attendanceStatus: 'NOT_STARTED',
        checks: [],
        geofenceRadiusMeters: geofence.geofenceRadiusMeters,
      };
    }

    const session = existing || this.getOrCreateDailySchedule(studentId, `assign-${studentId}`, targetDate, caller);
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

    const session = this.sessions.get(this.sessionKey(studentId, targetDate)) || this.getOrCreateDailySchedule(studentId, `assign-${studentId}`, targetDate);
    if (session.sessionStatus === 'COMPLETED') {
      throw new Error('SESSION_ENDED: Cannot submit verification checks on a completed session.');
    }

    const idx = session.checks.findIndex((c) => c.id === checkId);
    if (idx === -1) {
      throw new Error('NOT_FOUND: Scheduled verification check not found.');
    }

    const existingCheck = session.checks[idx];
    if (existingCheck.status === 'CANCELLED') {
      throw new Error('SESSION_ENDED: Verification check was cancelled when session ended.');
    }
    if (existingCheck.resultState !== null && existingCheck.completedAt !== null) {
      throw new Error('DUPLICATE_SUBMISSION_REJECTED: Check is already finalized and cannot be modified.');
    }

    const verification = this.verifyStudentLocation(input, now);

    // Authoritative Neon Postgres RPC persistence
    const client = getNeonClient();
    if (client && typeof (client as any).rpc === 'function' && /^[0-9a-f-]{36}$/i.test(checkId)) {
      const rpcRes = await (client as any).rpc('submit_geofence_check_result', {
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
        p_network_unavailable: verification.resultState === 'NETWORK_UNAVAILABLE',
      });
      if (rpcRes?.error) {
        throw new Error(rpcRes.error.message || 'Check submission failed.');
      }
      const synced = await this.syncStudentProgressFromBackend(studentId, targetDate, caller);
      if (synced) {
        const updatedCheck = synced.checks.find((c) => c.id === checkId) || {
          ...existingCheck,
          status: (verification.isTechnicalFailure ? 'TECHNICAL_FAILURE' : 'VERIFIED') as CheckLifecycleStatus,
          resultState: verification.resultState,
          distanceMeters: verification.distanceMeters,
          completedAt: now.toISOString(),
        };
        return { check: updatedCheck, verification, progress: synced };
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
    // In offline/local unit tests, promote next WAITING check when local checks are used sequentially
    const hasOpenOrWaiting = session.checks.some((c) => c.status === 'WAITING' || c.status === 'OPEN');
    if (!hasOpenOrWaiting) {
      const nextScheduled = session.checks.find((c) => c.status === 'SCHEDULED');
      if (nextScheduled && existingCheck.status === 'WAITING') {
        nextScheduled.status = 'WAITING';
      }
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
    let missedCount = 0;
    let cancelledCount = 0;

    for (const c of session.checks) {
      if (c.status === 'CANCELLED') {
        cancelledCount++;
      } else if (c.resultState === 'WITHIN_GEOFENCE') {
        insideCount++;
      } else if (c.resultState === 'OUTSIDE_GEOFENCE') {
        outsideCount++;
      } else if (c.resultState === 'MISSED' || c.status === 'MISSED') {
        missedCount++;
      } else if (
        c.resultState === 'LOCATION_UNAVAILABLE' ||
        c.resultState === 'PERMISSION_DENIED' ||
        c.resultState === 'NETWORK_UNAVAILABLE'
      ) {
        technicalFailureCount++;
      }
    }

    const completedChecks = insideCount + outsideCount + technicalFailureCount + missedCount;
    let attendanceStatus: SessionAttendanceStatus =
      session.sessionStatus === 'NOT_STARTED' ? 'NOT_STARTED' : 'IN_PROGRESS';

    if (session.sessionStatus !== 'NOT_STARTED') {
      if (outsideCount > 0) {
        attendanceStatus = 'ABSENT';
      } else if (technicalFailureCount > 0 || missedCount > 0) {
        attendanceStatus = 'PENDING_REVIEW';
      } else if (session.checks.length === THREE_CHECK_COUNT && insideCount === THREE_CHECK_COUNT) {
        attendanceStatus = 'PRESENT';
      } else if (session.sessionStatus === 'COMPLETED') {
        attendanceStatus = 'COMPLETED';
      }
    }

    // Preserve manual Mentor/HOD review if already finalized from PENDING_REVIEW
    if (session.reviewedBy && session.lastReviewReason && (session.attendanceStatus === 'PRESENT' || session.attendanceStatus === 'ABSENT')) {
      attendanceStatus = session.attendanceStatus;
    }

    return {
      ...session,
      totalChecks: THREE_CHECK_COUNT,
      completedChecks,
      insideCount,
      outsideCount,
      technicalFailureCount,
      missedCount,
      cancelledCount,
      attendanceStatus,
    };
  }
}

export const fiveCheckAttendanceEngine = new FiveCheckAttendanceEngine();
