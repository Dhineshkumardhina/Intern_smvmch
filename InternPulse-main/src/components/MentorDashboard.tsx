import React, { useState, useMemo, useEffect } from 'react';
import { 
  Users, 
  TrendingUp, 
  Clock, 
  AlertTriangle, 
  CheckCircle2, 
  Filter, 
  Search, 
  Calendar, 
  Building2, 
  MessageSquare, 
  Download,
  X,
  ChevronDown
} from 'lucide-react';
import { StudentRecord } from '../data/initialData';
import { AuthUser } from '../core/auth/authUser';
import { MentorStudentManagementView } from './mentor/MentorStudentManagementView';
import { MentorAttendanceOverview } from './mentor/MentorAttendanceOverview';
import { internshipRepository } from '../core/repository/internshipRepository';
import { studentPermissionStatusService } from '../core/privacy/studentPermissionStatus';
import { InstitutionalReportExportModal } from './analytics/InstitutionalReportExportModal';
import { SupervisorFiveCheckPanel } from './attendance/SupervisorFiveCheckPanel';
import { ProfileSettingsView } from './profile/ProfileSettingsView';

interface MentorDashboardProps {
  currentUser: AuthUser;
  assignedStudents: StudentRecord[];
  scopedStudents?: StudentRecord[];
  onReviewStudent?: (studentId: string, remarks: string) => void;
  onRefreshData?: () => void;
}

const STATUS_CONFIG: Record<string, { label: string; bg: string; border: string; icon: any }> = {
  onTrack: { label: 'On Track', bg: 'bg-neutral-50 text-neutral-800', border: 'border-neutral-200', icon: CheckCircle2 },
  inProgress: { label: 'In Progress', bg: 'bg-neutral-50 text-neutral-800', border: 'border-neutral-200', icon: TrendingUp },
  delayed: { label: 'Delayed', bg: 'bg-neutral-50 text-neutral-800', border: 'border-neutral-200', icon: Clock },
  blocked: { label: 'Blocked', bg: 'bg-neutral-50 text-neutral-800', border: 'border-neutral-200', icon: AlertTriangle },
  inactive: { label: 'Inactive', bg: 'bg-neutral-100 text-neutral-700', border: 'border-neutral-300', icon: Clock },
  completed: { label: 'Completed', bg: 'bg-neutral-50 text-neutral-800', border: 'border-neutral-200', icon: CheckCircle2 },
};

const ACADEMIC_YEARS = ['1st Year', '2nd Year', '3rd Year', '4th Year'];

