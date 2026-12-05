import React, { useState, useEffect } from 'react';
import { 
  Plus, 
  TrendingUp, 
  FileText, 
  Calendar, 
  Users, 
  CheckCircle2, 
  AlertTriangle,
  Clock,
  MapPin,
  Building2,
  ShieldCheck,
  Check,
  Download,
  Briefcase,
  Compass,
  ArrowRight,
  Megaphone
} from 'lucide-react';
import { StudentRecord } from '../data/initialData';
import { AuthUser } from '../core/auth/authUser';
import { internshipRepository } from '../core/repository/internshipRepository';
import { locationRepository } from '../core/repository/locationRepository';
import { studentPermissionStatusService, PermissionState } from '../core/privacy/studentPermissionStatus';
import { InstitutionalReportExportModal } from './analytics/InstitutionalReportExportModal';
import { FiveCheckVerificationCard } from './attendance/FiveCheckVerificationCard';
import { ProfileSettingsView } from './profile/ProfileSettingsView';
import { NoticeBoardView } from './notices/NoticeBoardView';
import { NoticeNotificationPopup } from './notices/NoticeNotificationPopup';

interface StudentDashboardProps {
  currentUser: AuthUser;
  studentData: StudentRecord;
  onSubmitDailyLog: (work: string, hours: number, status: StudentRecord['status'], blocker?: string) => Promise<void>;
  isSubmitting: boolean;
}

const STATUS_CONFIG: Record<string, { label: string; bg: string; border: string }> = {
  onTrack: { label: 'On Track', bg: 'bg-neutral-50 text-neutral-800', border: 'border-neutral-200' },
  inProgress: { label: 'In Progress', bg: 'bg-neutral-50 text-neutral-800', border: 'border-neutral-200' },
  delayed: { label: 'Delayed', bg: 'bg-neutral-50 text-neutral-800', border: 'border-neutral-200' },
  blocked: { label: 'Blocked', bg: 'bg-neutral-50 text-neutral-800', border: 'border-neutral-200' },
  inactive: { label: 'Inactive', bg: 'bg-neutral-100 text-neutral-700', border: 'border-neutral-300' },
  completed: { label: 'Completed', bg: 'bg-neutral-50 text-neutral-800', border: 'border-neutral-200' },
};

