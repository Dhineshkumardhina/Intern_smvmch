import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  MapPin,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Clock,
  RefreshCw,
  ShieldCheck,
  Play,
  Square,
} from 'lucide-react';
import { AuthUser } from '../../core/auth/authUser';
import { studentPermissionStatusService } from '../../core/privacy/studentPermissionStatus';
import { calculateHaversineDistance } from '../../core/geolocation/geospatialCalculator';
import {
  fiveCheckAttendanceEngine,
  FiveCheckSessionProgress,
  formatCheckResultLabel,
  GeofenceVerificationInput,
} from '../../core/attendance/fiveCheckAttendanceEngine';

interface FiveCheckVerificationCardProps {
  currentUser: AuthUser;
  studentId: string;
}

const OFFLINE_CHECK_QUEUE_KEY = 'internpulse_offline_check_queue_v1';

export const FiveCheckVerificationCard: React.FC<FiveCheckVerificationCardProps> = ({
  currentUser,
  studentId,
}) => {
  const today = new Date().toISOString().slice(0, 10);
  const geofence = fiveCheckAttendanceEngine.getCanonicalGeofence();

  const [progress, setProgress] = useState<FiveCheckSessionProgress>(() =>
    fiveCheckAttendanceEngine.getStudentVisibleProgress(studentId, today, currentUser)
  );
  const [statusNotice, setStatusNotice] = useState<{
    tone: 'success' | 'warning' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [showEndConfirm, setShowEndConfirm] = useState(false);
  const [queuedRetryCount, setQueuedRetryCount] = useState(0);
  const [isCalibratingGps, setIsCalibratingGps] = useState(false);
  const [liveFix, setLiveFix] = useState<{
    distanceMeters: number;
    accuracyMeters: number;
    isInside: boolean;
    updatedAt: string;
  } | null>(null);
  const autoTriggeredCheckIds = useRef<Set<string>>(new Set());

  const targetLat = progress.geofenceLatitude ?? geofence.latitude;
  const targetLng = progress.geofenceLongitude ?? geofence.longitude;
  const targetRadius = progress.geofenceRadiusMeters ?? geofence.geofenceRadiusMeters;
  const targetName = progress.geofenceName || 'SMVMCH Campus';

  const refreshLocal = useCallback(() => {
    setProgress(fiveCheckAttendanceEngine.getStudentVisibleProgress(studentId, today, currentUser));
  }, [studentId, today, currentUser]);

  const syncBackend = useCallback(async () => {
    await fiveCheckAttendanceEngine.syncStudentProgressFromBackend(studentId, today, currentUser);
  }, [studentId, today, currentUser]);

  useEffect(() => {
    const unsub = fiveCheckAttendanceEngine.subscribe(refreshLocal);
    refreshLocal();
    void syncBackend();
    return unsub;
  }, [refreshLocal, syncBackend]);

  const updateLiveFixFromInput = useCallback(
    (input: GeofenceVerificationInput) => {
      if (!input.gpsAvailable || input.latitude === null || input.longitude === null) {
        return;
      }
      const dist = calculateHaversineDistance(targetLat, targetLng, input.latitude, input.longitude);
      const acc = typeof input.accuracyMeters === 'number' && Number.isFinite(input.accuracyMeters) ? input.accuracyMeters : 0;
      const buffer = acc > 0 ? Math.min(acc, 50) : 0;
      setLiveFix({
        distanceMeters: dist,
        accuracyMeters: acc,
        isInside: dist <= targetRadius + buffer,
        updatedAt: new Date().toISOString(),
      });
    },
    [targetLat, targetLng, targetRadius]
  );

  const acquireDeviceLocation = useCallback((): Promise<GeofenceVerificationInput> => {
    return new Promise((resolve) => {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        resolve({
          latitude: null,
          longitude: null,
          timestamp: new Date(),
          gpsAvailable: false,
          permissionGranted: false,
          connectivityStatus: navigator?.onLine === false ? 'OFFLINE' : 'WIFI',
          failureReason: 'Browser geolocation API is unavailable on this device.',
        });
        return;
      }

      const buildSuccess = (pos: GeolocationPosition): GeofenceVerificationInput => {
        studentPermissionStatusService.reportStudentPermissions({
          studentId,
          studentName: currentUser.name,
          departmentCode: currentUser.departmentCode || 'ALLIED',
          locationPermission: 'granted',
          gpsEnabled: true,
          backgroundLocation: 'granted',
          notificationsPermission:
            typeof Notification !== 'undefined' && Notification.permission === 'granted' ? 'granted' : 'prompt',
          updatedAt: new Date().toISOString(),
        });
        const input: GeofenceVerificationInput = {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracyMeters: pos.coords.accuracy,
          timestamp: new Date(pos.timestamp || Date.now()),
          gpsAvailable: true,
          permissionGranted: true,
          connectivityStatus: navigator.onLine ? 'WIFI' : 'OFFLINE',
          nonce: `nonce-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        };
        updateLiveFixFromInput(input);
        return input;
      };

      const buildError = (err: GeolocationPositionError): GeofenceVerificationInput => {
        const permDenied = err.code === err.PERMISSION_DENIED;
        studentPermissionStatusService.reportStudentPermissions({
          studentId,
          studentName: currentUser.name,
          departmentCode: currentUser.departmentCode || 'ALLIED',
          locationPermission: permDenied ? 'denied' : 'granted',
          gpsEnabled: false,
          backgroundLocation: permDenied ? 'denied' : 'granted',
          notificationsPermission:
            typeof Notification !== 'undefined' && Notification.permission === 'granted' ? 'granted' : 'prompt',
          updatedAt: new Date().toISOString(),
        });
        return {
          latitude: null,
          longitude: null,
          timestamp: new Date(),
          gpsAvailable: false,
          permissionGranted: !permDenied,
          connectivityStatus: navigator.onLine ? 'WIFI' : 'OFFLINE',
          failureReason: permDenied
            ? 'Location permission denied. Enable Location access in browser settings and retry.'
            : err.message || 'GPS location unavailable on this device.',
          nonce: `nonce-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        };
      };

      // Use watchPosition briefly (up to 4.5s) to pick the sharpest GPS fix instead of an initial coarse Wi-Fi fix
      if (typeof navigator.geolocation.watchPosition === 'function') {
        let settled = false;
        let bestPos: GeolocationPosition | null = null;
        let watchId: number | null = null;

        const finish = (result: GeofenceVerificationInput) => {
          if (settled) return;
          settled = true;
          clearTimeout(sampleTimer);
          clearTimeout(hardTimer);
          if (watchId !== null) {
            try {
              navigator.geolocation.clearWatch(watchId);
            } catch {
              // ignore
            }
          }
          resolve(result);
        };

        const sampleTimer = setTimeout(() => {
          if (bestPos) {
            finish(buildSuccess(bestPos));
          }
        }, 4500);

        const hardTimer = setTimeout(() => {
          if (bestPos) {
            finish(buildSuccess(bestPos));
          } else {
            finish({
              latitude: null,
              longitude: null,
              timestamp: new Date(),
              gpsAvailable: false,
              permissionGranted: true,
              connectivityStatus: navigator.onLine ? 'WIFI' : 'OFFLINE',
              failureReason: 'GPS fix timed out. Ensure Location services are enabled and retry.',
              nonce: `nonce-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            });
          }
        }, 12000);

        watchId = navigator.geolocation.watchPosition(
          (pos) => {
            if (!bestPos || (pos.coords.accuracy || 9999) < (bestPos.coords.accuracy || 9999)) {
              bestPos = pos;
            }
            // Stop early as soon as we get a sharp GPS lock (<= 20m accuracy)
            if (typeof pos.coords.accuracy === 'number' && pos.coords.accuracy <= 20) {
              finish(buildSuccess(bestPos));
            }
          },
          (err) => {
            if (bestPos) {
              finish(buildSuccess(bestPos));
            } else {
              finish(buildError(err));
            }
          },
          { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
        );
        return;
      }

      navigator.geolocation.getCurrentPosition(
        (pos) => resolve(buildSuccess(pos)),
        (err) => resolve(buildError(err)),
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
      );
    });
  }, [studentId, currentUser.name, currentUser.departmentCode, updateLiveFixFromInput]);

  const handleRecalibrateGps = useCallback(async () => {
    setIsCalibratingGps(true);
    try {
      await acquireDeviceLocation();
    } finally {
      setIsCalibratingGps(false);
    }
  }, [acquireDeviceLocation]);

  // Acquire an initial live GPS fix when the student opens the card so they can see accurate Inside/Outside status immediately
  useEffect(() => {
    void handleRecalibrateGps();
  }, [handleRecalibrateGps]);

  const enqueueOfflineSubmission = (checkId: string, input: GeofenceVerificationInput) => {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(OFFLINE_CHECK_QUEUE_KEY) : null;
      const existing: Array<{ checkId: string; input: GeofenceVerificationInput }> = raw ? JSON.parse(raw) : [];
      if (!existing.some((item) => item.checkId === checkId)) {
        existing.push({ checkId, input });
        localStorage.setItem(OFFLINE_CHECK_QUEUE_KEY, JSON.stringify(existing));
        setQueuedRetryCount(existing.length);
      }
    } catch {
      // ignore storage errors
    }
  };

  const flushOfflineQueue = useCallback(async () => {
    try {
      if (typeof localStorage === 'undefined' || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        return;
      }
      const raw = localStorage.getItem(OFFLINE_CHECK_QUEUE_KEY);
      if (!raw) return;
      const queued: Array<{ checkId: string; input: GeofenceVerificationInput }> = JSON.parse(raw);
      if (!queued.length) return;

      const remaining: Array<{ checkId: string; input: GeofenceVerificationInput }> = [];
      for (const item of queued) {
        try {
          await fiveCheckAttendanceEngine.submitCheckResult(
            studentId,
            item.checkId,
            {
              ...item.input,
              connectivityStatus: 'WIFI',
              nonce: `retry-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            },
            today,
            currentUser
          );
        } catch (err: any) {
          const msg = String(err?.message || '');
          if (msg.includes('SESSION_ENDED') || msg.includes('DUPLICATE_SUBMISSION')) {
            continue;
          }
          remaining.push(item);
        }
      }
      localStorage.setItem(OFFLINE_CHECK_QUEUE_KEY, JSON.stringify(remaining));
      setQueuedRetryCount(remaining.length);
    } catch {
      // ignore queue errors
    }
  }, [studentId, today, currentUser]);

  const submitCheckWithTelemetry = useCallback(
    async (checkId: string) => {
      setIsBusy(true);
      try {
        const gpsInput = await acquireDeviceLocation();
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          enqueueOfflineSubmission(checkId, gpsInput);
          setStatusNotice({
            tone: 'warning',
            text: 'Network unavailable during check. Telemetry captured safely and queued for automatic retry when online.',
          });
          return;
        }

        const res = await fiveCheckAttendanceEngine.submitCheckResult(
          studentId,
          checkId,
          gpsInput,
          today,
          currentUser
        );
        const stateLabel = formatCheckResultLabel(res.check.resultState, res.check.status);
        setStatusNotice({
          tone:
            res.check.resultState === 'WITHIN_GEOFENCE'
              ? 'success'
              : res.check.resultState === 'OUTSIDE_GEOFENCE'
              ? 'error'
              : 'warning',
          text:
            res.verification.message +
            (res.check.distanceMeters !== null ? ` (${Math.round(res.check.distanceMeters)}m • ${stateLabel})` : ''),
        });
      } catch (err: any) {
        setStatusNotice({
          tone: 'warning',
          text: err?.message || 'Unable to submit check telemetry. Please retry.',
        });
      } finally {
        setIsBusy(false);
      }
    },
    [studentId, today, currentUser]
  );

  // Poll backend while ACTIVE so server-opened random windows execute once when due (no continuous GPS tracking)
  useEffect(() => {
    if (progress.sessionStatus !== 'ACTIVE') return;

    const timer = setInterval(() => {
      void syncBackend();
      void flushOfflineQueue();
    }, 20000);

    const onOnline = () => {
      void flushOfflineQueue();
      void syncBackend();
    };
    window.addEventListener('online', onOnline);

    return () => {
      clearInterval(timer);
      window.removeEventListener('online', onOnline);
    };
  }, [progress.sessionStatus, syncBackend, flushOfflineQueue]);

  // Automatically trigger GPS capture ONCE when backend transitions a check to OPEN
  useEffect(() => {
    if (progress.sessionStatus === 'COMPLETED') return;
    const openCheck = progress.checks.find(
      (c) => c.status === 'OPEN' && c.resultState === null && !autoTriggeredCheckIds.current.has(c.id)
    );
    if (openCheck) {
      autoTriggeredCheckIds.current.add(openCheck.id);
      void submitCheckWithTelemetry(openCheck.id);
    }
  }, [progress.sessionStatus, progress.checks, submitCheckWithTelemetry]);

  const handleStartSession = async () => {
    setIsBusy(true);
    setStatusNotice({ tone: 'info', text: 'Verifying device GPS against SMVMCH geofence...' });
    try {
      const gpsInput = await acquireDeviceLocation();
      const started = await fiveCheckAttendanceEngine.startInternshipSession(
        studentId,
        gpsInput,
        today,
        currentUser
      );
      setStatusNotice({
        tone: 'success',
        text: `Internship session started at ${
          started.startedAt ? new Date(started.startedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'now'
        }. 3 random location checks scheduled by the server.`,
      });
    } catch (err: any) {
      setStatusNotice({
        tone: 'error',
        text: err?.message || 'Unable to start session. Ensure GPS is enabled inside SMVMCH geofence.',
      });
    } finally {
      setIsBusy(false);
    }
  };

  const handleConfirmEndSession = async () => {
    setShowEndConfirm(false);
    setIsBusy(true);
    try {
      const gpsInput = await acquireDeviceLocation();
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(OFFLINE_CHECK_QUEUE_KEY);
      }
      setQueuedRetryCount(0);
      const ended = await fiveCheckAttendanceEngine.endInternshipSession(
        studentId,
        today,
        currentUser,
        gpsInput
      );
      setStatusNotice({
        tone: 'success',
        text: `Internship session completed. Total hours: ${ended.totalHours ?? 0}h • Passed: ${ended.insideCount}/3.`,
      });
    } catch (err: any) {
      setStatusNotice({
        tone: 'error',
        text: err?.message || 'Unable to end internship session.',
      });
    } finally {
      setIsBusy(false);
    }
  };

  const openOrWaitingCheck = progress.checks.find(
    (c) => (c.status === 'OPEN' || c.status === 'WAITING') && c.resultState === null
  );
  const sessionStatus = progress.sessionStatus || 'NOT_STARTED';

  const totalCheckCount = progress.checks.length || 3;

  const friendlyStatus = (state: string | null | undefined, status?: string): string => {
    const raw = formatCheckResultLabel(state as any, status as any);
    switch (raw) {
      case 'PASS':
        return 'Verified';
      case 'OUTSIDE':
        return 'Outside';
      case 'OPEN':
        return 'Checking now';
      case 'SCHEDULED':
        return 'Pending';
      case 'CANCELLED':
        return 'Cancelled';
      case 'MISSED':
        return 'Missed';
      case 'PERMISSION_DENIED':
        return 'No Permission';
      case 'GPS_UNAVAILABLE':
        return 'No GPS';
      case 'NETWORK_UNAVAILABLE':
        return 'Offline';
      default:
        return 'Pending';
    }
  };

  const formatDistance = (meters: number): string => {
    if (meters >= 1000) return `${(meters / 1000).toFixed(1)} km`;
    return `${Math.round(meters)} m`;
  };

  return (
    <div className="bg-white rounded-2xl border border-neutral-200 p-5 space-y-4">
      {/* Header + Primary Session Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-neutral-100 pb-3.5">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#3A4482]" />
            <h3 className="text-sm font-bold text-neutral-900">Today&apos;s Attendance</h3>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                sessionStatus === 'ACTIVE'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : sessionStatus === 'COMPLETED'
                  ? 'bg-neutral-100 text-neutral-700 border-neutral-300'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
              }`}
            >
              {sessionStatus === 'NOT_STARTED' ? 'Not Started' : sessionStatus === 'ACTIVE' ? 'Active' : 'Completed'}
            </span>
          </div>
          <p className="text-xs text-neutral-500">
            {targetName}
            {progress.startedAt && (
              <>
                {' '}
                • Started{' '}
                <strong className="text-neutral-800">
                  {new Date(progress.startedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </strong>
              </>
            )}
            {progress.endedAt && (
              <>
                {' '}
                • Ended{' '}
                <strong className="text-neutral-800">
                  {new Date(progress.endedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </strong>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 w-full sm:w-auto">
          {sessionStatus === 'NOT_STARTED' && (
            <button
              type="button"
              disabled={isBusy}
              onClick={handleStartSession}
              className="w-full sm:w-auto min-h-[42px] px-4 py-2 rounded-xl bg-[#3A4482] hover:bg-[#2D3566] text-white text-xs font-semibold flex items-center justify-center space-x-1.5 disabled:opacity-60 shadow-xs transition-all"
            >
              {isBusy ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
              <span>Start Session</span>
            </button>
          )}

          {sessionStatus !== 'COMPLETED' && openOrWaitingCheck && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => submitCheckWithTelemetry(openOrWaitingCheck.id)}
              className="w-full sm:w-auto min-h-[42px] px-3.5 py-2 rounded-xl bg-[#3A4482] hover:bg-[#2D3566] text-white text-xs font-semibold flex items-center justify-center space-x-1.5 disabled:opacity-60 transition-all"
            >
              {isBusy ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <MapPin className="w-3.5 h-3.5" />}
              <span>Verify Now</span>
            </button>
          )}

          {sessionStatus === 'ACTIVE' && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => setShowEndConfirm(true)}
              className="w-full sm:w-auto min-h-[42px] px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold flex items-center justify-center space-x-1.5 disabled:opacity-60 transition-all"
            >
              <Square className="w-3.5 h-3.5" />
              <span>End Session</span>
            </button>
          )}
        </div>
      </div>

      {/* Simple Live Location Strip */}
      <div className="px-3.5 py-2.5 rounded-xl border border-neutral-200 bg-neutral-50/60 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <MapPin className="w-3.5 h-3.5 text-[#3A4482] shrink-0" />
          {liveFix ? (
            <>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                  liveFix.isInside
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-rose-50 text-rose-800 border-rose-200'
                }`}
              >
                {liveFix.isInside ? 'Inside Zone' : 'Outside Zone'}
              </span>
              <span className="text-neutral-700">
                {formatDistance(liveFix.distanceMeters)} from {targetName}
              </span>
            </>
          ) : (
            <span className="text-neutral-500">
              {isCalibratingGps ? 'Checking your location...' : 'Tap Refresh GPS to check your location.'}
            </span>
          )}
        </div>
        <button
          type="button"
          disabled={isCalibratingGps || isBusy}
          onClick={() => void handleRecalibrateGps()}
          className="w-full sm:w-auto min-h-[36px] px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-100 text-[11px] font-medium text-neutral-700 inline-flex items-center justify-center gap-1 disabled:opacity-60"
        >
          <RefreshCw className={`w-3 h-3 ${isCalibratingGps ? 'animate-spin' : ''}`} />
          <span>{isCalibratingGps ? 'Checking...' : 'Refresh GPS'}</span>
        </button>
        {liveFix && !liveFix.isInside && liveFix.accuracyMeters > 65 && (
          <div className="w-full text-[11px] text-amber-800 bg-amber-50/80 border border-amber-200 rounded-lg px-2.5 py-1.5">
            Weak GPS signal (±{Math.round(liveFix.accuracyMeters)} m). Move near a window or use mobile GPS, then tap <strong>Refresh GPS</strong>.
          </div>
        )}
      </div>

      {/* Confirmation Prompt before Ending Session */}
      {showEndConfirm && (
        <div className="p-3.5 rounded-xl border border-rose-200 bg-rose-50/70 space-y-2.5">
          <div className="text-xs font-bold text-rose-900">End today&apos;s session?</div>
          <p className="text-xs text-rose-800">
            This will stop any remaining checks and save your attendance for today.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleConfirmEndSession}
              className="px-3.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700"
            >
              Yes, End Session
            </button>
            <button
              type="button"
              onClick={() => setShowEndConfirm(false)}
              className="px-3.5 py-1.5 rounded-lg bg-white border border-neutral-200 text-neutral-700 text-xs font-medium hover:bg-neutral-50"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Status Notice */}
      {statusNotice && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-3 ${
            statusNotice.tone === 'success'
              ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
              : statusNotice.tone === 'error'
              ? 'bg-rose-50/70 border-rose-200 text-rose-900'
              : statusNotice.tone === 'warning'
              ? 'bg-amber-50/70 border-amber-200 text-amber-900'
              : 'bg-neutral-50 border-neutral-200 text-neutral-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {statusNotice.tone === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : statusNotice.tone === 'error' ? (
              <XCircle className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{statusNotice.text}</span>
          </div>
          {queuedRetryCount > 0 && (
            <button
              type="button"
              onClick={() => void flushOfflineQueue()}
              className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-amber-900 font-semibold text-[11px]"
            >
              Retry Sync ({queuedRetryCount})
            </button>
          )}
        </div>
      )}

      {/* Compact Attendance Checks List */}
      {progress.checks.length === 0 ? (
        <div className="p-3.5 rounded-xl border border-dashed border-neutral-200 bg-neutral-50/60 text-xs text-neutral-600">
          Tap <strong>Start Session</strong> when you arrive at <strong>{targetName}</strong> to begin today&apos;s attendance.
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-neutral-700">Attendance Checks</span>
            <span className="text-neutral-500">
              {progress.completedChecks} of {totalCheckCount} done
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {progress.checks.map((chk, idx) => {
              const label = friendlyStatus(chk.resultState, chk.status);
              let pillClass = 'bg-neutral-50 border-neutral-200 text-neutral-600';
              let icon = <Clock className="w-3.5 h-3.5 text-neutral-400 shrink-0" />;

              if (chk.resultState === 'WITHIN_GEOFENCE') {
                pillClass = 'bg-emerald-50/70 border-emerald-200 text-emerald-800';
                icon = <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />;
              } else if (chk.resultState === 'OUTSIDE_GEOFENCE') {
                pillClass = 'bg-rose-50/70 border-rose-200 text-rose-800';
                icon = <XCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />;
              } else if (
                chk.resultState === 'LOCATION_UNAVAILABLE' ||
                chk.resultState === 'PERMISSION_DENIED' ||
                chk.resultState === 'NETWORK_UNAVAILABLE' ||
                chk.resultState === 'MISSED' ||
                chk.status === 'MISSED'
              ) {
                pillClass = 'bg-amber-50/70 border-amber-200 text-amber-800';
                icon = <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />;
              } else if (chk.status === 'CANCELLED') {
                pillClass = 'bg-neutral-100 border-neutral-200 text-neutral-500';
                icon = <Square className="w-3 h-3 text-neutral-400 shrink-0" />;
              } else if (chk.status === 'OPEN' || chk.status === 'WAITING') {
                pillClass = 'bg-[#3A4482]/5 border-[#3A4482]/30 text-[#3A4482]';
                icon = <MapPin className="w-3.5 h-3.5 text-[#3A4482] shrink-0" />;
              }

              return (
                <div
                  key={chk.id}
                  className={`px-3 py-1.5 rounded-full border text-xs inline-flex items-center gap-1.5 ${pillClass}`}
                >
                  {icon}
                  <span className="font-semibold">Check {idx + 1}:</span>
                  <span>{label}</span>
                  {chk.completedAt && (
                    <span className="opacity-75 text-[11px]">
                      •{' '}
                      {new Date(chk.completedAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Simple Summary when COMPLETED */}
      {sessionStatus === 'COMPLETED' && (
        <div className="px-3.5 py-2.5 rounded-xl border border-neutral-200 bg-neutral-50 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-neutral-700">
            <strong>Today&apos;s session completed</strong> • {progress.insideCount} of {totalCheckCount} checks verified
          </span>
          <span className="text-neutral-500">{today}</span>
        </div>
      )}
    </div>
  );
};
