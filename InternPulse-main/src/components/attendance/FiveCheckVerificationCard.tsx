import React, { useState, useEffect, useCallback } from 'react';
import { MapPin, CheckCircle2, XCircle, AlertTriangle, Clock, RefreshCw, ShieldCheck } from 'lucide-react';
import { AuthUser } from '../../core/auth/authUser';
import {
  fiveCheckAttendanceEngine,
  FiveCheckSessionProgress,
  GeofenceVerificationOutput,
  CANONICAL_SMVMCH_ID,
} from '../../core/attendance/fiveCheckAttendanceEngine';

interface FiveCheckVerificationCardProps {
  currentUser: AuthUser;
  studentId: string;
}

export const FiveCheckVerificationCard: React.FC<FiveCheckVerificationCardProps> = ({
  currentUser,
  studentId,
}) => {
  const today = new Date().toISOString().slice(0, 10);
  const geofence = fiveCheckAttendanceEngine.getCanonicalGeofence();

  const [progress, setProgress] = useState<FiveCheckSessionProgress>(() =>
    fiveCheckAttendanceEngine.getStudentVisibleProgress(studentId, today, currentUser)
  );
  const [zoneBanner, setZoneBanner] = useState<GeofenceVerificationOutput | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);

  const refreshProgress = useCallback(() => {
    setProgress(fiveCheckAttendanceEngine.getStudentVisibleProgress(studentId, today, currentUser));
  }, [studentId, today, currentUser]);

  useEffect(() => {
    const unsub = fiveCheckAttendanceEngine.subscribe(refreshProgress);
    refreshProgress();
    return unsub;
  }, [refreshProgress]);

  const testGeofenceOnly = () => {
    setIsVerifying(true);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setZoneBanner(
        fiveCheckAttendanceEngine.verifyStudentLocation({
          latitude: null,
          longitude: null,
          timestamp: new Date(),
          gpsAvailable: false,
          permissionGranted: false,
          failureReason: 'Browser geolocation API is unavailable on this device.',
        })
      );
      setIsVerifying(false);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const output = fiveCheckAttendanceEngine.verifyStudentLocation({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracyMeters: pos.coords.accuracy,
          timestamp: new Date(pos.timestamp || Date.now()),
          gpsAvailable: true,
          permissionGranted: true,
          connectivityStatus: (navigator.onLine ? 'WIFI' : 'OFFLINE') as 'WIFI' | 'OFFLINE',
        });
        setZoneBanner(output);
        setIsVerifying(false);
      },
      (err) => {
        const permDenied = err.code === err.PERMISSION_DENIED;
        setZoneBanner(
          fiveCheckAttendanceEngine.verifyStudentLocation({
            latitude: null,
            longitude: null,
            timestamp: new Date(),
            gpsAvailable: false,
            permissionGranted: !permDenied,
            failureReason: permDenied
              ? 'Location permission denied. Allow Location access in your browser site settings, then click Retry.'
              : err.message || 'Unable to obtain a reliable GPS fix.',
          })
        );
        setIsVerifying(false);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  const requestFreshGpsAndSubmit = (targetCheckId?: string) => {
    setIsVerifying(true);
    const activeCheck =
      progress.checks.find((c) => c.id === targetCheckId) ||
      progress.checks.find((c) => c.status === 'WAITING');

    const handleFailure = (permissionGranted: boolean, reason: string) => {
      const output = fiveCheckAttendanceEngine.verifyStudentLocation({
        latitude: null,
        longitude: null,
        timestamp: new Date(),
        gpsAvailable: false,
        permissionGranted,
        failureReason: reason,
      });
      setZoneBanner(output);
      if (activeCheck && activeCheck.resultState === null) {
        fiveCheckAttendanceEngine
          .submitCheckResult(
            studentId,
            activeCheck.id,
            {
              latitude: null,
              longitude: null,
              timestamp: new Date(),
              gpsAvailable: false,
              permissionGranted,
              failureReason: reason,
              nonce: `nonce-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            },
            today,
            currentUser
          )
          .catch(() => {})
          .finally(() => setIsVerifying(false));
      } else {
        setIsVerifying(false);
      }
    };

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      handleFailure(false, 'Browser geolocation API is unavailable on this device.');
      return;
    }

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const input = {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracyMeters: pos.coords.accuracy,
          timestamp: new Date(pos.timestamp || Date.now()),
          gpsAvailable: true,
          permissionGranted: true,
          connectivityStatus: (navigator.onLine ? 'WIFI' : 'OFFLINE') as 'WIFI' | 'OFFLINE',
          nonce: `nonce-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        };

        const output = fiveCheckAttendanceEngine.verifyStudentLocation(input);
        setZoneBanner(output);

        if (activeCheck && activeCheck.resultState === null) {
          try {
            await fiveCheckAttendanceEngine.submitCheckResult(
              studentId,
              activeCheck.id,
              input,
              today,
              currentUser
            );
          } catch {
            // ignore duplicate error
          }
        }
        setIsVerifying(false);
      },
      (err) => {
        const permDenied = err.code === err.PERMISSION_DENIED;
        handleFailure(
          !permDenied,
          permDenied
            ? 'Location permission denied. Please grant location access and retry.'
            : err.message || 'Unable to obtain a reliable GPS fix.'
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  const waitingCheck = progress.checks.find((c) => c.status === 'WAITING');

  return (
    <div className="bg-white rounded-2xl border border-neutral-200 p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-neutral-100 pb-3.5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#3A4482]" />
            <h3 className="text-sm font-bold text-neutral-900">
              Daily Attendance Checks
            </h3>
          </div>
          <p className="text-xs text-neutral-500 mt-0.5">
            SMVMCH Campus • {geofence.geofenceRadiusMeters}m radius
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-neutral-200 bg-neutral-50 text-neutral-800">
            {progress.attendanceStatus === 'IN_PROGRESS'
              ? 'In Progress'
              : progress.attendanceStatus === 'PENDING_REVIEW'
              ? 'Pending Review'
              : progress.attendanceStatus === 'PRESENT'
              ? 'Present'
              : 'Absent'}
          </span>
          <button
            type="button"
            disabled={isVerifying}
            onClick={() => requestFreshGpsAndSubmit(waitingCheck?.id)}
            className="px-3 py-1.5 rounded-xl bg-[#3A4482] hover:bg-[#2D3566] text-white text-xs font-semibold flex items-center space-x-1.5 disabled:opacity-60 transition-all"
          >
            {isVerifying ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <MapPin className="w-3.5 h-3.5" />
            )}
            <span>{waitingCheck ? `Verify Check ${waitingCheck.checkIndex}` : 'Check Location'}</span>
          </button>
        </div>
      </div>

      {/* Institutional Geofence Status Banner */}
      {zoneBanner && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-3 ${
            zoneBanner.resultState === 'WITHIN_GEOFENCE'
              ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
              : zoneBanner.isTechnicalFailure
              ? 'bg-amber-50/70 border-amber-200 text-amber-900'
              : 'bg-rose-50/70 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex flex-wrap items-center gap-2">
            {zoneBanner.resultState === 'WITHIN_GEOFENCE' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : zoneBanner.isTechnicalFailure ? (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            ) : (
              <XCircle className="w-4 h-4 shrink-0" />
            )}
            <span>
              <strong>{zoneBanner.message}</strong>
              {zoneBanner.distanceMeters !== null && ` (${Math.round(zoneBanner.distanceMeters)}m from center)`}
            </span>
          </div>
          {zoneBanner.isTechnicalFailure && (
            <button
              type="button"
              disabled={isVerifying}
              onClick={testGeofenceOnly}
              className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-amber-900 font-semibold text-[11px] hover:bg-amber-50 disabled:opacity-60"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {/* Five Checks Progress List (Future check times intentionally hidden) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
        {progress.checks.map((chk) => {
          let label = 'Scheduled';
          let badgeClass = 'bg-neutral-50 border-neutral-200 text-neutral-600';
          let icon = <Clock className="w-3.5 h-3.5 text-neutral-400" />;

          if (chk.resultState === 'WITHIN_GEOFENCE') {
            label = 'Inside';
            badgeClass = 'bg-emerald-50/60 border-emerald-200 text-emerald-900';
            icon = <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />;
          } else if (chk.resultState === 'OUTSIDE_GEOFENCE') {
            label = 'Outside';
            badgeClass = 'bg-rose-50/60 border-rose-200 text-rose-900';
            icon = <XCircle className="w-3.5 h-3.5 text-rose-600" />;
          } else if (chk.resultState === 'LOCATION_UNAVAILABLE' || chk.resultState === 'PERMISSION_DENIED') {
            label = 'Needs Review';
            badgeClass = 'bg-amber-50/60 border-amber-200 text-amber-900';
            icon = <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />;
          } else if (chk.status === 'WAITING') {
            label = 'Waiting';
            badgeClass = 'bg-[#3A4482]/5 border-[#3A4482]/30 text-[#3A4482]';
            icon = <MapPin className="w-3.5 h-3.5 text-[#3A4482]" />;
          }

          return (
            <div key={chk.id} className={`p-3 rounded-xl border ${badgeClass} space-y-1`}>
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold">Check {chk.checkIndex}</span>
                {icon}
              </div>
              <div className="text-xs font-semibold">{label}</div>
              {chk.completedAt && (
                <div className="text-[10px] opacity-75">
                  {new Date(chk.completedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="text-[11px] text-neutral-500">
        Completed: <strong>{progress.completedChecks}/5</strong>
      </div>
    </div>
  );
};