export const MentorDashboard: React.FC<MentorDashboardProps> = ({
  currentUser,
  assignedStudents,
  scopedStudents,
  onReviewStudent,
  onRefreshData,
}) => {
  const [mentorActiveTab, setMentorActiveTab] = useState<'stream' | 'management' | 'attendance' | 'profile'>('stream');
  const [filterYear, setFilterYear] = useState<string>('All Years');
  const [filterDept, setFilterDept] = useState<string>('All Departments');
  const [filterStatus, setFilterStatus] = useState<string>('All Status');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [reviewModalStudent, setReviewModalStudent] = useState<StudentRecord | null>(null);
  const [reviewRemarks, setReviewRemarks] = useState('');
  const [reviewSuccess, setReviewSuccess] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [permissionVersion, setPermissionVersion] = useState(0);

  useEffect(() => {
    return studentPermissionStatusService.subscribe(() => setPermissionVersion(v => v + 1));
  }, []);

  const missingPermissionAlerts = useMemo(() => {
    void permissionVersion;
    return studentPermissionStatusService.getStudentsWithMissingPermissions(assignedStudents);
  }, [assignedStudents, permissionVersion]);

  const mentorDept = currentUser.departmentCode || currentUser.dept?.split(' ')[0] || 'CSEBS';

  // Scoped students within mentor's authorized department or assigned scope
  const effectiveScopedStudents = useMemo(() => {
    if (scopedStudents && scopedStudents.length > 0) return scopedStudents;
    return internshipRepository.getStudentsForMentorScope(currentUser.id, mentorDept, currentUser);
  }, [scopedStudents, currentUser, mentorDept]);

  // Scoped attendance sessions
  const attendanceSessions = useMemo(() => {
    return internshipRepository.getAttendanceSessionsForScope(currentUser.id, mentorDept, currentUser);
  }, [currentUser, mentorDept]);

  // Derive distinct departments represented among this mentor's assigned students
  const mentorDepartments = useMemo(() => {
    const set = new Set<string>();
    assignedStudents.forEach(s => {
      if (s.dept) set.add(s.dept.toUpperCase());
    });
    return Array.from(set);
  }, [assignedStudents]);

  // Scoped statistics calculated strictly on assignedStudents
  const stats = useMemo(() => {
    const total = assignedStudents.length;
    const onTrack = assignedStudents.filter(s => s.status === 'onTrack' || s.status === 'inProgress').length;
    const delayed = assignedStudents.filter(s => s.status === 'delayed').length;
    const blocked = assignedStudents.filter(s => s.status === 'blocked').length;
    const inactive = assignedStudents.filter(s => s.status === 'inactive').length;
    const completed = assignedStudents.filter(s => s.status === 'completed').length;
    return { total, onTrack, delayed, blocked, inactive, completed };
  }, [assignedStudents]);

  // Filter within this mentor's students only
  const filteredStudents = useMemo(() => {
    return assignedStudents.filter((s) => {
      if (filterYear !== 'All Years' && (s.year !== filterYear && s.academicYear !== filterYear)) return false;
      if (filterDept !== 'All Departments' && s.dept.toUpperCase() !== filterDept.toUpperCase() && s.departmentCode?.toUpperCase() !== filterDept.toUpperCase()) return false;
      if (filterStatus !== 'All Status') {
        const targetStatus = filterStatus.toLowerCase().replace(/\s+/g, '');
        const currentStatus = s.status.toLowerCase();
        if (targetStatus === 'ontrack' && currentStatus !== 'ontrack' && currentStatus !== 'inprogress') return false;
        if (targetStatus !== 'ontrack' && currentStatus !== targetStatus) return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matches = 
          s.studentName.toLowerCase().includes(q) ||
          s.studentId.toLowerCase().includes(q) ||
          s.company.toLowerCase().includes(q) ||
          s.dept.toLowerCase().includes(q) ||
          s.work.toLowerCase().includes(q);
        if (!matches) return false;
      }
      return true;
    });
  }, [assignedStudents, filterYear, filterDept, filterStatus, searchQuery]);

  const handleSendFeedback = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewModalStudent) return;
    if (onReviewStudent) {
      onReviewStudent(reviewModalStudent.studentId, reviewRemarks);
    }
    setReviewSuccess(true);
    setTimeout(() => {
      setReviewSuccess(false);
      setReviewModalStudent(null);
      setReviewRemarks('');
    }, 1500);
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-white rounded-2xl p-6 border border-neutral-200/80 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-md bg-neutral-50 text-neutral-800 border border-neutral-200">
              Faculty Mentor
            </span>
            <span className="text-xs text-neutral-400">ID: {currentUser.id}</span>
          </div>
          <h2 className="text-xl font-bold text-neutral-900 mt-1">
            {currentUser.name}
          </h2>
          <p className="text-xs text-neutral-500 mt-0.5">
            Department of {currentUser.dept || 'Engineering'} • <strong>{assignedStudents.length} Assigned Mentees</strong>
          </p>
        </div>

        <div className="flex items-center space-x-3">
          <button
            onClick={() => setIsExportModalOpen(true)}
            className="px-4 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 text-xs font-semibold flex items-center space-x-1.5 transition-all shadow-xs"
          >
            <Download className="w-3.5 h-3.5 text-neutral-500" />
            <span>Export Cohort Report</span>
          </button>
        </div>
      </div>

      {/* Student Permission Alerts (Location / GPS / Notifications missing) */}
      {missingPermissionAlerts.length > 0 && (
        <div className="bg-white rounded-xl border border-[#DBA328] p-4 space-y-2.5">
          <div className="flex items-center space-x-2 text-xs font-bold text-neutral-900">
            <AlertTriangle className="w-4 h-4 text-[#DBA328] shrink-0" />
            <span>Student Permission Alerts ({missingPermissionAlerts.length})</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {missingPermissionAlerts.map(({ student, missing }) => (
              <div
                key={student.studentId}
                className="p-3 rounded-lg bg-neutral-50 border border-neutral-200 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div>
                  <div className="font-semibold text-neutral-900">
                    {student.studentName} <span className="font-mono text-neutral-500">({student.studentId})</span>
                  </div>
                  <div className="text-[11px] text-neutral-600 mt-0.5">
                    Missing: <strong className="text-neutral-900">{missing.join(', ')}</strong>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded bg-[#FCF6E8] text-[#7A5910] border border-[#DBA328]/40 text-[10px] font-semibold">
                  Action Needed
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center space-x-1.5 bg-neutral-100 p-1 rounded-xl border border-neutral-200/60 w-full sm:w-fit max-w-full overflow-x-auto no-scrollbar whitespace-nowrap">
        <button
          onClick={() => setMentorActiveTab('stream')}
          className={`shrink-0 px-4 py-2 text-xs font-semibold rounded-lg transition-all flex items-center space-x-2 ${
            mentorActiveTab === 'stream'
              ? 'bg-white text-neutral-900 shadow-xs'
              : 'text-neutral-600 hover:text-neutral-900'
          }`}
        >
          <TrendingUp className="w-3.5 h-3.5 text-neutral-900" />
          <span>Mentee Overview</span>
          <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-neutral-200 text-neutral-700 font-bold ml-1">
            {assignedStudents.length}
          </span>
        </button>

        <button
          onClick={() => setMentorActiveTab('management')}
          className={`shrink-0 px-4 py-2 text-xs font-semibold rounded-lg transition-all flex items-center space-x-2 ${
            mentorActiveTab === 'management'
              ? 'bg-white text-neutral-900 shadow-xs'
              : 'text-neutral-600 hover:text-neutral-900'
          }`}
        >
          <Users className="w-3.5 h-3.5 text-neutral-900" />
          <span>Student Directory</span>
          <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-neutral-200 text-neutral-700 font-bold ml-1">
            {effectiveScopedStudents.length}
          </span>
        </button>

        <button
          onClick={() => setMentorActiveTab('attendance')}
          className={`shrink-0 px-4 py-2 text-xs font-semibold rounded-lg transition-all flex items-center space-x-2 ${
            mentorActiveTab === 'attendance'
              ? 'bg-white text-neutral-900 shadow-xs'
              : 'text-neutral-600 hover:text-neutral-900'
          }`}
        >
          <Clock className="w-3.5 h-3.5 text-neutral-900" />
          <span>Attendance & Verification</span>
          <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-neutral-200 text-neutral-700 font-bold ml-1">
            {attendanceSessions.length}
          </span>
        </button>

        <button
          onClick={() => setMentorActiveTab('profile')}
          className={`shrink-0 px-4 py-2 text-xs font-semibold rounded-lg transition-all flex items-center space-x-2 ${
            mentorActiveTab === 'profile'
              ? 'bg-white text-neutral-900 shadow-xs'
              : 'text-neutral-600 hover:text-neutral-900'
          }`}
        >
          <Users className="w-3.5 h-3.5 text-neutral-900" />
          <span>Profile &amp; Settings</span>
        </button>
      </div>

      {mentorActiveTab === 'profile' && (
        <ProfileSettingsView currentUser={currentUser} />
      )}

      {/* TAB 2: STUDENT DIRECTORY */}
      {mentorActiveTab === 'management' && (
        <MentorStudentManagementView
          currentUser={currentUser}
          scopedStudents={effectiveScopedStudents}
          onRefreshData={onRefreshData}
        />
      )}

      {/* TAB 3: ATTENDANCE OVERVIEW */}
      {mentorActiveTab === 'attendance' && (
        <div className="space-y-6">
          <SupervisorFiveCheckPanel
            currentUser={currentUser}
            students={assignedStudents}
            title="Assigned Students — 5-Check Geofence Verification & Review"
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

      {/* TAB 1: MENTEE PROGRESS STREAM */}
      {mentorActiveTab === 'stream' && (
        <div className="space-y-6">
          {/* Stat Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
            <div 
              onClick={() => { setFilterYear('All Years'); setFilterDept('All Departments'); setFilterStatus('All Status'); }}
              className={`p-4 rounded-xl border bg-white shadow-xs cursor-pointer transition-all ${filterStatus === 'All Status' ? 'border-neutral-900 ring-2 ring-neutral-700/10' : 'border-neutral-200 hover:border-neutral-300'}`}
            >
              <div className="text-xs font-medium text-neutral-500">Total Mentees</div>
              <div className="text-2xl font-bold text-neutral-900 mt-1">{stats.total}</div>
              <div className="text-[11px] text-neutral-400 mt-0.5">Assigned cohort</div>
            </div>

            <div 
              onClick={() => setFilterStatus(filterStatus === 'On Track' ? 'All Status' : 'On Track')}
              className={`p-4 rounded-xl border bg-white shadow-xs cursor-pointer transition-all ${filterStatus === 'On Track' ? 'border-neutral-900 ring-2 ring-neutral-700/10' : 'border-neutral-200 hover:border-neutral-300'}`}
            >
              <div className="text-xs font-medium text-neutral-800">On Track</div>
              <div className="text-2xl font-bold text-neutral-800 mt-1">{stats.onTrack}</div>
              <div className="text-[11px] text-neutral-900 mt-0.5">Consistent progress</div>
            </div>

            <div 
              onClick={() => setFilterStatus(filterStatus === 'Delayed' ? 'All Status' : 'Delayed')}
              className={`p-4 rounded-xl border bg-white shadow-xs cursor-pointer transition-all ${filterStatus === 'Delayed' ? 'border-neutral-900 ring-2 ring-neutral-700/10' : 'border-neutral-200 hover:border-neutral-300'}`}
            >
              <div className="text-xs font-medium text-neutral-800">Delayed</div>
              <div className="text-2xl font-bold text-neutral-800 mt-1">{stats.delayed}</div>
              <div className="text-[11px] text-neutral-900 mt-0.5">Pending milestone</div>
            </div>

            <div 
              onClick={() => setFilterStatus(filterStatus === 'Blocked' ? 'All Status' : 'Blocked')}
              className={`p-4 rounded-xl border bg-white shadow-xs cursor-pointer transition-all ${filterStatus === 'Blocked' ? 'border-neutral-900 ring-2 ring-neutral-700/10' : 'border-neutral-200 hover:border-neutral-300'}`}
            >
              <div className="text-xs font-medium text-neutral-800">Blocked</div>
              <div className="text-2xl font-bold text-neutral-800 mt-1">{stats.blocked}</div>
              <div className="text-[11px] text-neutral-900 mt-0.5 font-medium">Needs assistance</div>
            </div>

            <div 
              onClick={() => setFilterStatus(filterStatus === 'Completed' ? 'All Status' : 'Completed')}
              className={`p-4 rounded-xl border bg-white shadow-xs cursor-pointer transition-all ${filterStatus === 'Completed' ? 'border-neutral-900 ring-2 ring-neutral-700/10' : 'border-neutral-200 hover:border-neutral-300'}`}
            >
              <div className="text-xs font-medium text-neutral-800">Completed</div>
              <div className="text-2xl font-bold text-neutral-800 mt-1">{stats.completed}</div>
              <div className="text-[11px] text-neutral-900 mt-0.5">Term concluded</div>
            </div>
          </div>

          {/* Integrated Filter Bar */}
          <div className="bg-white p-4 rounded-xl border border-neutral-200/80 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-3" />
              <input
                type="text"
                placeholder="Search mentees by name, ID, company..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-3 py-2 text-xs rounded-lg border border-neutral-200 bg-neutral-50/50 focus:outline-none focus:ring-2 focus:ring-neutral-700/20 focus:border-[#3A4482] transition-all text-neutral-800"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={filterYear}
                onChange={(e) => setFilterYear(e.target.value)}
                className="px-3 py-1.5 text-xs rounded-lg border border-neutral-200 bg-white text-neutral-700 focus:outline-none focus:border-[#3A4482]"
              >
                <option value="All Years">All Years</option>
                {ACADEMIC_YEARS.map(y => <option key={y} value={y}>{y}</option>)}
              </select>

              {mentorDepartments.length > 1 && (
                <select
                  value={filterDept}
                  onChange={(e) => setFilterDept(e.target.value)}
                  className="px-3 py-1.5 text-xs rounded-lg border border-neutral-200 bg-white text-neutral-700 focus:outline-none focus:border-[#3A4482]"
                >
                  <option value="All Departments">All Departments</option>
                  {mentorDepartments.map(d => <option key={d} value={d}>{d}</option>)}
                </select>
              )}

              {(filterYear !== 'All Years' || filterDept !== 'All Departments' || filterStatus !== 'All Status' || searchQuery) && (
                <button
                  onClick={() => { setFilterYear('All Years'); setFilterDept('All Departments'); setFilterStatus('All Status'); setSearchQuery(''); }}
                  className="text-xs font-semibold text-neutral-500 hover:text-neutral-900 px-2.5 py-1.5 rounded-lg border border-neutral-200 hover:bg-neutral-50"
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          {/* Student Cards Stream */}
          <div className="space-y-3">
            {filteredStudents.length === 0 ? (
              <div className="bg-white p-12 rounded-xl border border-neutral-200 text-center space-y-2">
                <Users className="w-8 h-8 text-neutral-300 mx-auto" />
                <div className="text-sm font-semibold text-neutral-800">No assigned students match the current filters.</div>
                <p className="text-xs text-neutral-500">
                  Try adjusting the search query or status filter above.
                </p>
              </div>
            ) : (
              filteredStudents.map((st) => {
                const config = STATUS_CONFIG[st.status] || STATUS_CONFIG.onTrack;
                const Icon = config.icon;
                return (
                  <div key={st.id} className="bg-white p-4 sm:p-5 rounded-xl border border-neutral-200/80 shadow-xs hover:border-neutral-300 transition-all space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex items-start space-x-3 min-w-0 flex-1">
                        <div className="w-10 h-10 shrink-0 rounded-xl bg-neutral-50 text-neutral-800 flex items-center justify-center font-bold text-sm border border-neutral-100">
                          {st.studentName.slice(0, 2).toUpperCase()}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <h4 className="font-bold text-sm text-neutral-900 break-words">{st.studentName}</h4>
                            <span className="text-xs text-neutral-400 font-mono">({st.studentId})</span>
                            <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${config.bg} border ${config.border} inline-flex items-center space-x-1`}>
                              <Icon className="w-3 h-3 shrink-0" />
                              <span>{config.label}</span>
                            </span>
                          </div>
                          <p className="text-xs text-neutral-500 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span>{st.dept} Dept ({st.year})</span>
                            <span>•</span>
                            <span className="font-medium text-neutral-700">Host: {st.company}</span>
                            <span>•</span>
                            <span>Role: {st.role || 'Intern'}</span>
                          </p>
                        </div>
                      </div>

                      <span className="text-xs text-neutral-400 shrink-0">{st.time || 'Today'}</span>
                    </div>

                    <div className="p-3.5 rounded-xl bg-neutral-50/70 border border-neutral-200/70 text-xs text-neutral-800">
                      <div className="font-medium text-neutral-500 mb-1">Latest Logged Update:</div>
                      <p className="leading-relaxed break-words">{st.work}</p>
                      {st.blocker && (
                        <div className="mt-2.5 p-2 rounded-lg bg-neutral-50 border border-neutral-200 text-neutral-800 font-medium flex items-center space-x-2">
                          <AlertTriangle className="w-3.5 h-3.5 text-neutral-900 shrink-0" />
                          <span>Blocker: {st.blocker}</span>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-neutral-500 pt-1">
                      <div className="flex items-center space-x-3 flex-1 min-w-[140px]">
                        <span className="font-medium shrink-0">Progress: {st.progress}%</span>
                        <div className="w-full bg-neutral-100 h-1.5 rounded-full overflow-hidden">
                          <div 
                            className={`h-full rounded-full transition-all duration-300 ${st.status === 'blocked' ? 'bg-neutral-900' : 'bg-neutral-900'}`} 
                            style={{ width: `${st.progress}%` }}
                          ></div>
                        </div>
                      </div>

                      <button 
                        onClick={() => {
                          setReviewModalStudent(st);
                          setReviewRemarks('');
                        }}
                        className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-neutral-900 text-white hover:bg-neutral-800 transition-colors flex items-center space-x-1.5 shadow-xs shrink-0"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>Review & Feedback</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Review Feedback Modal */}
      {reviewModalStudent && (
        <div className="fixed inset-0 bg-neutral-900/40 flex items-center justify-center p-4 z-50 overflow-y-auto">
          <div className="bg-white rounded-2xl p-5 sm:p-6 max-w-lg w-full max-h-[90vh] overflow-y-auto border border-neutral-200 shadow-md space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-100">
              <h3 className="text-base font-bold text-neutral-900">
                Provide Feedback for {reviewModalStudent.studentName}
              </h3>
              <button 
                onClick={() => setReviewModalStudent(null)}
                className="text-neutral-400 hover:text-neutral-600 p-1 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-neutral-500">
              ID: <span className="font-mono text-neutral-700">{reviewModalStudent.studentId}</span> • Host: <span className="font-medium text-neutral-700">{reviewModalStudent.company}</span>
            </p>

            {reviewSuccess ? (
              <div className="p-4 bg-neutral-50 text-neutral-800 rounded-xl text-sm font-semibold flex items-center space-x-2 border border-neutral-200">
                <CheckCircle2 className="w-4 h-4 text-neutral-900" />
                <span>Remarks successfully recorded and sent to mentee.</span>
              </div>
            ) : (
              <form onSubmit={handleSendFeedback} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                    Faculty Remarks / Recommendations <span className="text-neutral-700">*</span>
                  </label>
                  <textarea
                    value={reviewRemarks}
                    onChange={(e) => setReviewRemarks(e.target.value)}
                    placeholder="Enter actionable guidance, approvals, or answers to blockers..."
                    rows={4}
                    className="w-full p-3 text-xs rounded-xl border border-neutral-200 focus:outline-none focus:ring-2 focus:ring-neutral-700/20 focus:border-[#3A4482] text-neutral-800 placeholder-neutral-400"
                    required
                  />
                </div>

                <div className="flex items-center justify-end space-x-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setReviewModalStudent(null)}
                    className="px-4 py-2 rounded-xl text-xs font-semibold text-neutral-600 hover:bg-neutral-100"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl text-xs font-semibold bg-neutral-900 text-white hover:bg-neutral-800 transition-colors shadow-xs"
                  >
                    Send Remarks
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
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
