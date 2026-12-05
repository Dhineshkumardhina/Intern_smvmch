import React, { useState, useMemo } from 'react';
import {
  Users,
  Clock,
  Download,
  Megaphone,
  Settings,
} from 'lucide-react';
import { StudentRecord } from '../data/initialData';
import { AuthUser } from '../core/auth/authUser';
import { MentorStudentManagementView } from './mentor/MentorStudentManagementView';
import { MentorAttendanceOverview } from './mentor/MentorAttendanceOverview';
import { internshipRepository } from '../core/repository/internshipRepository';
import { InstitutionalReportExportModal } from './analytics/InstitutionalReportExportModal';
import { SupervisorFiveCheckPanel } from './attendance/SupervisorFiveCheckPanel';
import { ProfileSettingsView } from './profile/ProfileSettingsView';
import { NoticeBoardView } from './notices/NoticeBoardView';
import { NoticeNotificationPopup } from './notices/NoticeNotificationPopup';

interface MentorDashboardProps {
  currentUser: AuthUser;
  assignedStudents: StudentRecord[];
  scopedStudents?: StudentRecord[];
  onReviewStudent?: (studentId: string, remarks: string) => void;
  onRefreshData?: () => void;
}

export const MentorDashboard: React.FC<MentorDashboardProps> = ({
  currentUser,
  assignedStudents,
  scopedStudents,
  onRefreshData,
}) => {
  const [mentorActiveTab, setMentorActiveTab] = useState<
    'management' | 'attendance' | 'notices' | 'profile'
  >('management');
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);

  const mentorDept = currentUser.departmentCode || currentUser.dept?.split(' ')[0] || 'ALLIED';

  // Scoped students within mentor's authorized department or assigned scope
  const effectiveScopedStudents = useMemo(() => {
    if (scopedStudents && scopedStudents.length > 0) return scopedStudents;
    return internshipRepository.getStudentsForMentorScope(currentUser.id, mentorDept, currentUser);
  }, [scopedStudents, currentUser, mentorDept]);

  // Scoped attendance sessions
  const attendanceSessions = useMemo(() => {
    return internshipRepository.getAttendanceSessionsForScope(currentUser.id, mentorDept, currentUser);
  }, [currentUser, mentorDept]);

  return (
    <div className="space-y-5">
      <NoticeNotificationPopup
        currentUser={currentUser}
        onOpenNoticeBoard={() => setMentorActiveTab('notices')}
      />
      {/* Clean Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-neutral-200">
        <div>
          <h2 className="text-xl font-bold text-neutral-900">{currentUser.name}</h2>
          <p className="text-xs text-neutral-500 mt-0.5">
            Faculty Mentor • Department of Allied Sciences •{' '}
            <strong className="text-neutral-700">{assignedStudents.length} Assigned Students</strong>
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsExportModalOpen(true)}
          className="w-fit px-3.5 py-2 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
        >
          <Download className="w-3.5 h-3.5 text-neutral-500" />
          <span>Export Report</span>
        </button>
      </div>

      {/* Essential Navigation Tabs */}
      <div className="grid grid-cols-2 sm:inline-flex sm:flex-wrap items-center gap-1.5 bg-neutral-100 p-1 rounded-xl border border-neutral-200/60 w-full sm:w-fit max-w-full">
        <button
          type="button"
          onClick={() => setMentorActiveTab('management')}
          className={`w-full sm:w-auto min-w-0 px-3 sm:px-4 py-2 text-xs font-semibold rounded-lg transition-all flex items-center justify-center sm:justify-start gap-1.5 ${
            mentorActiveTab === 'management'
              ? 'bg-white text-neutral-900 shadow-xs'
              : 'text-neutral-600 hover:text-neutral-900'
          }`}
        >
          <Users className="w-3.5 h-3.5 text-neutral-900 shrink-0" />
          <span className="truncate">Student Directory</span>
          {effectiveScopedStudents.length > 0 && (
            <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-neutral-200 text-neutral-700 font-bold shrink-0">
              {effectiveScopedStudents.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setMentorActiveTab('attendance')}
          className={`w-full sm:w-auto min-w-0 px-3 sm:px-4 py-2 text-xs font-semibold rounded-lg transition-all flex items-center justify-center sm:justify-start gap-1.5 ${
            mentorActiveTab === 'attendance'
              ? 'bg-white text-neutral-900 shadow-xs'
              : 'text-neutral-600 hover:text-neutral-900'
          }`}
        >
          <Clock className="w-3.5 h-3.5 text-neutral-900 shrink-0" />
          <span className="truncate">Attendance</span>
          {attendanceSessions.length > 0 && (
            <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-neutral-200 text-neutral-700 font-bold shrink-0">
              {attendanceSessions.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setMentorActiveTab('notices')}
          className={`w-full sm:w-auto min-w-0 px-3 sm:px-4 py-2 text-xs font-semibold rounded-lg transition-all flex items-center justify-center sm:justify-start gap-1.5 ${
            mentorActiveTab === 'notices'
              ? 'bg-white text-neutral-900 shadow-xs'
              : 'text-neutral-600 hover:text-neutral-900'
          }`}
        >
          <Megaphone className="w-3.5 h-3.5 text-neutral-900 shrink-0" />
          <span className="truncate">Notice Board</span>
        </button>

        <button
          type="button"
          onClick={() => setMentorActiveTab('profile')}
          className={`w-full sm:w-auto min-w-0 px-3 sm:px-4 py-2 text-xs font-semibold rounded-lg transition-all flex items-center justify-center sm:justify-start gap-1.5 ${
            mentorActiveTab === 'profile'
              ? 'bg-white text-neutral-900 shadow-xs'
              : 'text-neutral-600 hover:text-neutral-900'
          }`}
        >
          <Settings className="w-3.5 h-3.5 text-neutral-900 shrink-0" />
          <span className="truncate">Profile &amp; Settings</span>
        </button>
      </div>

      {/* TAB 1: STUDENT DIRECTORY */}
      {mentorActiveTab === 'management' && (
        <MentorStudentManagementView
          currentUser={currentUser}
          scopedStudents={effectiveScopedStudents}
          onRefreshData={onRefreshData}
        />
      )}

      {/* TAB 2: ATTENDANCE & LIVE SESSIONS */}
      {mentorActiveTab === 'attendance' && (
        <div className="space-y-6">
          <SupervisorFiveCheckPanel
            currentUser={currentUser}
            students={assignedStudents}
            title="Assigned Students — Live Sessions"
          />
          <MentorAttendanceOverview
            currentUser={currentUser}
            attendanceSessions={attendanceSessions}
            onVerifySession={async (sessId, isVer, rem) => {
              await internshipRepository.verifyAttendanceSession(sessId, isVer, rem, currentUser);
              if (onRefreshData) onRefreshData();
            }}
          />
        </div>
      )}

      {/* TAB 3: NOTICE BOARD */}
      {mentorActiveTab === 'notices' && (
        <NoticeBoardView currentUser={currentUser} />
      )}

      {/* TAB 4: PROFILE & SETTINGS */}
      {mentorActiveTab === 'profile' && (
        <ProfileSettingsView currentUser={currentUser} />
      )}

      {isExportModalOpen && (
        <InstitutionalReportExportModal
          isOpen={isExportModalOpen}
          onClose={() => setIsExportModalOpen(false)}
          currentUser={currentUser}
          defaultReportType="attendance_master"
        />
      )}
    </div>
  );
};
