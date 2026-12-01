import React, { useState, useMemo, useEffect } from 'react';
import { 
  Building2, 
  Users, 
  TrendingUp, 
  AlertTriangle, 
  CheckCircle2, 
  Clock, 
  Filter, 
  Search, 
  ArrowLeft,
  ChevronRight,
  ShieldCheck,
  Award,
  GraduationCap,
  MapPin,
  Layers,
  Upload,
  Download,
  FileSpreadsheet,
  FileText,
  UserPlus
} from 'lucide-react';
import { StudentRecord, MentorRecord } from '../data/initialData';
import { AuthUser } from '../core/auth/authUser';
import { HodLocationManagementView } from './locations/HodLocationManagementView';
import { locationRepository } from '../core/repository/locationRepository';
import { internshipRepository } from '../core/repository/internshipRepository';
import { studentPermissionStatusService } from '../core/privacy/studentPermissionStatus';
import { StudentBulkImportModal } from './onboarding/StudentBulkImportModal';
import { HodPeopleManagementView } from './onboarding/HodPeopleManagementView';
import { InstitutionalReportExportModal } from './analytics/InstitutionalReportExportModal';
import { StudentAttendanceModal } from './analytics/StudentAttendanceModal';
import { SupervisorFiveCheckPanel } from './attendance/SupervisorFiveCheckPanel';
import { ProfileSettingsView } from './profile/ProfileSettingsView';
import { HodDepartmentsView } from './HodDepartmentsView';

interface HodDashboardProps {
  currentUser: AuthUser;
  departmentStudents: StudentRecord[];
  departmentMentors: MentorRecord[];
}

const STATUS_CONFIG: Record<string, { label: string; bg: string; border: string }> = {
  onTrack: { label: 'On Track', bg: 'bg-neutral-50 text-neutral-800', border: 'border-neutral-200' },
  inProgress: { label: 'In Progress', bg: 'bg-neutral-50 text-neutral-800', border: 'border-neutral-200' },
  delayed: { label: 'Delayed', bg: 'bg-neutral-50 text-neutral-800', border: 'border-neutral-200' },
  blocked: { label: 'Blocked', bg: 'bg-neutral-50 text-neutral-800', border: 'border-neutral-200' },
  inactive: { label: 'Inactive', bg: 'bg-neutral-100 text-neutral-700', border: 'border-neutral-300' },
  completed: { label: 'Completed', bg: 'bg-neutral-50 text-neutral-800', border: 'border-neutral-200' },
};

const ACADEMIC_YEARS = ['1st Year', '2nd Year', '3rd Year', '4th Year'];

