import React, { useState, useEffect, useMemo } from 'react';
import { CheckCircle2, XCircle, AlertTriangle, Clock, ShieldCheck, Search } from 'lucide-react';
import { AuthUser } from '../../core/auth/authUser';
import { StudentRecord } from '../../data/initialData';
import {
  fiveCheckAttendanceEngine,
  SessionAttendanceStatus,
} from '../../core/attendance/fiveCheckAttendanceEngine';

interface SupervisorFiveCheckPanelProps {
  currentUser: AuthUser;
  students: StudentRecord[];
  title?: string;
}

export const SupervisorFiveCheckPanel: React.FC<SupervisorFiveCheckPanelProps> = ({
  currentUser,
  students,
  title = '5-Check Geofence Verification & Attendance Review',
}) => {
  const today = new Date().toISOString().slice(0, 10);
  const [version, setVersion] = useState(0);
  const [statusFilter, setStatusFilter] = useState<'ALL' | SessionAttendanceStatus>('ALL');
  const [search, setSearch] = useState('');
  const [reviewTarget, setReviewTarget] = useState<string | null>(null);
  const [reviewReason, setReviewReason] = useState('');
  const [reviewError, setReviewError] = useState<string | null>(null);

  useEffect(() => {
    return fiveCheckAttendanceEngine.subscribe(() => setVersion((v) => v + 1));
  }, []);

  const rows = useMemo(() => {
    return students.map((s) => {
      const progress = fiveCheckAttendanceEngine.getSupervisorInspectionProgress(
        s.studentId,
        today,
        currentUser
      );
      return { student: s, progress };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [students, today, currentUser, version]);

  const counts = useMemo(() => {
    return {
      total: rows.length,
      present: rows.filter((r) => r.progress.attendanceStatus === 'PRESENT').length,
      absent: rows.filter((r) => r.progress.attendanceStatus === 'ABSENT').length,
      pending: rows.filter((r) => r.progress.attendanceStatus === 'PENDING_REVIEW').length,
      inProgress: rows.filter((r) => r.progress.attendanceStatus === 'IN_PROGRESS').length,
    };
  }, [rows]);

  const filtered = useMemo(() => {
    return rows.filter(({ student, progress }) => {
      if (statusFilter !== 'ALL' && progress.attendanceStatus !== statusFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        if (
          !student.studentName.toLowerCase().includes(q) &&
          !student.studentId.toLowerCase().includes(q)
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
    } catch (err: any) {
      setReviewError(err?.message || 'Review failed.');
    }
  };

  return (
    <div className="w-full min-w-0 bg-white rounded-2xl border border-neutral-200 p-4 sm:p-5 space-y-4">
      <div className="flex flex-col gap-3 border-b border-neutral-100 pb-4">
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-neutral-900 flex items-center space-x-2 break-words">
            <ShieldCheck className="w-4 h-4 text-[#3A4482] shrink-0" />
            <span>{title}</span>
          </h3>
          <p className="text-xs text-neutral-500 mt-1 flex flex-wrap gap-x-2 gap-y-0.5">
            <span>{today}</span>
            <span>• Present: {counts.present}</span>
            <span>• Absent: {counts.absent}</span>
            <span>• Pending: {counts.pending}</span>
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
          <div className="relative w-full sm:w-56">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search student..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-neutral-200 bg-white focus:outline-none focus:border-[#3A4482]"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {(['ALL', 'PRESENT', 'ABSENT', 'PENDING_REVIEW', 'IN_PROGRESS'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setStatusFilter(f)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-all ${
                  statusFilter === f
                    ? 'bg-[#3A4482] text-white border-[#3A4482]'
                    : 'bg-neutral-50 text-neutral-700 border-neutral-200 hover:bg-neutral-100'
                }`}
              >
                {f === 'PENDING_REVIEW' ? 'Pending' : f === 'IN_PROGRESS' ? 'In Progress' : f.charAt(0) + f.slice(1).toLowerCase()}
              </button>
            ))}
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="text-center py-8 text-xs text-neutral-500">
          No students match the selected attendance filter.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map(({ student, progress }) => (
            <div
              key={student.studentId}
              className="p-4 rounded-xl border border-neutral-200 bg-neutral-50/50 space-y-2.5"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-neutral-900">
                    {student.studentName}{' '}
                    <span className="font-mono text-neutral-500">({student.studentId})</span>
                  </div>
                  <div className="text-[11px] text-neutral-500 break-words">
                    {student.departmentCode} • Mentor: {student.mentor || 'Unassigned'} • {progress.completedChecks}/5 checks
                  </div>
                </div>

                <div className="flex items-center space-x-2">
                  <span
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                      progress.attendanceStatus === 'PRESENT'
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : progress.attendanceStatus === 'ABSENT'
                        ? 'bg-rose-50 text-rose-800 border-rose-200'
                        : progress.attendanceStatus === 'PENDING_REVIEW'
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-neutral-100 text-neutral-800 border-neutral-200'
                    }`}
                  >
                    {progress.attendanceStatus.replace('_', ' ')}
                  </span>

                  {progress.attendanceStatus === 'PENDING_REVIEW' && (
                    <button
                      type="button"
                      onClick={() => {
                        setReviewTarget(
                          reviewTarget === student.studentId ? null : student.studentId
                        );
                        setReviewError(null);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[#3A4482] text-white text-[11px] font-semibold hover:bg-[#2D3566]"
                    >
                      Review Case
                    </button>
                  )}
                </div>
              </div>

              {/* 5 Check Chips */}
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                {progress.checks.map((chk) => (
                  <div
                    key={chk.id}
                    className="px-2 py-1.5 rounded-lg border border-neutral-200 bg-white text-[10px] flex items-center justify-between"
                  >
                    <span className="font-semibold text-neutral-700">C{chk.checkIndex}</span>
                    {chk.resultState === 'WITHIN_GEOFENCE' ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    ) : chk.resultState === 'OUTSIDE_GEOFENCE' ? (
                      <XCircle className="w-3.5 h-3.5 text-rose-600" />
                    ) : chk.resultState ? (
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                    ) : (
                      <Clock className="w-3.5 h-3.5 text-neutral-400" />
                    )}
                  </div>
                ))}
              </div>

              {reviewTarget === student.studentId && (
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
                      onClick={() => handleReview(student.studentId, 'PRESENT')}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-700"
                    >
                      Approve Present
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReview(student.studentId, 'ABSENT')}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-[11px] font-semibold hover:bg-rose-700"
                    >
                      Mark Absent
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