export const StudentDashboard: React.FC<StudentDashboardProps> = ({
  currentUser,
  studentData,
  onSubmitDailyLog,
  isSubmitting,
}) => {
  const [activeTab, setActiveTab] = useState<'overview' | 'log' | 'notices' | 'profile'>('overview');
  const [work, setWork] = useState('');
  const [hours, setHours] = useState('8');
  const [status, setStatus] = useState<StudentRecord['status']>('onTrack');
  const [blocker, setBlocker] = useState('');
  const [showSuccess, setShowSuccess] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [missingPermissions, setMissingPermissions] = useState<string[]>([]);

  useEffect(() => {
    let cancelled = false;
    let permStatusObj: PermissionStatus | null = null;

    const checkPermissions = async () => {
      let locPerm: PermissionState = 'prompt';
      let notifPerm: PermissionState = 'prompt';
      let gpsOk = false;

      try {
        if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
          const geoStatus = await navigator.permissions.query({ name: 'geolocation' as PermissionName });
          permStatusObj = geoStatus;
          locPerm = geoStatus.state as PermissionState;
        }
      } catch {
        // Ignore unsupported permissions query
      }

      if (locPerm === 'granted' && typeof navigator !== 'undefined' && navigator.geolocation) {
        gpsOk = await new Promise<boolean>((resolve) => {
          navigator.geolocation.getCurrentPosition(
            () => resolve(true),
            (err) => {
              if (err.code === err.PERMISSION_DENIED) {
                locPerm = 'denied';
              }
              resolve(false);
            },
            { enableHighAccuracy: false, timeout: 5000, maximumAge: 60000 }
          );
        });
      }

      try {
        if (typeof Notification !== 'undefined') {
          notifPerm = Notification.permission === 'granted'
            ? 'granted'
            : Notification.permission === 'denied'
            ? 'denied'
            : 'prompt';
        }
      } catch {
        // Ignore
      }

      if (cancelled) return;

      const report = {
        studentId: studentData.studentId,
        studentName: studentData.studentName,
        departmentCode: studentData.departmentCode || studentData.dept || 'UNASSIGNED',
        locationPermission: locPerm,
        gpsEnabled: gpsOk,
        backgroundLocation: locPerm,
        notificationsPermission: notifPerm,
        updatedAt: new Date().toISOString(),
      };
      studentPermissionStatusService.reportStudentPermissions(report);
      setMissingPermissions(studentPermissionStatusService.getMissingPermissionsList(report));
    };

    void checkPermissions().then(() => {
      if (permStatusObj && !cancelled) {
        permStatusObj.onchange = () => void checkPermissions();
      }
    });

    const onVisibility = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void checkPermissions();
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibility);
    }
    const interval = setInterval(() => void checkPermissions(), 60000);

    return () => {
      cancelled = true;
      clearInterval(interval);
      if (permStatusObj) permStatusObj.onchange = null;
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibility);
      }
    };
  }, [studentData.studentId, studentData.studentName, studentData.departmentCode, studentData.dept]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!work.trim()) return;

    await onSubmitDailyLog(work, parseFloat(hours) || 8, status, blocker);
    setWork('');
    setBlocker('');
    setShowSuccess(true);
    setTimeout(() => setShowSuccess(false), 4000);
    setActiveTab('overview');
  };

  const statusConfig = STATUS_CONFIG[studentData.status] || STATUS_CONFIG.onTrack;

  const activeAssignment = internshipRepository.getActiveAssignmentForStudent(studentData.studentId, currentUser);
  const location = studentData.internshipLocationId 
    ? locationRepository.getLocationById(studentData.internshipLocationId)
    : (activeAssignment ? locationRepository.getLocationById(activeAssignment.locationId) : null);

  return (
    <div className="space-y-6">
      <NoticeNotificationPopup
        currentUser={currentUser}
        onOpenNoticeBoard={() => setActiveTab('notices')}
      />
      {/* Missing Permission Warning for Student */}
      {missingPermissions.length > 0 && (
        <div className="p-3.5 rounded-xl bg-neutral-50 border border-[#DBA328] text-xs flex items-center justify-between gap-3">
          <div className="flex items-center space-x-2 text-neutral-900">
            <AlertTriangle className="w-4 h-4 text-[#DBA328] shrink-0" />
            <span>
              Missing required permissions: <strong>{missingPermissions.join(', ')}</strong>. Please enable them so your 3 daily random attendance checks can run. This status is visible to your Mentor and HOD.
            </span>
          </div>
        </div>
      )}

      {/* Top Header & Navigation Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-neutral-200 gap-3">
        <div className="grid grid-cols-2 sm:inline-flex items-center gap-1 bg-neutral-100 p-1 rounded-xl w-full sm:w-fit max-w-full">
          <button
            onClick={() => setActiveTab('overview')}
            className={`w-full sm:w-auto min-w-0 px-2 sm:px-3.5 py-2 sm:py-1.5 rounded-lg text-xs font-semibold truncate text-center transition-all ${
              activeTab === 'overview'
                ? 'bg-white text-neutral-900 shadow-xs'
                : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            Overview
          </button>
          <button
            onClick={() => setActiveTab('log')}
            className={`w-full sm:w-auto min-w-0 px-2 sm:px-3.5 py-2 sm:py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1 ${
              activeTab === 'log'
                ? 'bg-white text-neutral-900 shadow-xs'
                : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            <Plus className="w-3.5 h-3.5 text-neutral-900 shrink-0" />
            <span className="truncate">Submit Log</span>
          </button>
          <button
            onClick={() => setActiveTab('notices')}
            className={`w-full sm:w-auto min-w-0 px-2 sm:px-3.5 py-2 sm:py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1 ${
              activeTab === 'notices'
                ? 'bg-white text-neutral-900 shadow-xs'
                : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            <Megaphone className="w-3.5 h-3.5 text-neutral-900 shrink-0" />
            <span className="truncate">Notice Board</span>
          </button>
          <button
            onClick={() => setActiveTab('profile')}
            className={`w-full sm:w-auto min-w-0 px-2 sm:px-3.5 py-2 sm:py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1 ${
              activeTab === 'profile'
                ? 'bg-white text-neutral-900 shadow-xs'
                : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            <Users className="w-3.5 h-3.5 text-neutral-900 shrink-0" />
            <span className="truncate">Profile</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setIsExportModalOpen(true)}
            className="px-3.5 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 text-xs font-semibold flex items-center space-x-1.5 transition-all shadow-xs"
          >
            <Download className="w-3.5 h-3.5 text-neutral-500" />
            <span>Export Report</span>
          </button>
          <div className="text-xs text-neutral-600 flex items-center space-x-1.5 bg-neutral-100 px-3 py-1.5 rounded-xl">
            <span className="w-2 h-2 rounded-full bg-neutral-700"></span>
            <span>Faculty Guide: <strong>{studentData.mentor}</strong></span>
          </div>
        </div>
      </div>

      {showSuccess && (
        <div className="p-4 rounded-xl bg-neutral-50 border border-neutral-200 text-neutral-800 text-sm flex items-center justify-between">
          <div className="flex items-center space-x-2.5">
            <CheckCircle2 className="w-5 h-5 text-neutral-900 shrink-0" />
            <span>Daily work log submitted successfully to your faculty mentor.</span>
          </div>
          <button onClick={() => setShowSuccess(false)} className="text-neutral-800 font-semibold text-xs hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* VIEW 1: OVERVIEW */}
      {activeTab === 'notices' && (
        <NoticeBoardView currentUser={currentUser} />
      )}

      {activeTab === 'profile' && (
        <ProfileSettingsView currentUser={currentUser} />
      )}

      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* Welcome Profile Banner */}
          <div className="bg-white rounded-2xl p-6 border border-neutral-200/80 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-5">
            <div className="flex items-center space-x-4">
              <div className="w-14 h-14 rounded-2xl bg-neutral-50 text-neutral-800 flex items-center justify-center font-bold text-xl border border-neutral-100">
                {studentData.studentName.slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg sm:text-xl font-bold text-neutral-900 break-words">
                    {studentData.studentName}
                  </h2>
                  <span className="text-xs text-neutral-500 font-mono">({studentData.studentId})</span>
                  <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${statusConfig.bg} border ${statusConfig.border}`}>
                    {statusConfig.label}
                  </span>
                </div>
                <p className="text-xs text-neutral-500 mt-1 flex items-center space-x-2 flex-wrap">
                  <span>Department of {studentData.dept}</span>
                  <span>•</span>
                  <span>{studentData.year}</span>
                  <span>•</span>
                  <span className="font-medium text-neutral-700">Host Company: <strong>{studentData.company}</strong></span>
                </p>
              </div>
            </div>

            <button
              onClick={() => setActiveTab('log')}
              className="inline-flex items-center justify-center px-4 py-2.5 rounded-xl bg-neutral-900 text-white text-xs font-semibold hover:bg-neutral-800 transition-colors shadow-xs"
            >
              <Plus className="w-4 h-4 mr-1.5" />
              <span>Log Today's Work</span>
            </button>
          </div>

          {/* 3 Clean Metric Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white p-4 rounded-xl border border-neutral-200/80">
              <div className="flex items-center justify-between text-neutral-500 mb-1.5">
                <span className="text-xs font-medium">Progress</span>
                <TrendingUp className="w-4 h-4 text-neutral-800" />
              </div>
              <div className="text-xl font-bold text-neutral-900">{studentData.progress}%</div>
              <div className="w-full bg-neutral-100 h-1.5 rounded-full mt-2.5 overflow-hidden">
                <div className="bg-[#3A4482] h-full rounded-full transition-all duration-500" style={{ width: `${studentData.progress}%` }}></div>
              </div>
            </div>

            <div className="bg-white p-4 rounded-xl border border-neutral-200/80">
              <div className="flex items-center justify-between text-neutral-500 mb-1.5">
                <span className="text-xs font-medium">Logged Hours</span>
                <Clock className="w-4 h-4 text-neutral-700" />
              </div>
              <div className="text-xl font-bold text-neutral-900">{studentData.hours || 0} hrs</div>
              <p className="text-xs text-neutral-500 mt-1">Daily target: 8 hrs/day</p>
            </div>

            <div className="bg-white p-4 rounded-xl border border-neutral-200/80">
              <div className="flex items-center justify-between text-neutral-500 mb-1.5">
                <span className="text-xs font-medium">Mentor</span>
                <Users className="w-4 h-4 text-neutral-700" />
              </div>
              <div className="text-sm font-bold text-neutral-900 truncate">{studentData.mentor}</div>
              <p className="text-xs text-neutral-500 mt-1 truncate">{studentData.dept}</p>
            </div>
          </div>

          {/* Phase 42: Live Geofence Verification & 5 Randomized Checks */}
          <FiveCheckVerificationCard
            currentUser={currentUser}
            studentId={studentData.studentId || currentUser.studentId || currentUser.id}
          />

          {/* Placement & Geofence Details */}
          <div className="bg-white rounded-xl p-4 sm:p-6 border border-neutral-200/80 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-neutral-200">
              <div className="flex items-center space-x-3">
                <div className="w-9 h-9 rounded-lg bg-neutral-50 text-neutral-900 flex items-center justify-center font-bold">
                  <Building2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-neutral-900">
                    {activeAssignment?.companyName || studentData.company}
                  </h3>
                  <p className="text-xs text-neutral-500">
                    Designation: <span className="text-neutral-800 font-medium">{activeAssignment?.roleTitle || studentData.role}</span>
                  </p>
                </div>
              </div>
              <div className="px-3 py-1 rounded-full text-xs font-semibold bg-neutral-50 text-neutral-800 border border-neutral-200 flex items-center space-x-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-neutral-700"></span>
                <span>Verified Placement</span>
              </div>
            </div>

            {/* Grid */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div className="p-4 rounded-xl bg-neutral-50/70 border border-neutral-200/80 space-y-1.5">
                <div className="flex items-center text-neutral-500 space-x-1.5 font-medium">
                  <MapPin className="w-4 h-4 text-neutral-900" />
                  <span>Workplace Facility</span>
                </div>
                <div className="font-semibold text-neutral-900 truncate">
                  {location?.locationName || activeAssignment?.locationName || 'Institutional Host Facility'}
                </div>
                <p className="text-neutral-500 text-[11px] line-clamp-2">
                  {location?.address || activeAssignment?.locationAddress || 'Campus Designated Hub'}
                </p>
                <div className="pt-1 text-[11px] text-neutral-800 font-semibold">
                  Geofence: {location?.geofenceRadiusMeters || activeAssignment?.geofenceRadiusMeters || locationRepository.getPermanentInstitutionalGeofence().geofenceRadiusMeters}m radius
                </div>
              </div>

              <div className="p-4 rounded-xl bg-neutral-50/70 border border-neutral-200/80 space-y-1.5">
                <div className="flex items-center text-neutral-500 space-x-1.5 font-medium">
                  <Clock className="w-4 h-4 text-neutral-900" />
                  <span>Work Schedule</span>
                </div>
                <div className="font-semibold text-neutral-900">
                  {activeAssignment?.monitoringSchedule.startTime || location?.monitoringStartTime || '09:00:00'} – {activeAssignment?.monitoringSchedule.endTime || location?.monitoringEndTime || '17:00:00'}
                </div>
                <p className="text-neutral-500 text-[11px]">
                  Required Daily: <strong>{activeAssignment?.monitoringSchedule.requiredDailyHours || 8.0} hours</strong>
                </p>
                <div className="pt-1 text-[11px] text-neutral-800 font-medium flex items-center space-x-1">
                  <Check className="w-3.5 h-3.5" />
                  <span>Standard Shift Active</span>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-neutral-50/70 border border-neutral-200/80 space-y-1.5">
                <div className="flex items-center text-neutral-500 space-x-1.5 font-medium">
                  <Calendar className="w-4 h-4 text-neutral-900" />
                  <span>Duration</span>
                </div>
                <div className="font-semibold text-neutral-900">
                  {activeAssignment?.startDate || studentData.internshipStartDate || '2026-01-05'} to {activeAssignment?.endDate || studentData.internshipEndDate || '2026-06-30'}
                </div>
                <p className="text-neutral-500 text-[11px]">
                  Assigned Guide: <strong>{activeAssignment?.mentorName || studentData.mentor}</strong>
                </p>
                <div className="pt-1 text-[11px] text-neutral-400 font-mono">
                  ID: {activeAssignment?.id || 'INST-ASGN-01'}
                </div>
              </div>
            </div>
          </div>

          {/* Activity Stream */}
          <div className="bg-white rounded-xl p-4 sm:p-6 border border-neutral-200/80 shadow-xs">
            <h3 className="font-bold text-sm text-neutral-900 mb-3">Latest Logged Activity</h3>
            <div className="p-4 rounded-xl border border-neutral-200 bg-neutral-50/50 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center space-x-2">
                  <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${statusConfig.bg} border ${statusConfig.border}`}>
                    {statusConfig.label}
                  </span>
                  <span className="text-xs text-neutral-400">• {studentData.time || 'Today'}</span>
                </div>
                <span className="text-xs font-medium text-neutral-600">{studentData.hours || 8} hrs logged</span>
              </div>
              <p className="text-sm text-neutral-800 leading-relaxed">{studentData.work}</p>
              {studentData.blocker && (
                <div className="p-2.5 rounded-lg bg-neutral-50 text-neutral-800 text-xs font-medium flex items-center space-x-2 border border-neutral-100">
                  <AlertTriangle className="w-3.5 h-3.5 text-neutral-900 shrink-0" />
                  <span>Blocker: {studentData.blocker}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* VIEW 3: LOG DAILY WORK */}
      {activeTab === 'log' && (
        <div className="bg-white p-5 sm:p-7 rounded-xl border border-neutral-200/80 shadow-xs max-w-2xl mx-auto space-y-5">
          <div>
            <h3 className="font-bold text-lg text-neutral-900">Submit Daily Work Log</h3>
            <p className="text-xs text-neutral-500 mt-0.5">
              Updates are sent directly to your faculty guide (<strong>{studentData.mentor}</strong>).
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                Work Completed Today <span className="text-neutral-700">*</span>
              </label>
              <textarea
                value={work}
                onChange={(e) => setWork(e.target.value)}
                placeholder="Describe clinical duties, ward rounds, procedures observed, or supervisor feedback..."
                rows={4}
                className="w-full p-3 text-sm rounded-xl border border-neutral-200 focus:outline-none focus:ring-2 focus:ring-neutral-700/20 focus:border-[#3A4482] transition-all text-neutral-800 placeholder-neutral-400"
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1.5">Status</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as any)}
                  className="w-full p-2.5 text-sm rounded-xl border border-neutral-200 bg-white focus:outline-none focus:ring-2 focus:ring-neutral-700/20 focus:border-[#3A4482] transition-all text-neutral-800"
                >
                  <option value="onTrack">On Track</option>
                  <option value="inProgress">In Progress</option>
                  <option value="delayed">Delayed</option>
                  <option value="blocked">Blocked</option>
                  <option value="completed">Completed</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1.5">Hours Logged</label>
                <input
                  type="number"
                  step="0.5"
                  min="1"
                  max="16"
                  value={hours}
                  onChange={(e) => setHours(e.target.value)}
                  className="w-full p-2.5 text-sm rounded-xl border border-neutral-200 focus:outline-none focus:ring-2 focus:ring-neutral-700/20 focus:border-[#3A4482] transition-all text-neutral-800"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                Blockers / Challenges (Optional)
              </label>
              <input
                type="text"
                value={blocker}
                onChange={(e) => setBlocker(e.target.value)}
                placeholder="e.g. Awaiting ward posting schedule, supervisor verification..."
                className="w-full p-2.5 text-sm rounded-xl border border-neutral-200 focus:outline-none focus:ring-2 focus:ring-neutral-700/20 focus:border-[#3A4482] transition-all text-neutral-800 placeholder-neutral-400"
              />
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-3 bg-[#3A4482] text-white font-semibold rounded-xl hover:bg-neutral-800 transition-all shadow-xs disabled:opacity-60 text-sm"
              >
                {isSubmitting ? 'Submitting Log...' : 'Submit Progress Log'}
              </button>
            </div>
          </form>
        </div>
      )}

      {isExportModalOpen && (
        <InstitutionalReportExportModal
          isOpen={isExportModalOpen}
          onClose={() => setIsExportModalOpen(false)}
          currentUser={currentUser}
          defaultReportType="student_dossier"
        />
      )}
    </div>
  );
};