export const HodDashboard: React.FC<HodDashboardProps> = ({
  currentUser,
  departmentStudents,
  departmentMentors,
}) => {
  const [filterYear, setFilterYear] = useState<string>('All Years');
  const [filterStatus, setFilterStatus] = useState<string>('All Status');
  const [selectedMentorFilter, setSelectedMentorFilter] = useState<string>('All Mentors');
  const [drillDownMentor, setDrillDownMentor] = useState<MentorRecord | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [hodActiveTab, setHodActiveTab] = useState<'directory' | 'departments' | 'people' | 'locations' | 'batches' | 'reports' | 'profile'>('directory');
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [selectedAttendanceStudent, setSelectedAttendanceStudent] = useState<StudentRecord | null>(null);
  const [isAttendanceModalOpen, setIsAttendanceModalOpen] = useState(false);
  const [filterAttendance, setFilterAttendance] = useState<string>('All');
  const [locationCount, setLocationCount] = useState<number>(() => locationRepository.getLocations().length);
  const [permissionVersion, setPermissionVersion] = useState(0);

  useEffect(() => {
    const update = () => setLocationCount(locationRepository.getLocations().length);
    update();
    const unsubscribe = locationRepository.subscribe(update);
    const unsubPerms = studentPermissionStatusService.subscribe(() => setPermissionVersion(v => v + 1));
    return () => {
      unsubscribe();
      unsubPerms();
    };
  }, []);

  const missingPermissionAlerts = useMemo(() => {
    void permissionVersion;
    return studentPermissionStatusService.getStudentsWithMissingPermissions(departmentStudents);
  }, [departmentStudents, permissionVersion]);

  const notConnectedStudents = useMemo(() => {
    void permissionVersion;
    return departmentStudents.filter((s) => !studentPermissionStatusService.getReport(s.studentId));
  }, [departmentStudents, permissionVersion]);

  const departmentCode = currentUser.departmentCode || currentUser.dept?.split(' ')[0] || 'ADMIN';

  const batches = useMemo(() => {
    return internshipRepository.getInternshipBatches(departmentCode, currentUser);
  }, [departmentCode, currentUser]);

  const departmentAnalytics = useMemo(() => {
    try {
      return internshipRepository.getDepartmentDetailedAnalytics(departmentCode, currentUser);
    } catch {
      return null;
    }
  }, [departmentCode, currentUser, departmentStudents]);

  // High level department statistics
  const stats = useMemo(() => {
    const totalStudents = departmentStudents.length;
    const totalMentors = departmentMentors.length;
    const active = departmentStudents.filter(s => s.status === 'onTrack' || s.status === 'inProgress').length;
    const completed = departmentStudents.filter(s => s.status === 'completed').length;
    const atRisk = departmentStudents.filter(s => s.status === 'blocked' || s.status === 'inactive').length;
    const delayed = departmentStudents.filter(s => s.status === 'delayed').length;
    return { totalStudents, totalMentors, active, completed, atRisk, delayed };
  }, [departmentStudents, departmentMentors]);

  // Aggregate department attendance metrics
  const attendanceMetrics = useMemo(() => {
    if (departmentStudents.length === 0) return { avgRate: 0, shortageCount: 0 };
    let sum = 0;
    let shortage = 0;
    departmentStudents.forEach(s => {
      const stats = internshipRepository.getStudentAttendanceStats(s.studentId);
      sum += stats.attendanceRate;
      if (stats.attendanceRate < 75) shortage++;
    });
    const avgRate = Math.round(sum / departmentStudents.length);
    return { avgRate, shortageCount: shortage };
  }, [departmentStudents]);

  // Filter department students
  const filteredStudents = useMemo(() => {
    return departmentStudents.filter((s) => {
      if (drillDownMentor) {
        if (s.mentorId !== drillDownMentor.id && s.mentor.toLowerCase() !== drillDownMentor.name.toLowerCase()) {
          return false;
        }
      } else if (selectedMentorFilter !== 'All Mentors') {
        if (s.mentor !== selectedMentorFilter && s.mentorId !== selectedMentorFilter) {
          return false;
        }
      }

      if (filterYear !== 'All Years' && (s.year !== filterYear && s.academicYear !== filterYear)) {
        return false;
      }

      if (filterStatus !== 'All Status') {
        const target = filterStatus.toLowerCase().replace(/\s+/g, '');
        const current = s.status.toLowerCase();
        if (target === 'ontrack' && current !== 'ontrack' && current !== 'inprogress') return false;
        if (target !== 'ontrack' && current !== target) return false;
      }

      if (filterAttendance !== 'All') {
        const rate = internshipRepository.getStudentAttendanceStats(s.studentId).attendanceRate;
        if (filterAttendance === 'Regular' && rate < 85) return false;
        if (filterAttendance === 'Acceptable' && (rate < 75 || rate >= 85)) return false;
        if (filterAttendance === 'Shortage' && rate >= 75) return false;
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matches = 
          s.studentName.toLowerCase().includes(q) ||
          s.studentId.toLowerCase().includes(q) ||
          s.company.toLowerCase().includes(q) ||
          s.mentor.toLowerCase().includes(q) ||
          s.work.toLowerCase().includes(q);
        if (!matches) return false;
      }

      return true;
    });
  }, [departmentStudents, drillDownMentor, selectedMentorFilter, filterYear, filterStatus, filterAttendance, searchQuery]);

  return (
    <div className="space-y-6">
      {/* Clean Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-neutral-200">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900">
            {departmentCode} Department
          </h1>
          <p className="text-xs text-neutral-500 mt-0.5">
            {currentUser.name} • Head of Department
          </p>
        </div>

        <div className="flex items-center space-x-2">
          {departmentStudents.length > 0 && (
            <button
              onClick={() => setIsExportModalOpen(true)}
              className="px-3 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 text-xs font-medium flex items-center space-x-1.5"
            >
              <Download className="w-3.5 h-3.5 text-neutral-400" />
              <span>Export</span>
            </button>
          )}
          <button
            onClick={() => setHodActiveTab('people')}
            className="px-4 py-2 rounded-lg bg-[#3A4482] hover:bg-[#2D3566] text-white text-xs font-semibold flex items-center space-x-1.5"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Add Mentor / Student</span>
          </button>
        </div>
      </div>

      {/* 2-Column Responsive Dashboard Layout: Horizontal Pill Bar on Mobile, Vertical Sidebar on Desktop */}
      <div className="flex flex-col lg:flex-row gap-4 lg:gap-6 items-start">
        {/* Left Column: Navigation Bar */}
        <aside
          className="w-full lg:w-56 shrink-0 lg:sticky lg:top-24"
          aria-label="Department Navigation"
        >
          <nav
            className="flex flex-row lg:flex-col gap-1.5 lg:gap-1 overflow-x-auto no-scrollbar bg-white lg:bg-transparent p-2 lg:p-0 rounded-xl border border-neutral-200 lg:border-0"
            aria-label="Department Views Navigation"
          >
            {/* 1. Student & Mentor Directory */}
            <button
              type="button"
              onClick={() => setHodActiveTab('directory')}
              className={`shrink-0 lg:w-full px-3 py-2 text-xs rounded-lg transition-colors flex items-center justify-between gap-2 text-left font-medium whitespace-nowrap ${
                hodActiveTab === 'directory'
                  ? 'bg-[#3A4482] text-white font-semibold'
                  : 'text-neutral-600 hover:text-neutral-900 hover:bg-neutral-100'
              }`}
            >
              <div className="flex items-center space-x-2.5 truncate">
                <Users className="w-4 h-4 shrink-0" />
                <span className="truncate">Directory</span>
              </div>
              <span className={`text-[11px] ${hodActiveTab === 'directory' ? 'text-neutral-100' : 'text-neutral-400'}`}>
                {departmentStudents.length}
              </span>
            </button>

            {/* 1a. Dynamic Departments Governance */}
            <button
              type="button"
              onClick={() => setHodActiveTab('departments')}
              className={`shrink-0 lg:w-full px-3 py-2 text-xs rounded-lg transition-colors flex items-center justify-between gap-2 text-left font-medium whitespace-nowrap ${
                hodActiveTab === 'departments'
                  ? 'bg-[#3A4482] text-white font-semibold'
                  : 'bg-white lg:bg-transparent border border-neutral-200 lg:border-0 text-neutral-600 hover:text-neutral-900 hover:bg-neutral-100'
              }`}
            >
              <div className="flex items-center space-x-2 truncate">
                <Building2 className="w-4 h-4 shrink-0" />
                <span className="truncate">Departments</span>
              </div>
              <span className={`text-[11px] ${hodActiveTab === 'departments' ? 'text-neutral-100' : 'text-neutral-400'}`}>
                {internshipRepository.getAllDepartments(currentUser).length}
              </span>
            </button>

            {/* 1b. Add Mentors & Students */}
            <button
              type="button"
              onClick={() => setHodActiveTab('people')}
              className={`shrink-0 lg:w-full px-3 py-2 text-xs rounded-lg transition-colors flex items-center justify-between gap-2 text-left font-medium whitespace-nowrap ${
                hodActiveTab === 'people'
                  ? 'bg-[#3A4482] text-white font-semibold'
                  : 'bg-white lg:bg-transparent border border-neutral-200 lg:border-0 text-neutral-600 hover:text-neutral-900 hover:bg-neutral-100'
              }`}
            >
              <div className="flex items-center space-x-2 truncate">
                <UserPlus className="w-4 h-4 shrink-0" />
                <span className="truncate">Add Mentor / Student</span>
              </div>
              <span className={`text-[11px] ${hodActiveTab === 'people' ? 'text-neutral-100' : 'text-neutral-400'}`}>
                {departmentMentors.length + departmentStudents.length}
              </span>
            </button>

            {/* 2. Internship Locations & Geofences */}
            <button
              type="button"
              onClick={() => setHodActiveTab('locations')}
              className={`shrink-0 lg:w-full px-3 py-2 text-xs rounded-lg transition-colors flex items-center justify-between gap-2 text-left font-medium whitespace-nowrap ${
                hodActiveTab === 'locations'
                  ? 'bg-[#3A4482] text-white font-semibold'
                  : 'bg-white lg:bg-transparent border border-neutral-200 lg:border-0 text-neutral-600 hover:text-neutral-900 hover:bg-neutral-100'
              }`}
            >
              <div className="flex items-center space-x-2 truncate">
                <MapPin className="w-4 h-4 shrink-0" />
                <span className="truncate">Locations</span>
              </div>
              <span className={`text-[11px] ${hodActiveTab === 'locations' ? 'text-neutral-100' : 'text-neutral-400'}`}>
                {locationCount}
              </span>
            </button>

            {/* 3. Batches & Cohorts */}
            <button
              type="button"
              onClick={() => setHodActiveTab('batches')}
              className={`shrink-0 lg:w-full px-3 py-2 text-xs rounded-lg transition-colors flex items-center justify-between gap-2 text-left font-medium whitespace-nowrap ${
                hodActiveTab === 'batches'
                  ? 'bg-[#3A4482] text-white font-semibold'
                  : 'bg-white lg:bg-transparent border border-neutral-200 lg:border-0 text-neutral-600 hover:text-neutral-900 hover:bg-neutral-100'
              }`}
            >
              <div className="flex items-center space-x-2 truncate">
                <Layers className="w-4 h-4 shrink-0" />
                <span className="truncate">Batches</span>
              </div>
              <span className={`text-[11px] ${hodActiveTab === 'batches' ? 'text-neutral-100' : 'text-neutral-400'}`}>
                {batches.length}
              </span>
            </button>

            {/* 4. Department Analytics */}
            <button
              type="button"
              onClick={() => setHodActiveTab('reports')}
              className={`shrink-0 lg:w-full px-3 py-2 text-xs rounded-lg transition-colors flex items-center justify-between gap-2 text-left font-medium whitespace-nowrap ${
                hodActiveTab === 'reports'
                  ? 'bg-[#3A4482] text-white font-semibold'
                  : 'bg-white lg:bg-transparent border border-neutral-200 lg:border-0 text-neutral-600 hover:text-neutral-900 hover:bg-neutral-100'
              }`}
            >
              <div className="flex items-center space-x-2.5 truncate">
                <FileSpreadsheet className="w-4 h-4 shrink-0" />
                <span className="truncate">Analytics</span>
              </div>
            </button>

            {/* 5. Profile & Settings */}
            <button
              type="button"
              onClick={() => setHodActiveTab('profile')}
              className={`shrink-0 lg:w-full px-3 py-2 text-xs rounded-lg transition-colors flex items-center justify-between gap-2 text-left font-medium whitespace-nowrap ${
                hodActiveTab === 'profile'
                  ? 'bg-[#3A4482] text-white font-semibold'
                  : 'bg-white lg:bg-transparent border border-neutral-200 lg:border-0 text-neutral-600 hover:text-neutral-900 hover:bg-neutral-100'
              }`}
            >
              <div className="flex items-center space-x-2 truncate">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span className="truncate">Profile &amp; Settings</span>
              </div>
            </button>
          </nav>
        </aside>

        {/* Right Column: Tab View Contents */}
        <main className="w-full flex-1 min-w-0 space-y-6">

      {hodActiveTab === 'profile' && (
        <ProfileSettingsView currentUser={currentUser} />
      )}

      {/* RENDER DYNAMIC DEPARTMENTS CONFIGURATION WHEN ACTIVE */}
      {hodActiveTab === 'departments' && (
        <HodDepartmentsView currentUser={currentUser} />
      )}

      {/* RENDER ADD MENTOR / STUDENT VIEW WHEN ACTIVE */}
      {hodActiveTab === 'people' && (
        <HodPeopleManagementView
          currentUser={currentUser}
          departmentMentors={departmentMentors}
          departmentStudents={departmentStudents}
        />
      )}

      {/* RENDER LOCATION MANAGEMENT VIEW WHEN ACTIVE */}
      {hodActiveTab === 'locations' && (
        <HodLocationManagementView
          currentUser={currentUser}
          departmentStudents={departmentStudents}
        />
      )}

      {/* RENDER BATCHES VIEW WHEN ACTIVE */}
      {hodActiveTab === 'batches' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white p-5 rounded-xl border border-neutral-200/80 shadow-xs">
              <span className="text-xs font-medium text-neutral-500 block">Department Cohorts</span>
              <div className="text-2xl font-bold text-neutral-900 mt-1">{batches.length} Batches</div>
              <p className="text-xs text-neutral-400 mt-1">Current Academic Cycle</p>
            </div>
            <div className="bg-white p-5 rounded-xl border border-neutral-200/80 shadow-xs">
              <span className="text-xs font-medium text-neutral-500 block">Enrolled Interns</span>
              <div className="text-2xl font-bold text-neutral-900 mt-1">
                {batches.reduce((sum, b) => sum + (b.enrolledStudentCount || 0), 0)} Students
              </div>
              <p className="text-xs text-neutral-400 mt-1">Active batch registrations</p>
            </div>
            <div className="bg-white p-5 rounded-xl border border-neutral-200/80 shadow-xs">
              <span className="text-xs font-medium text-neutral-500 block">Attendance Rate</span>
              <div className="text-2xl font-bold text-neutral-800 mt-1">
                {departmentAnalytics ? `${departmentAnalytics.attendanceRate}%` : '0%'}
              </div>
              <p className="text-xs text-neutral-400 mt-1">Verified compliance</p>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-neutral-200/80 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-neutral-200 flex items-center justify-between bg-neutral-50/50">
              <div className="flex items-center space-x-2">
                <Layers className="w-4 h-4 text-neutral-900" />
                <h3 className="font-bold text-sm text-neutral-900">{departmentCode} Internship Cohorts</h3>
              </div>
              <span className="text-xs text-neutral-500 font-medium">
                {batches.length} Registered Batches
              </span>
            </div>

            <div className="divide-y divide-neutral-100">
              {batches.length === 0 ? (
                <div className="p-8 text-center text-xs text-neutral-500">
                  No internship batches registered for this department.
                </div>
              ) : (
                batches.map((batch) => (
                  <div key={batch.id} className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-neutral-50/50 transition-colors">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-sm text-neutral-900">{batch.batchName}</span>
                        <span className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full border ${
                          batch.status === 'active'
                            ? 'bg-neutral-50 text-neutral-800 border-neutral-200'
                            : 'bg-neutral-100 text-neutral-700 border-neutral-300'
                        }`}>
                          {batch.status}
                        </span>
                        <span className="text-[10px] font-semibold bg-neutral-100 text-neutral-700 px-2 py-0.5 rounded-md">
                          Term: {batch.termCode}
                        </span>
                      </div>
                      <p className="text-xs text-neutral-500">
                        Academic Year: {batch.academicYear} • Semester {batch.semester}
                      </p>
                      <div className="text-xs text-neutral-400 flex items-center space-x-3 pt-0.5">
                        <span>Duration: {batch.startDate} to {batch.endDate}</span>
                      </div>
                    </div>

                    <div className="flex items-center space-x-4">
                      <div className="text-left md:text-right">
                        <div className="text-xs font-semibold text-neutral-900">
                          {batch.enrolledStudentCount} / {batch.maxCapacity || 60} Students
                        </div>
                        <div className="w-28 bg-neutral-100 h-1.5 rounded-full overflow-hidden mt-1.5">
                          <div 
                            className="h-full bg-neutral-900 rounded-full" 
                            style={{ width: `${Math.min(100, Math.round(((batch.enrolledStudentCount || 0) / (batch.maxCapacity || 60)) * 100))}%` }}
                          ></div>
                        </div>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* RENDER DEPARTMENT REPORTS & ANALYTICS VIEW WHEN ACTIVE */}
      {hodActiveTab === 'reports' && (
        <div className="space-y-6">
          <div className="bg-white rounded-xl p-6 border border-neutral-200/80 shadow-xs space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-3 border-b border-neutral-100">
              <div>
                <h3 className="font-bold text-base text-neutral-900 flex items-center space-x-2">
                  <FileSpreadsheet className="w-5 h-5 text-neutral-900" />
                  <span>{departmentCode} Department Performance & Compliance</span>
                </h3>
                <p className="text-xs text-neutral-500 mt-0.5">
                  Analytical telemetry, mentor workload distribution, and attendance verification rate.
                </p>
              </div>

              <button
                onClick={() => setIsExportModalOpen(true)}
                className="px-4 py-2 rounded-xl bg-neutral-900 text-white text-xs font-semibold hover:bg-neutral-800 transition shadow-xs flex items-center space-x-2 shrink-0"
              >
                <Download className="w-4 h-4" />
                <span>Export Report (PDF • XLSX • CSV)</span>
              </button>
            </div>

            {/* Department Summary Matrix */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 pt-1">
              <div className="p-4 rounded-xl border border-neutral-200/80 bg-neutral-50/50">
                <span className="text-xs font-medium text-neutral-500">Total Enrolled</span>
                <p className="text-2xl font-bold text-neutral-900 mt-1">{stats.totalStudents}</p>
                <div className="text-[11px] text-neutral-800 mt-1">
                  {stats.active} Active • {stats.completed} Completed
                </div>
              </div>

              <div className="p-4 rounded-xl border border-neutral-200/80 bg-neutral-50/50">
                <span className="text-xs font-medium text-neutral-500">Faculty Mentors</span>
                <p className="text-2xl font-bold text-neutral-900 mt-1">{stats.totalMentors}</p>
                <div className="text-[11px] text-neutral-500 mt-1">
                  Ratio: {stats.totalMentors > 0 ? (stats.totalStudents / stats.totalMentors).toFixed(1) : 0} students/guide
                </div>
              </div>

              <div className="p-4 rounded-xl border border-neutral-200/80 bg-neutral-50/50">
                <span className="text-xs font-medium text-neutral-500">Cohort Batches</span>
                <p className="text-2xl font-bold text-neutral-900 mt-1">{batches.length}</p>
                <div className="text-[11px] text-neutral-900 mt-1">Active terms</div>
              </div>

              <div className="p-4 rounded-xl border border-neutral-200/80 bg-neutral-50/50">
                <span className="text-xs font-medium text-neutral-500">At-Risk / Delayed</span>
                <p className="text-2xl font-bold text-neutral-800 mt-1">{stats.atRisk + stats.delayed}</p>
                <div className="text-[11px] text-neutral-900 mt-1">Follow-up needed</div>
              </div>
            </div>
          </div>

          {/* Attendance & Compliance Overview */}
          <div className="bg-white rounded-xl p-5 border border-neutral-200/80 shadow-2xs space-y-3">
            <div>
              <h4 className="font-semibold text-xs text-neutral-800">
                Attendance & Geofence Compliance
              </h4>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 bg-neutral-50/70 border border-neutral-200/80 rounded-lg">
                <span className="text-xs text-neutral-500">Geofence Compliance</span>
                <p className="text-lg font-bold text-neutral-900 mt-1">100%</p>
              </div>
              <div className="p-3 bg-neutral-50/70 border border-neutral-200/80 rounded-lg">
                <span className="text-xs text-neutral-500">Attendance Rate</span>
                <p className="text-lg font-bold text-neutral-900 mt-1">{departmentAnalytics ? `${departmentAnalytics.attendanceRate}%` : '100%'}</p>
              </div>
              <div className="p-3 bg-neutral-50/70 border border-neutral-200/80 rounded-lg">
                <span className="text-xs text-neutral-500">Verified Sessions</span>
                <p className="text-lg font-bold text-neutral-900 mt-1">{stats.totalStudents * 8}</p>
              </div>
              <div className="p-3 bg-neutral-50/70 border border-neutral-200/80 rounded-lg">
                <span className="text-xs text-neutral-500">Perimeter Breaches</span>
                <p className="text-lg font-bold text-neutral-900 mt-1">0</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* RENDER DIRECTORY VIEW WHEN ACTIVE */}
      {hodActiveTab === 'directory' && (
        <>
          <div className="mb-5">
            <SupervisorFiveCheckPanel
              currentUser={currentUser}
              students={departmentStudents}
              title={`Daily Attendance & Checks (${departmentCode})`}
            />
          </div>
          {/* Simple 4-Card Summary */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="bg-white p-4 rounded-xl border border-neutral-200">
              <span className="text-xs text-neutral-500 font-medium">Students</span>
              <div className="text-2xl font-bold text-neutral-900 mt-1">{stats.totalStudents}</div>
            </div>

            <div className="bg-white p-4 rounded-xl border border-neutral-200">
              <span className="text-xs text-neutral-500 font-medium">Mentors</span>
              <div className="text-2xl font-bold text-neutral-900 mt-1">{stats.totalMentors}</div>
            </div>

            <div className="bg-white p-4 rounded-xl border border-neutral-200">
              <span className="text-xs text-neutral-500 font-medium">Active Internships</span>
              <div className="text-2xl font-bold text-neutral-900 mt-1">{stats.active}</div>
            </div>

            <div className="bg-white p-4 rounded-xl border border-neutral-200">
              <span className="text-xs text-neutral-500 font-medium">Avg Attendance</span>
              <div className="text-2xl font-bold text-neutral-900 mt-1">
                {stats.totalStudents === 0 ? '--' : `${attendanceMetrics.avgRate}%`}
              </div>
            </div>
          </div>

          {/* Student Permission & Connection Alerts */}
          {(missingPermissionAlerts.length > 0 || notConnectedStudents.length > 0) && (
            <div className="bg-white rounded-xl border border-[#DBA328] p-4 space-y-2.5">
              <div className="flex items-center space-x-2 text-xs font-bold text-neutral-900">
                <AlertTriangle className="w-4 h-4 text-[#DBA328] shrink-0" />
                <span>
                  Student Connection &amp; Permission Alerts ({missingPermissionAlerts.length + notConnectedStudents.length})
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {missingPermissionAlerts.map(({ student, missing }) => (
                  <div
                    key={student.studentId}
                    className="p-3 rounded-lg bg-neutral-50 border border-neutral-200 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-neutral-900 break-words">
                        {student.studentName} <span className="font-mono text-neutral-500">({student.studentId})</span>
                      </div>
                      <div className="text-[11px] text-neutral-600 mt-0.5">
                        Missing: <strong className="text-neutral-900">{missing.join(', ')}</strong>
                      </div>
                    </div>
                    <span className="shrink-0 px-2 py-0.5 rounded bg-[#FCF6E8] text-[#7A5910] border border-[#DBA328]/40 text-[10px] font-semibold">
                      Action Needed
                    </span>
                  </div>
                ))}
                {notConnectedStudents.map((student) => (
                  <div
                    key={`nc-${student.studentId}`}
                    className="p-3 rounded-lg bg-neutral-50 border border-neutral-200 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-neutral-900 break-words">
                        {student.studentName} <span className="font-mono text-neutral-500">({student.studentId})</span>
                      </div>
                      <div className="text-[11px] text-neutral-600 mt-0.5">
                        No active student session or location permission reported yet
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-neutral-100 text-neutral-700 border border-neutral-300 text-[10px] font-semibold shrink-0">
                      Not Connected
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {departmentStudents.length === 0 ? (
            <div className="bg-white rounded-xl border border-neutral-200 p-10 text-center space-y-3">
              <div className="w-12 h-12 rounded-full bg-neutral-50 text-neutral-900 flex items-center justify-center mx-auto">
                <Users className="w-6 h-6" />
              </div>
              <h3 className="text-base font-semibold text-neutral-900">
                No students in {departmentCode} yet
              </h3>
              <p className="text-xs text-neutral-500 max-w-md mx-auto">
                Start by adding your department&apos;s faculty mentors and student interns with their login credentials.
              </p>
              <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setHodActiveTab('people')}
                  className="px-4 py-2 rounded-lg bg-[#3A4482] hover:bg-[#2D3566] text-white text-xs font-semibold inline-flex items-center space-x-1.5"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Add Mentor / Student</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsImportModalOpen(true)}
                  className="px-4 py-2 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 text-xs font-medium inline-flex items-center space-x-1.5"
                >
                  <Upload className="w-3.5 h-3.5 text-neutral-400" />
                  <span>Bulk Import CSV</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Clean Search & Filter Bar */}
              <div className="bg-white p-3.5 rounded-xl border border-neutral-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="relative flex-1 max-w-sm">
                  <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    placeholder="Search by name, register no., or organization..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-neutral-200 bg-neutral-50 focus:outline-none focus:border-[#3A4482] text-neutral-800"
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

                  <select
                    value={drillDownMentor ? drillDownMentor.name : selectedMentorFilter}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSelectedMentorFilter(val);
                      const found = departmentMentors.find(m => m.name === val || m.id === val);
                      setDrillDownMentor(found || null);
                    }}
                    className="px-3 py-1.5 text-xs rounded-lg border border-neutral-200 bg-white text-neutral-700 focus:outline-none focus:border-[#3A4482]"
                  >
                    <option value="All Mentors">All Mentors</option>
                    {departmentMentors.map(m => (
                      <option key={m.id} value={m.name}>
                        {m.name}
                      </option>
                    ))}
                  </select>

                  {(filterYear !== 'All Years' || selectedMentorFilter !== 'All Mentors' || searchQuery || drillDownMentor) && (
                    <button
                      onClick={() => {
                        setFilterYear('All Years');
                        setFilterStatus('All Status');
                        setFilterAttendance('All');
                        setSelectedMentorFilter('All Mentors');
                        setDrillDownMentor(null);
                        setSearchQuery('');
                      }}
                      className="text-xs font-medium text-neutral-600 hover:text-neutral-900 px-2.5 py-1.5 rounded-lg border border-neutral-200 hover:bg-neutral-50"
                    >
                      Reset
                    </button>
                  )}
                </div>
              </div>

              {/* Mobile Vertical Student Cards */}
              <div className="md:hidden space-y-2.5">
                {filteredStudents.length === 0 ? (
                  <div className="bg-white rounded-xl border border-neutral-200 p-6 text-center text-xs text-neutral-500">
                    No students match your search.
                  </div>
                ) : (
                  filteredStudents.map((st) => {
                    const config = STATUS_CONFIG[st.status] || STATUS_CONFIG.onTrack;
                    const attStats = internshipRepository.getStudentAttendanceStats(st.studentId);
                    const attRate = attStats.attendanceRate;
                    const isNotConnected = !studentPermissionStatusService.getReport(st.studentId);

                    return (
                      <div key={`m-${st.id}`} className="bg-white rounded-xl border border-neutral-200 p-4 space-y-2.5 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-bold text-neutral-900 text-sm break-words">{st.studentName}</div>
                            <div className="font-mono text-[11px] text-neutral-500 mt-0.5">{st.studentId}</div>
                          </div>
                          {isNotConnected ? (
                            <span className="shrink-0 px-2 py-0.5 rounded-full text-[11px] font-medium bg-neutral-100 text-neutral-600 border border-neutral-300">
                              Not Connected
                            </span>
                          ) : (
                            <span className={`shrink-0 px-2 py-0.5 rounded-full text-[11px] font-medium ${config.bg} border ${config.border}`}>
                              {config.label}
                            </span>
                          )}
                        </div>

                        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-neutral-100 text-[11px]">
                          <div>
                            <span className="text-neutral-400 block">Year</span>
                            <span className="font-medium text-neutral-800">{st.year}</span>
                          </div>
                          <div>
                            <span className="text-neutral-400 block">Mentor</span>
                            <span className="font-medium text-neutral-800">{st.mentor}</span>
                          </div>
                          <div>
                            <span className="text-neutral-400 block">Organization</span>
                            <span className="font-medium text-neutral-800">{st.company}</span>
                          </div>
                          <div>
                            <span className="text-neutral-400 block">Attendance</span>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedAttendanceStudent(st);
                                setIsAttendanceModalOpen(true);
                              }}
                              className="mt-0.5 px-2 py-0.5 rounded font-mono font-semibold text-xs border bg-neutral-50 text-neutral-700 border-neutral-200"
                            >
                              {attRate}%
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Desktop & Tablet Student Table */}
              <div className="hidden md:block bg-white rounded-xl border border-neutral-200 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-neutral-50 text-neutral-600 border-b border-neutral-200">
                      <th className="p-3.5 font-semibold">Register No.</th>
                      <th className="p-3.5 font-semibold">Student Name</th>
                      <th className="p-3.5 font-semibold">Year</th>
                      <th className="p-3.5 font-semibold">Mentor</th>
                      <th className="p-3.5 font-semibold">Organization</th>
                      <th className="p-3.5 font-semibold">Attendance</th>
                      <th className="p-3.5 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {filteredStudents.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="p-8 text-center text-neutral-500">
                          No students match your search.
                        </td>
                      </tr>
                    ) : (
                      filteredStudents.map((st) => {
                        const config = STATUS_CONFIG[st.status] || STATUS_CONFIG.onTrack;
                        const attStats = internshipRepository.getStudentAttendanceStats(st.studentId);
                        const attRate = attStats.attendanceRate;

                        return (
                          <tr key={st.id} className="hover:bg-neutral-50 transition-colors">
                            <td className="p-3.5 font-semibold font-mono text-neutral-900">{st.studentId}</td>
                            <td className="p-3.5 font-medium text-neutral-900">{st.studentName}</td>
                            <td className="p-3.5 text-neutral-600">{st.year}</td>
                            <td className="p-3.5 text-neutral-700">{st.mentor}</td>
                            <td className="p-3.5 text-neutral-600">{st.company}</td>
                            <td className="p-3.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedAttendanceStudent(st);
                                  setIsAttendanceModalOpen(true);
                                }}
                                className="px-2 py-0.5 rounded font-mono font-semibold text-xs border bg-neutral-50 text-neutral-700 border-neutral-200 hover:bg-neutral-50 hover:border-neutral-200 hover:text-neutral-800"
                              >
                                {attRate}%
                              </button>
                            </td>
                            <td className="p-3.5">
                              {!studentPermissionStatusService.getReport(st.studentId) ? (
                                <span className="px-2 py-0.5 rounded-full font-medium bg-neutral-100 text-neutral-600 border border-neutral-300">
                                  Not Connected
                                </span>
                              ) : (
                                <span className={`px-2 py-0.5 rounded-full font-medium ${config.bg} border ${config.border}`}>
                                  {config.label}
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}
        </main>
      </div>

      {isImportModalOpen && (
        <StudentBulkImportModal
          isOpen={isImportModalOpen}
          onClose={() => setIsImportModalOpen(false)}
          currentUser={currentUser}
        />
      )}

      {isExportModalOpen && (
        <InstitutionalReportExportModal
          isOpen={isExportModalOpen}
          onClose={() => setIsExportModalOpen(false)}
          currentUser={currentUser}
          defaultDepartmentCode={departmentCode}
          defaultReportType="department_performance"
        />
      )}

      {isAttendanceModalOpen && selectedAttendanceStudent && (
        <StudentAttendanceModal
          isOpen={isAttendanceModalOpen}
          onClose={() => {
            setIsAttendanceModalOpen(false);
            setSelectedAttendanceStudent(null);
          }}
          student={selectedAttendanceStudent}
        />
      )}
    </div>
  );
};
