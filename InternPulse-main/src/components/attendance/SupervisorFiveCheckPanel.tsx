import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Clock,
  ShieldCheck,
  Search,
  RefreshCw,
  BellRing,
  Activity,
  Send,
  X,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { AuthUser } from '../../core/auth/authUser';
import { StudentRecord } from '../../data/initialData';
import { studentPermissionStatusService } from '../../core/privacy/studentPermissionStatus';
import {
  fiveCheckAttendanceEngine,
  formatCheckResultLabel,
  mapDbResultToCheckResultState,
  SessionAttendanceStatus,
  THREE_CHECK_COUNT,
} from '../../core/attendance/fiveCheckAttendanceEngine';

interface SupervisorFiveCheckPanelProps {
  currentUser: AuthUser;
  students: StudentRecord[];
  title?: string;
}

interface OversightAlert {
  id: string;
  student_name?: string;
  register_number?: string;
  event_type?: string;
  verification_result?: string;
  distance_meters?: number | null;
  remarks?: string;
  verified_at?: string;
}

export const SupervisorFiveCheckPanel: React.FC<SupervisorFiveCheckPanelProps> = ({
  currentUser,
  students,
  title = 'Live Internship Sessions',
}) => {
  const today = new Date().toISOString().slice(0, 10);
  const [version, setVersion] = useState(0);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | SessionAttendanceStatus>('ALL');
  const [search, setSearch] = useState('');
  const [reviewTarget, setReviewTarget] = useState<string | null>(null);
  const [reviewReason, setReviewReason] = useState('');
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [backendSessions, setBackendSessions] = useState<any[] | null>(null);
  const [backendAlerts, setBackendAlerts] = useState<OversightAlert[]>([]);
  const [loadingOversight, setLoadingOversight] = useState(false);
  const [showAlerts, setShowAlerts] = useState(false);

  const friendlyCheckLabel = (resultState: string | null | undefined, status?: string): string => {
    const raw = formatCheckResultLabel(resultState as any, status as any);
    switch (raw) {
      case 'PASS':
        return 'Verified';
      case 'OUTSIDE':
        return 'Outside';
      case 'OPEN':
        return 'Checking';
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
        return 'No Network';
      default:
        return 'Pending';
    }
  };

  const formatFriendlyDistance = (meters: number | null | undefined): string => {
    if (meters === null || meters === undefined || !Number.isFinite(meters)) return '';
    if (meters >= 1000) return `${(meters / 1000).toFixed(1)} km`;
    return `${Math.round(meters)} m`;
  };

  const friendlyAlertLabel = (code: string | undefined): string => {
    const upper = (code || '').toUpperCase();
    if (upper.includes('OUTSIDE')) return 'Outside Campus';
    if (upper.includes('PERMISSION')) return 'Location Permission Off';
    if (upper.includes('GPS')) return 'GPS Unavailable';
    if (upper.includes('NETWORK')) return 'Network Offline';
    if (upper.includes('MISSED')) return 'Missed Check';
    return 'Alert';
  };

  // HOD Manual Schedule Check Modal State
  const canTriggerHodCheck = ['hod', 'admin', 'super_admin', 'platform_super_admin'].includes(currentUser.role);
  const [showHodCheckModal, setShowHodCheckModal] = useState(false);
  const [hodCheckStudentId, setHodCheckStudentId] = useState('');
  const [hodCheckDelay, setHodCheckDelay] = useState(0);
  const [hodCheckWindow, setHodCheckWindow] = useState(15);
  const [hodCheckReason, setHodCheckReason] = useState('');
  const [isTriggeringCheck, setIsTriggeringCheck] = useState(false);
  const [hodCheckFeedback, setHodCheckFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const openHodCheckModal = (preselectedStudentId?: string) => {
    setHodCheckFeedback(null);
    setHodCheckDelay(0);
    setHodCheckWindow(15);
    setHodCheckReason('');
    if (preselectedStudentId) {
      setHodCheckStudentId(preselectedStudentId);
    } else if (students.length > 0) {
      setHodCheckStudentId(students[0].studentId);
    } else if (rows.length > 0) {
      setHodCheckStudentId(rows[0].studentId);
    } else {
      setHodCheckStudentId('');
    }
    setShowHodCheckModal(true);
  };

  const handleSubmitHodCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hodCheckStudentId.trim()) {
      setHodCheckFeedback({ type: 'error', text: 'Please select a student first.' });
      return;
    }
    setIsTriggeringCheck(true);
    setHodCheckFeedback(null);
    try {
      const res = await fiveCheckAttendanceEngine.triggerHodScheduleCheck(hodCheckStudentId, currentUser, {
        delayMinutes: hodCheckDelay,
        windowMinutes: hodCheckWindow,
        reason: hodCheckReason,
      });
      setHodCheckFeedback({ type: 'success', text: res.message });
      await loadOversight();
      setTimeout(() => {
        setShowHodCheckModal(false);
        setHodCheckFeedback(null);
      }, 1200);
    } catch (err: any) {
      setHodCheckFeedback({
        type: 'error',
        text: err?.message || 'Unable to trigger schedule check for this student.',
      });
    } finally {
      setIsTriggeringCheck(false);
    }
  };

  const loadOversight = useCallback(async () => {
    setLoadingOversight(true);
    try {
      const dept =
        currentUser.role === 'hod' || currentUser.role === 'admin'
          ? 'ALL'
          : currentUser.departmentCode || 'ALL';
      const data = await fiveCheckAttendanceEngine.fetchSupervisorOversight(dept, undefined);
      if (data) {
        setBackendSessions(Array.isArray(data.sessions) ? data.sessions : []);
        setBackendAlerts(Array.isArray(data.alerts) ? data.alerts : []);
      }
    } finally {
      setLoadingOversight(false);
    }
  }, [currentUser.role, currentUser.departmentCode]);

  useEffect(() => {
    const unsub = fiveCheckAttendanceEngine.subscribe(() => setVersion((v) => v + 1));
    const unsubPerms = studentPermissionStatusService.subscribe(() => setVersion((v) => v + 1));
    void loadOversight();
    const poll = setInterval(() => void loadOversight(), 30000);
    return () => {
      unsub();
      unsubPerms();
      clearInterval(poll);
    };
  }, [loadOversight]);

  const rows = useMemo(() => {
    if (backendSessions && backendSessions.length > 0) {
      return backendSessions.map((s) => {
        const checks = Array.isArray(s.checks)
          ? s.checks.map((c: any) => ({
              id: String(c.id),
              checkIndex: Number(c.check_index),
              status: c.status,
              resultState: mapDbResultToCheckResultState(c.result_state),
              distanceMeters: c.distance_meters !== null && c.distance_meters !== undefined ? Number(c.distance_meters) : null,
              completedAt: c.completed_at ?? null,
              windowStart: c.window_start ?? null,
              windowEnd: c.window_end ?? null,
              failureReason: c.failure_reason ?? null,
            }))
          : [];
        const outsideCount = checks.filter((c: any) => c.resultState === 'OUTSIDE_GEOFENCE').length;
        const failOrMissedCount = checks.filter(
          (c: any) =>
            c.resultState === 'LOCATION_UNAVAILABLE' ||
            c.resultState === 'PERMISSION_DENIED' ||
            c.resultState === 'NETWORK_UNAVAILABLE' ||
            c.resultState === 'MISSED' ||
            c.status === 'MISSED'
        ).length;
        const insideCount = checks.filter((c: any) => c.resultState === 'WITHIN_GEOFENCE').length;

        let attendanceStatus: SessionAttendanceStatus = 'IN_PROGRESS';
        if (outsideCount > 0) attendanceStatus = 'ABSENT';
        else if (failOrMissedCount > 0) attendanceStatus = 'PENDING_REVIEW';
        else if (insideCount === THREE_CHECK_COUNT) attendanceStatus = 'PRESENT';
        else if (s.session_status === 'COMPLETED') attendanceStatus = 'COMPLETED';

        return {
          key: String(s.id),
          studentId: String(s.register_number || s.student_id),
          studentUuid: String(s.student_id),
          studentName: String(s.student_name || 'Student'),
          departmentCode: String(s.department_code || 'ALLIED'),
          sessionDate: String(s.session_date || today),
          sessionStatus: String(s.session_status || 'ACTIVE'),
          isConnected:
            s.is_connected !== undefined
              ? Boolean(s.is_connected)
              : studentPermissionStatusService.isStudentConnected(String(s.register_number || s.student_id)),
          startedAt: s.started_at || null,
          endedAt: s.ended_at || null,
          totalHours: s.total_hours ?? null,
          completedChecks: checks.filter((c: any) => c.completedAt !== null).length,
          attendanceStatus,
          checks,
        };
      });
    }

    return students.map((s) => {
      const progress = fiveCheckAttendanceEngine.getSupervisorInspectionProgress(
        s.studentId,
        today,
        currentUser
      );
      return {
        key: `${s.studentId}-${today}`,
        studentId: s.studentId,
        studentUuid: s.id,
        studentName: s.studentName,
        departmentCode: s.departmentCode || 'ALLIED',
        sessionDate: today,
        sessionStatus: progress.sessionStatus || 'ACTIVE',
        isConnected: studentPermissionStatusService.isStudentConnected(s.studentId),
        startedAt: progress.startedAt || null,
        endedAt: progress.endedAt || null,
        totalHours: progress.totalHours ?? null,
        completedChecks: progress.completedChecks,
        attendanceStatus: progress.attendanceStatus,
        checks: progress.checks,
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backendSessions, students, today, currentUser, version]);

  const counts = useMemo(() => {
    return {
      total: rows.length,
      active: rows.filter((r) => r.sessionStatus === 'ACTIVE').length,
      connected: rows.filter((r) => r.isConnected).length,
      offline: rows.filter((r) => !r.isConnected).length,
      present: rows.filter((r) => r.attendanceStatus === 'PRESENT').length,
      absent: rows.filter((r) => r.attendanceStatus === 'ABSENT').length,
      pending: rows.filter((r) => r.attendanceStatus === 'PENDING_REVIEW').length,
      completed: rows.filter((r) => r.sessionStatus === 'COMPLETED').length,
    };
  }, [rows]);

  const filtered = useMemo(() => {
    return rows.filter((row) => {
      if (statusFilter === 'ACTIVE' && row.sessionStatus !== 'ACTIVE') return false;
      if (
        statusFilter !== 'ALL' &&
        statusFilter !== 'ACTIVE' &&
        row.attendanceStatus !== statusFilter &&
        row.sessionStatus !== statusFilter
      ) {
        return false;
      }
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        if (
          !row.studentName.toLowerCase().includes(q) &&
          !row.studentId.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [rows, statusFilter, search]);

  const handleReview = async (studentId: string, newStatus: 'PRESENT' | 'ABSENT') => {
    setReviewError(null);
    try {
      await fiveCheckAttendanceEngine.reviewPendingAttendance(
        studentId,
        today,
        newStatus,
        reviewReason,
        currentUser
      );
      setReviewTarget(null);
      setReviewReason('');
      await loadOversight();
    } catch (err: any) {
      setReviewError(err?.message || 'Review failed.');
    }
  };

  const summaryText = useMemo(() => {
    if (rows.length === 0) return 'No active sessions right now';
    const parts: string[] = [];
    if (counts.connected > 0) parts.push(`${counts.connected} Connected`);
    if (counts.offline > 0) parts.push(`${counts.offline} Offline`);
    if (counts.present > 0) parts.push(`${counts.present} Present`);
    if (counts.absent > 0) parts.push(`${counts.absent} Outside`);
    if (counts.pending > 0) parts.push(`${counts.pending} Needs Review`);
    if (counts.completed > 0) parts.push(`${counts.completed} Completed`);
    return parts.length > 0 ? parts.join(' • ') : `${rows.length} Sessions`;
  }, [rows.length, counts]);

  const visibleFilters = useMemo(() => {
    const items: Array<{ key: 'ALL' | 'ACTIVE' | SessionAttendanceStatus; label: string; count?: number }> = [
      { key: 'ALL', label: 'All', count: counts.total },
    ];
    if (counts.active > 0 || statusFilter === 'ACTIVE') items.push({ key: 'ACTIVE', label: 'Active', count: counts.active });
    if (counts.present > 0 || statusFilter === 'PRESENT') items.push({ key: 'PRESENT', label: 'Present', count: counts.present });
    if (counts.absent > 0 || statusFilter === 'ABSENT') items.push({ key: 'ABSENT', label: 'Outside', count: counts.absent });
    if (counts.pending > 0 || statusFilter === 'PENDING_REVIEW') items.push({ key: 'PENDING_REVIEW', label: 'Needs Review', count: counts.pending });
    if (counts.completed > 0 || statusFilter === 'COMPLETED') items.push({ key: 'COMPLETED', label: 'Completed', count: counts.completed });
    return items;
  }, [counts, statusFilter]);

  return (
    <div className="w-full min-w-0 bg-white rounded-xl border border-neutral-200 p-4 sm:p-5 space-y-3.5">
      <div className="flex flex-col gap-3 border-b border-neutral-100 pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-neutral-900 flex items-center gap-2 break-words">
              <ShieldCheck className="w-4 h-4 text-[#3A4482] shrink-0" />
              <span>{title}</span>
            </h3>
            <p className="text-xs text-neutral-500 mt-0.5">{summaryText}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            {canTriggerHodCheck && (
              <button
                type="button"
                onClick={() => openHodCheckModal()}
                className="flex-1 sm:flex-none min-h-[38px] px-3 py-1.5 rounded-lg bg-[#3A4482] hover:bg-[#2D3566] text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-2xs transition-colors"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Schedule Check</span>
              </button>
            )}
            <button
              type="button"
              disabled={loadingOversight}
              onClick={() => void loadOversight()}
              className="flex-1 sm:flex-none min-h-[38px] px-3 py-1.5 rounded-lg border border-neutral-200 bg-neutral-50 hover:bg-neutral-100 text-xs font-medium text-neutral-700 flex items-center justify-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingOversight ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {(rows.length > 3 || search.trim().length > 0 || visibleFilters.length > 2) && (
          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            {(rows.length > 3 || search.trim().length > 0) && (
              <div className="relative w-full sm:w-56">
                <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-2.5" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search active session..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-neutral-200 bg-white focus:outline-none focus:border-[#3A4482]"
                />
              </div>
            )}
            {visibleFilters.length > 2 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {visibleFilters.map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setStatusFilter(f.key)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-all ${
                      statusFilter === f.key
                        ? 'bg-[#3A4482] text-white border-[#3A4482]'
                        : 'bg-neutral-50 text-neutral-700 border-neutral-200 hover:bg-neutral-100'
                    }`}
                  >
                    {f.label}{f.count !== undefined ? ` (${f.count})` : ''}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Collapsible Alerts Pill (Hidden by default to keep dashboard clean) */}
      {backendAlerts.length > 0 && (
        <div className="rounded-xl border border-amber-200/80 bg-amber-50/40 overflow-hidden">
          <button
            type="button"
            onClick={() => setShowAlerts((prev) => !prev)}
            className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold text-amber-900 hover:bg-amber-50/80 transition-colors"
          >
            <span className="flex items-center gap-2">
              <BellRing className="w-3.5 h-3.5 text-amber-700" />
              <span>Alerts ({backendAlerts.length})</span>
              <span className="text-[11px] font-normal text-amber-700/80">
                — Tap to {showAlerts ? 'hide' : 'view'} recent location notices
              </span>
            </span>
            {showAlerts ? (
              <ChevronUp className="w-4 h-4 text-amber-700" />
            ) : (
              <ChevronDown className="w-4 h-4 text-amber-700" />
            )}
          </button>

          {showAlerts && (
            <div className="px-3.5 pb-3 space-y-1.5 max-h-48 overflow-y-auto border-t border-amber-200/60 pt-2">
              {backendAlerts.slice(0, 6).map((a) => (
                <div
                  key={a.id}
                  className="text-xs bg-white px-3 py-2 rounded-lg border border-amber-200/70 flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-neutral-900">{a.student_name || 'Student'}</span>
                    <span className="text-neutral-400">•</span>
                    <span
                      className={`font-medium ${
                        a.verification_result?.includes('OUTSIDE') ? 'text-rose-700' : 'text-amber-800'
                      }`}
                    >
                      {friendlyAlertLabel(a.verification_result)}
                    </span>
                    {a.distance_meters !== null && a.distance_meters !== undefined && (
                      <span className="text-neutral-500">({formatFriendlyDistance(a.distance_meters)} away)</span>
                    )}
                  </div>
                  {a.verified_at && (
                    <span className="text-[11px] text-neutral-400">
                      {new Date(a.verified_at).toLocaleString([], {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Session & 3-Check Progress Rows */}
      {filtered.length === 0 ? (
        <div className="text-center py-8 text-xs text-neutral-500">
          No active or historical student sessions match the selected filter.
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((row) => {
            const connClasses = row.isConnected
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-neutral-100 text-neutral-600 border-neutral-300';

            const outcomeLabel =
              row.attendanceStatus === 'ABSENT'
                ? 'Outside Geofence'
                : row.attendanceStatus === 'PENDING_REVIEW'
                ? 'Needs Review'
                : row.attendanceStatus === 'PRESENT'
                ? 'Present'
                : row.sessionStatus === 'COMPLETED'
                ? 'Completed'
                : null;

            const outcomeClasses =
              row.attendanceStatus === 'ABSENT'
                ? 'bg-rose-50 text-rose-800 border-rose-200'
                : row.attendanceStatus === 'PENDING_REVIEW'
                ? 'bg-amber-50 text-amber-800 border-amber-200'
                : row.attendanceStatus === 'PRESENT'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-neutral-100 text-neutral-700 border-neutral-200';

            return (
              <div
                key={row.key}
                className="p-3.5 rounded-xl border border-neutral-200 bg-neutral-50/40 space-y-2.5"
              >
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-neutral-900">
                      <span>{row.studentName}</span>
                      <span className="font-mono font-medium text-neutral-500">({row.studentId})</span>
                    </div>
                    <div className="text-[11px] text-neutral-500 break-words mt-0.5">
                      {row.startedAt
                        ? `Started ${new Date(row.startedAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}`
                        : row.sessionDate}
                      {row.endedAt &&
                        ` – ${new Date(row.endedAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}`}
                      {row.checks.length > 0 && ` • ${row.completedChecks} of ${row.checks.length} checks done`}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border inline-flex items-center gap-1.5 ${connClasses}`}
                    >
                      {row.isConnected ? (
                        <Activity className="w-3 h-3" />
                      ) : (
                        <span className="w-2 h-2 rounded-full bg-neutral-400" />
                      )}
                      <span>{row.isConnected ? 'Online' : 'Offline'}</span>
                    </span>

                    {outcomeLabel && (
                      <span
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border ${outcomeClasses}`}
                      >
                        {outcomeLabel}
                      </span>
                    )}

                    {canTriggerHodCheck && row.sessionStatus !== 'COMPLETED' && (
                      <button
                        type="button"
                        onClick={() => openHodCheckModal(row.studentId)}
                        className="px-2.5 py-1 rounded-lg border border-[#3A4482]/30 bg-[#3A4482]/5 hover:bg-[#3A4482]/10 text-[#3A4482] text-[11px] font-semibold inline-flex items-center gap-1 transition-colors"
                      >
                        <Send className="w-3 h-3" />
                        <span>Check Now</span>
                      </button>
                    )}

                    {row.attendanceStatus === 'PENDING_REVIEW' && (
                      <button
                        type="button"
                        onClick={() => {
                          setReviewTarget(reviewTarget === row.studentId ? null : row.studentId);
                          setReviewError(null);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-[#3A4482] text-white text-[11px] font-semibold hover:bg-[#2D3566]"
                      >
                        Review
                      </button>
                    )}
                  </div>
                </div>

                {/* Simple Check Status Pills */}
                {row.checks.length > 0 && (
                  row.checks.every((c: any) => c.status === 'CANCELLED') ? (
                    <div className="text-[11px] text-neutral-500">
                      Session ended before scheduled checks were completed.
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {row.checks.map((chk: any, idx: number) => {
                        const lbl = friendlyCheckLabel(chk.resultState, chk.status);
                        const chipStyle =
                          chk.resultState === 'WITHIN_GEOFENCE'
                            ? 'border-emerald-200 bg-emerald-50/60 text-emerald-800'
                            : chk.resultState === 'OUTSIDE_GEOFENCE'
                            ? 'border-rose-200 bg-rose-50/60 text-rose-800'
                            : chk.status === 'OPEN' || chk.status === 'WAITING'
                            ? 'border-[#3A4482]/30 bg-[#3A4482]/5 text-[#3A4482]'
                            : chk.resultState
                            ? 'border-amber-200 bg-amber-50/60 text-amber-800'
                            : 'border-neutral-200 bg-white text-neutral-600';
                        return (
                          <div
                            key={chk.id}
                            className={`px-2.5 py-1 rounded-full border text-[11px] inline-flex items-center gap-1.5 ${chipStyle}`}
                          >
                            {chk.resultState === 'WITHIN_GEOFENCE' ? (
                              <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />
                            ) : chk.resultState === 'OUTSIDE_GEOFENCE' ? (
                              <XCircle className="w-3 h-3 text-rose-600 shrink-0" />
                            ) : chk.resultState ? (
                              <AlertTriangle className="w-3 h-3 text-amber-600 shrink-0" />
                            ) : (
                              <Clock className="w-3 h-3 opacity-60 shrink-0" />
                            )}
                            <span className="font-semibold">#{idx + 1}</span>
                            <span>{lbl}</span>
                            {chk.completedAt && (
                              <span className="opacity-70 text-[10px]">
                                • {new Date(chk.completedAt).toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )
                )}

              {reviewTarget === row.studentId && (
                <div className="p-3 rounded-xl bg-white border border-neutral-200 space-y-2">
                  <div className="text-[11px] font-semibold text-neutral-800">
                    Authorized Attendance Exception Review (Immutable Audit Logged)
                  </div>
                  <input
                    type="text"
                    value={reviewReason}
                    onChange={(e) => setReviewReason(e.target.value)}
                    placeholder="Enter documented justification (min 5 characters)..."
                    className="w-full px-3 py-1.5 text-xs rounded-lg border border-neutral-200 focus:outline-none focus:border-[#3A4482]"
                  />
                  {reviewError && <div className="text-[11px] text-rose-600">{reviewError}</div>}
                  <div className="flex items-center space-x-2">
                    <button
                      type="button"
                      onClick={() => handleReview(row.studentId, 'PRESENT')}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-700"
                    >
                      Approve Present
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReview(row.studentId, 'ABSENT')}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-[11px] font-semibold hover:bg-rose-700"
                    >
                      Mark Absent
                    </button>
                  </div>
                </div>
              )}
            </div>
            );
          })}
        </div>
      )}
      {/* HOD Manual Student Schedule Check Modal */}
      {showHodCheckModal && canTriggerHodCheck && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-neutral-900/50 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-md w-full max-h-[88dvh] overflow-y-auto p-5 sm:p-6 shadow-lg border border-neutral-200 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-neutral-900 flex items-center gap-2">
                  <Send className="w-4 h-4 text-[#3A4482]" />
                  <span>HOD Student Schedule Check</span>
                </h4>
                <p className="text-xs text-neutral-500 mt-0.5">
                  Trigger an immediate live geofence verification or schedule one for a specific student.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowHodCheckModal(false)}
                className="p-1 rounded-lg text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {hodCheckFeedback && (
              <div
                className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
                  hodCheckFeedback.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
              >
                {hodCheckFeedback.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                )}
                <span>{hodCheckFeedback.text}</span>
              </div>
            )}

            <form onSubmit={handleSubmitHodCheck} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-neutral-700 mb-1">Select Student</label>
                <select
                  value={hodCheckStudentId}
                  onChange={(e) => setHodCheckStudentId(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-neutral-200 bg-white text-neutral-900 focus:outline-none focus:border-[#3A4482]"
                  required
                >
                  {students.length === 0 && rows.length === 0 && (
                    <option value="">No students available</option>
                  )}
                  {students.map((st) => (
                    <option key={st.studentId} value={st.studentId}>
                      {st.studentName} ({st.studentId})
                    </option>
                  ))}
                  {rows
                    .filter((r) => !students.some((st) => st.studentId === r.studentId))
                    .map((r) => (
                      <option key={r.studentId} value={r.studentId}>
                        {r.studentName} ({r.studentId})
                      </option>
                    ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-neutral-700 mb-1">Trigger Timing</label>
                  <select
                    value={hodCheckDelay}
                    onChange={(e) => setHodCheckDelay(Number(e.target.value))}
                    className="w-full p-2.5 rounded-xl border border-neutral-200 bg-white text-neutral-900 focus:outline-none focus:border-[#3A4482]"
                  >
                    <option value={0}>Immediately (Now)</option>
                    <option value={5}>In 5 minutes</option>
                    <option value={15}>In 15 minutes</option>
                    <option value={30}>In 30 minutes</option>
                    <option value={60}>In 60 minutes</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-neutral-700 mb-1">Response Window</label>
                  <select
                    value={hodCheckWindow}
                    onChange={(e) => setHodCheckWindow(Number(e.target.value))}
                    className="w-full p-2.5 rounded-xl border border-neutral-200 bg-white text-neutral-900 focus:outline-none focus:border-[#3A4482]"
                  >
                    <option value={10}>10 minutes</option>
                    <option value={15}>15 minutes</option>
                    <option value={20}>20 minutes</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-neutral-700 mb-1">Note / Reason (Optional)</label>
                <input
                  type="text"
                  value={hodCheckReason}
                  onChange={(e) => setHodCheckReason(e.target.value)}
                  placeholder="e.g., Clinical ward spot verification"
                  className="w-full p-2.5 rounded-xl border border-neutral-200 bg-white text-neutral-900 focus:outline-none focus:border-[#3A4482]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={isTriggeringCheck}
                  onClick={() => setShowHodCheckModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-medium text-neutral-600 hover:bg-neutral-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isTriggeringCheck || !hodCheckStudentId}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#3A4482] text-white hover:bg-[#2D3566] disabled:opacity-60 inline-flex items-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    {isTriggeringCheck
                      ? 'Submitting...'
                      : hodCheckDelay === 0
                      ? 'Trigger Check Now'
                      : 'Schedule Check'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
