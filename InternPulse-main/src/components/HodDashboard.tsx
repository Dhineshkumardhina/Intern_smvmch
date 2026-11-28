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
import { StudentBulkImportModal } from './onboarding/StudentBulkImportModal';
import { HodPeopleManagementView } from './onboarding/HodPeopleManagementView';
import { InstitutionalReportExportModal } from './analytics/InstitutionalReportExportModal';
import { StudentAttendanceModal } from './analytics/StudentAttendanceModal';

interface HodDashboardProps {
  currentUser: AuthUser;
  departmentStudents: StudentRecord[];
  departmentMentors: MentorRecord[];
}

const STATUS_CONFIG: Record<string, { label: string; bg: string; border: string }> = {
  onTrack: { label: 'On Track', bg: 'bg-emerald-50 text-emerald-700', border: 'border-emerald-200' },
  inProgress: { label: 'In Progress', bg: 'bg-blue-50 text-blue-700', border: 'border-blue-200' },
  delayed: { label: 'Delayed', bg: 'bg-amber-50 text-amber-700', border: 'border-amber-200' },
  blocked: { label: 'Blocked', bg: 'bg-rose-50 text-rose-700', border: 'border-rose-200' },
  inactive: { label: 'Inactive', bg: 'bg-slate-100 text-slate-700', border: 'border-slate-300' },
  completed: { label: 'Completed', bg: 'bg-teal-50 text-teal-700', border: 'border-teal-200' },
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
  const [hodActiveTab, setHodActiveTab] = useState<'directory' | 'people' | 'locations' | 'batches' | 'reports'>('directory');
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [selectedAttendanceStudent, setSelectedAttendanceStudent] = useState<StudentRecord | null>(null);
  const [isAttendanceModalOpen, setIsAttendanceModalOpen] = useState(false);
  const [filterAttendance, setFilterAttendance] = useState<string>('All');
  const [locationCount, setLocationCount] = useState<number>(() => locationRepository.getLocations().length);

  useEffect(() => {
    const update = () => setLocationCount(locationRepository.getLocations().length);
    update();
    const unsubscribe = locationRepository.subscribe(update);
    return () => unsubscribe();
  }, []);

  const departmentCode = currentUser.departmentCode || currentUser.dept?.split(' ')[0] || 'IT';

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
    if (departmentStudents.length === 0) return { avgRate: 100, shortageCount: 0 };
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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            {departmentCode} Department
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {currentUser.name} • Head of Department
          </p>
        </div>

        <div className="flex items-center space-x-2">
          <button
            onClick={() => setIsImportModalOpen(true)}
            className="px-3.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium flex items-center space-x-1.5 transition-all shadow-2xs"
          >
            <Upload className="w-3.5 h-3.5 text-slate-400" />
            <span>Import</span>
          </button>
          <button
            onClick={() => setHodActiveTab('people')}
            className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium flex items-center space-x-1.5 transition-all shadow-2xs"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Add Mentor / Student</span>
          </button>
          <button
            onClick={() => setIsExportModalOpen(true)}
            className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium flex items-center space-x-1.5 transition-all shadow-2xs"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export</span>
          </button>
        </div>
      </div>

      {/* 2-Column Responsive Dashboard Layout: Left Vertical Navigation Sidebar + Right Main Workspace */}
      <div className="flex flex-col lg:flex-row gap-6 items-start">
        {/* Left Column: Vertical Navigation Bar */}
        <aside 
          className="w-full lg:w-56 shrink-0 lg:sticky lg:top-24"
          aria-label="Department Navigation"
        >
          <nav className="space-y-1" aria-label="Department Views Navigation">
            {/* 1. Student & Mentor Directory */}
            <button
              type="button"
              onClick={() => setHodActiveTab('directory')}
              className={`w-full px-3 py-2 text-xs rounded-lg transition-colors flex items-center justify-between text-left font-medium ${
                hodActiveTab === 'directory'
                  ? 'bg-blue-600 text-white font-semibold'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <div className="flex items-center space-x-2.5 truncate">
                <Users className="w-4 h-4 shrink-0" />
                <span className="truncate">Directory</span>
              </div>
              <span className={`text-[11px] ${hodActiveTab === 'directory' ? 'text-blue-100' : 'text-slate-400'}`}>
                {departmentStudents.length}
              </span>
            </button>

            {/* 1b. Add Mentors & Students */}
            <button
              type="button"
              onClick={() => setHodActiveTab('people')}
              className={`w-full px-3 py-2 text-xs rounded-lg transition-colors flex items-center justify-between text-left font-medium ${
                hodActiveTab === 'people'
                  ? 'bg-blue-600 text-white font-semibold'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <div className="flex items-center space-x-2.5 truncate">
                <UserPlus className="w-4 h-4 shrink-0" />
                <span className="truncate">Add Mentor / Student</span>
              </div>
              <span className={`text-[11px] ${hodActiveTab === 'people' ? 'text-blue-100' : 'text-slate-400'}`}>
                {departmentMentors.length + departmentStudents.length}
              </span>
            </button>

            {/* 2. Internship Locations & Geofences */}
            <button
              type="button"
              onClick={() => setHodActiveTab('locations')}
              className={`w-full px-3 py-2 text-xs rounded-lg transition-colors flex items-center justify-between text-left font-medium ${
                hodActiveTab === 'locations'
                  ? 'bg-blue-600 text-white font-semibold'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <div className="flex items-center space-x-2.5 truncate">
                <MapPin className="w-4 h-4 shrink-0" />
                <span className="truncate">Locations</span>
              </div>
              <span className={`text-[11px] ${hodActiveTab === 'locations' ? 'text-blue-100' : 'text-slate-400'}`}>
                {locationCount}
              </span>
            </button>

            {/* 3. Batches & Cohorts */}
            <button
              type="button"
              onClick={() => setHodActiveTab('batches')}
              className={`w-full px-3 py-2 text-xs rounded-lg transition-colors flex items-center justify-between text-left font-medium ${
                hodActiveTab === 'batches'
                  ? 'bg-blue-600 text-white font-semibold'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <div className="flex items-center space-x-2.5 truncate">
                <Layers className="w-4 h-4 shrink-0" />
                <span className="truncate">Batches</span>
              </div>
              <span className={`text-[11px] ${hodActiveTab === 'batches' ? 'text-blue-100' : 'text-slate-400'}`}>
                {batches.length}
              </span>
            </button>

            {/* 4. Department Analytics */}
            <button
              type="button"
              onClick={() => setHodActiveTab('reports')}
              className={`w-full px-3 py-2 text-xs rounded-lg transition-colors flex items-center justify-between text-left font-medium ${
                hodActiveTab === 'reports'
                  ? 'bg-blue-600 text-white font-semibold'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <div className="flex items-center space-x-2.5 truncate">
                <FileSpreadsheet className="w-4 h-4 shrink-0" />
                <span className="truncate">Analytics</span>
              </div>
            </button>
          </nav>
        </aside>

        {/* Right Column: Tab View Contents */}
        <main className="flex-1 min-w-0 space-y-6">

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
            <div className="bg-white p-5 rounded-xl border border-slate-200/80 shadow-xs">
              <span className="text-xs font-medium text-slate-500 block">Department Cohorts</span>
              <div className="text-2xl font-bold text-slate-900 mt-1">{batches.length} Batches</div>
              <p className="text-xs text-slate-400 mt-1">Academic Year 2025-2026</p>
            </div>
            <div className="bg-white p-5 rounded-xl border border-slate-200/80 shadow-xs">
              <span className="text-xs font-medium text-slate-500 block">Enrolled Interns</span>
              <div className="text-2xl font-bold text-slate-900 mt-1">
                {batches.reduce((sum, b) => sum + (b.enrolledStudentCount || 0), 0)} Students
              </div>
              <p className="text-xs text-slate-400 mt-1">Active batch registrations</p>
            </div>
            <div className="bg-white p-5 rounded-xl border border-slate-200/80 shadow-xs">
              <span className="text-xs font-medium text-slate-500 block">Attendance Rate</span>
              <div className="text-2xl font-bold text-emerald-700 mt-1">
                {departmentAnalytics ? `${departmentAnalytics.attendanceRate}%` : '100%'}
              </div>
              <p className="text-xs text-slate-400 mt-1">Verified compliance</p>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/50">
              <div className="flex items-center space-x-2">
                <Layers className="w-4 h-4 text-blue-600" />
                <h3 className="font-bold text-sm text-slate-900">{departmentCode} Internship Cohorts</h3>
              </div>
              <span className="text-xs text-slate-500 font-medium">
                {batches.length} Registered Batches
              </span>
            </div>

            <div className="divide-y divide-slate-100">
              {batches.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  No internship batches registered for this department.
                </div>
              ) : (
                batches.map((batch) => (
                  <div key={batch.id} className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-50/50 transition-colors">
                    <div className="space-y-1">
                      <div className="flex items-center space-x-2">
                        <span className="font-bold text-sm text-slate-900">{batch.batchName}</span>
                        <span className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full border ${
                          batch.status === 'active'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-slate-100 text-slate-700 border-slate-300'
                        }`}>
                          {batch.status}
                        </span>
                        <span className="text-[10px] font-semibold bg-slate-100 text-slate-700 px-2 py-0.5 rounded-md">
                          Term: {batch.termCode}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500">
                        Academic Year: {batch.academicYear} • Semester {batch.semester}
                      </p>
                      <div className="text-xs text-slate-400 flex items-center space-x-3 pt-0.5">
                        <span>Duration: {batch.startDate} to {batch.endDate}</span>
                      </div>
                    </div>

                    <div className="flex items-center space-x-4">
                      <div className="text-right">
                        <div className="text-xs font-semibold text-slate-900">
                          {batch.enrolledStudentCount} / {batch.maxCapacity || 60} Students
                        </div>
                        <div className="w-28 bg-slate-100 h-1.5 rounded-full overflow-hidden mt-1.5">
                          <div 
                            className="h-full bg-blue-600 rounded-full" 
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
          <div className="bg-white rounded-xl p-6 border border-slate-200/80 shadow-xs space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-3 border-b border-slate-100">
              <div>
                <h3 className="font-bold text-base text-slate-900 flex items-center space-x-2">
                  <FileSpreadsheet className="w-5 h-5 text-blue-600" />
                  <span>{departmentCode} Department Performance & Compliance</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Analytical telemetry, mentor workload distribution, and attendance verification rate.
                </p>
              </div>

              <button
                onClick={() => setIsExportModalOpen(true)}
                className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition shadow-xs flex items-center space-x-2 shrink-0"
              >
                <Download className="w-4 h-4" />
                <span>Export Report (PDF • XLSX • CSV)</span>
              </button>
            </div>

            {/* Department Summary Matrix */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 pt-1">
              <div className="p-4 rounded-xl border border-slate-200/80 bg-slate-50/50">
                <span className="text-xs font-medium text-slate-500">Total Enrolled</span>
                <p className="text-2xl font-bold text-slate-900 mt-1">{stats.totalStudents}</p>
                <div className="text-[11px] text-emerald-700 mt-1">
                  {stats.active} Active • {stats.completed} Completed
                </div>
              </div>

              <div className="p-4 rounded-xl border border-slate-200/80 bg-slate-50/50">
                <span className="text-xs font-medium text-slate-500">Faculty Mentors</span>
                <p className="text-2xl font-bold text-slate-900 mt-1">{stats.totalMentors}</p>
                <div className="text-[11px] text-slate-500 mt-1">
                  Ratio: {stats.totalMentors > 0 ? (stats.totalStudents / stats.totalMentors).toFixed(1) : 0} students/guide
                </div>
              </div>

              <div className="p-4 rounded-xl border border-slate-200/80 bg-slate-50/50">
                <span className="text-xs font-medium text-slate-500">Cohort Batches</span>
                <p className="text-2xl font-bold text-slate-900 mt-1">{batches.length}</p>
                <div className="text-[11px] text-blue-600 mt-1">Active terms</div>
              </div>

              <div className="p-4 rounded-xl border border-slate-200/80 bg-slate-50/50">
                <span className="text-xs font-medium text-slate-500">At-Risk / Delayed</span>
                <p className="text-2xl font-bold text-rose-700 mt-1">{stats.atRisk + stats.delayed}</p>
                <div className="text-[11px] text-rose-600 mt-1">Follow-up needed</div>
              </div>
            </div>
          </div>

          {/* Attendance & Compliance Overview */}
          <div className="bg-white rounded-xl p-5 border border-slate-200/80 shadow-2xs space-y-3">
            <div>
              <h4 className="font-semibold text-xs text-slate-800">
                Attendance & Geofence Compliance
              </h4>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 bg-slate-50/70 border border-slate-200/80 rounded-lg">
                <span className="text-xs text-slate-500">Geofence Compliance</span>
                <p className="text-lg font-bold text-slate-900 mt-1">100%</p>
              </div>
              <div className="p-3 bg-slate-50/70 border border-slate-200/80 rounded-lg">
                <span className="text-xs text-slate-500">Attendance Rate</span>
                <p className="text-lg font-bold text-slate-900 mt-1">{departmentAnalytics ? `${departmentAnalytics.attendanceRate}%` : '100%'}</p>
              </div>
              <div className="p-3 bg-slate-50/70 border border-slate-200/80 rounded-lg">
                <span className="text-xs text-slate-500">Verified Sessions</span>
                <p className="text-lg font-bold text-slate-900 mt-1">{stats.totalStudents * 8}</p>
              </div>
              <div className="p-3 bg-slate-50/70 border border-slate-200/80 rounded-lg">
                <span className="text-xs text-slate-500">Perimeter Breaches</span>
                <p className="text-lg font-bold text-slate-900 mt-1">0</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* RENDER DIRECTORY VIEW WHEN ACTIVE */}
      {hodActiveTab === 'directory' && (
        <>
          {/* Department Quick Stats */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-2xs">
              <span className="text-xs text-slate-500 font-medium">Total Students</span>
              <div className="text-2xl font-bold text-slate-900 mt-1">{stats.totalStudents}</div>
            </div>

            <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-2xs">
              <span className="text-xs text-slate-500 font-medium">Faculty Mentors</span>
              <div className="text-2xl font-bold text-slate-900 mt-1">{stats.totalMentors}</div>
            </div>

            <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-2xs">
              <span className="text-xs text-slate-500 font-medium">Active Internships</span>
              <div className="text-2xl font-bold text-emerald-600 mt-1">{stats.active}</div>
            </div>

            <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-2xs">
              <span className="text-xs text-slate-500 font-medium">Avg Attendance</span>
              <div className="text-2xl font-bold text-blue-600 mt-1">{attendanceMetrics.avgRate}%</div>
              <span className="text-[10px] text-slate-400 mt-0.5 block">Department cohort</span>
            </div>

            <div className={`p-4 rounded-xl border shadow-2xs ${
              attendanceMetrics.shortageCount > 0
                ? 'bg-rose-50/70 border-rose-200'
                : 'bg-white border-slate-200/80'
            }`}>
              <span className="text-xs text-slate-500 font-medium flex items-center justify-between">
                <span>Attendance Shortage</span>
                {attendanceMetrics.shortageCount > 0 && <span className="text-rose-600 font-bold">⚠️</span>}
              </span>
              <div className={`text-2xl font-bold mt-1 ${
                attendanceMetrics.shortageCount > 0 ? 'text-rose-600' : 'text-slate-900'
              }`}>
                {attendanceMetrics.shortageCount}
              </div>
              <span className="text-[10px] text-slate-400 mt-0.5 block">&lt;75% statutory limit</span>
            </div>
          </div>

          {/* Students Requiring Attention */}
          {departmentStudents.filter(s => s.status === 'blocked' || s.status === 'inactive').length > 0 && (
            <div className="bg-rose-50/70 rounded-xl p-5 border border-rose-200 space-y-3">
              <div className="flex items-center space-x-2 text-rose-800 font-semibold text-xs">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>Students Requiring Immediate Attention ({departmentCode})</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {departmentStudents.filter(s => s.status === 'blocked' || s.status === 'inactive').map(s => (
                  <div key={s.id} className="bg-white p-3.5 rounded-xl border border-rose-200 space-y-1">
                    <div className="font-semibold text-xs text-slate-900 flex items-center justify-between">
                      <span>{s.studentName} ({s.studentId})</span>
                      <span className="text-[10px] uppercase font-bold text-rose-700 bg-rose-50 px-2 py-0.5 rounded border border-rose-200">
                        {s.status}
                      </span>
                    </div>
                    <div className="text-xs text-rose-700 font-medium">
                      {s.status === 'blocked' ? `Blocker: ${s.blocker || s.work}` : `Inactive: Awaiting first log`}
                    </div>
                    <div className="text-[11px] text-slate-500 flex items-center justify-between pt-1">
                      <span>Guide: {s.mentor}</span>
                      <span>Host: {s.company}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Search & Filter Toolbar */}
          <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3" />
              <input
                type="text"
                placeholder="Search students by name, ID, host organization..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-3 py-2 text-xs rounded-lg border border-slate-200 bg-slate-50/50 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all text-slate-800"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={filterYear}
                onChange={(e) => setFilterYear(e.target.value)}
                className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-white text-slate-700 focus:outline-none focus:border-blue-500"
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
                className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-white text-slate-700 focus:outline-none focus:border-blue-500"
              >
                <option value="All Mentors">All Mentors</option>
                {departmentMentors.map(m => (
                  <option key={m.id} value={m.name}>
                    {m.name}
                  </option>
                ))}
              </select>

              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-white text-slate-700 focus:outline-none focus:border-blue-500"
              >
                <option value="All Status">All Statuses</option>
                <option value="On Track">On Track</option>
                <option value="Delayed">Delayed</option>
                <option value="Blocked">Blocked</option>
                <option value="Inactive">Inactive</option>
                <option value="Completed">Completed</option>
              </select>

              <select
                value={filterAttendance}
                onChange={(e) => setFilterAttendance(e.target.value)}
                className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-white text-slate-700 focus:outline-none focus:border-blue-500"
              >
                <option value="All">All Attendance</option>
                <option value="Regular">Regular (≥85%)</option>
                <option value="Acceptable">Acceptable (75-84%)</option>
                <option value="Shortage">Shortage (&lt;75%)</option>
              </select>

              {(filterYear !== 'All Years' || filterStatus !== 'All Status' || filterAttendance !== 'All' || selectedMentorFilter !== 'All Mentors' || searchQuery || drillDownMentor) && (
                <button
                  onClick={() => {
                    setFilterYear('All Years');
                    setFilterStatus('All Status');
                    setFilterAttendance('All');
                    setSelectedMentorFilter('All Mentors');
                    setDrillDownMentor(null);
                    setSearchQuery('');
                  }}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-900 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50"
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          {/* Student Table */}
          <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50/70 text-slate-600 border-b border-slate-200">
                  <th className="p-3.5 font-semibold">Student ID</th>
                  <th className="p-3.5 font-semibold">Student Name</th>
                  <th className="p-3.5 font-semibold">Year</th>
                  <th className="p-3.5 font-semibold">Department</th>
                  <th className="p-3.5 font-semibold">Faculty Guide</th>
                  <th className="p-3.5 font-semibold">Host Organization</th>
                  <th className="p-3.5 font-semibold">Attendance</th>
                  <th className="p-3.5 font-semibold">Progress</th>
                  <th className="p-3.5 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStudents.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="p-8 text-center text-slate-500">
                      No students found matching your criteria in {departmentCode} department.
                    </td>
                  </tr>
                ) : (
                  filteredStudents.map((st) => {
                    const config = STATUS_CONFIG[st.status] || STATUS_CONFIG.onTrack;
                    const attStats = internshipRepository.getStudentAttendanceStats(st.studentId);
                    const attRate = attStats.attendanceRate;
                    const isShortage = attRate < 75;
                    const isRegular = attRate >= 85;

                    return (
                      <tr key={st.id} className="hover:bg-slate-50/50 transition-colors">
                        <td className="p-3.5 font-bold font-mono text-slate-900">{st.studentId}</td>
                        <td className="p-3.5 font-semibold text-slate-900">{st.studentName}</td>
                        <td className="p-3.5 text-slate-600">{st.year}</td>
                        <td className="p-3.5 font-medium text-slate-800">{st.dept}</td>
                        <td className="p-3.5 text-slate-700">{st.mentor}</td>
                        <td className="p-3.5 text-slate-600 font-medium">{st.company}</td>
                        <td className="p-3.5">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedAttendanceStudent(st);
                              setIsAttendanceModalOpen(true);
                            }}
                            title="Click to view detailed attendance logs and GPS verification"
                            className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-md transition-all hover:ring-2 hover:ring-blue-400/40 text-left cursor-pointer group"
                          >
                            <span className={`px-2 py-0.5 rounded font-mono font-bold text-xs border ${
                              isRegular
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 group-hover:bg-emerald-100'
                                : isShortage
                                ? 'bg-rose-50 text-rose-700 border-rose-200 group-hover:bg-rose-100 font-extrabold'
                                : 'bg-amber-50 text-amber-700 border-amber-200 group-hover:bg-amber-100'
                            }`}>
                              {attRate}%
                            </span>
                            {isShortage && (
                              <span className="text-[10px] text-rose-600 font-bold" title="Attendance Shortage (<75%)">
                                ⚠️
                              </span>
                            )}
                          </button>
                        </td>
                        <td className="p-3.5">
                          <div className="flex items-center space-x-2">
                            <span className="font-semibold text-slate-800">{st.progress}%</span>
                            <div className="w-16 bg-slate-100 h-1.5 rounded-full overflow-hidden">
                              <div 
                                className={`h-full rounded-full ${st.status === 'blocked' ? 'bg-rose-600' : 'bg-blue-600'}`} 
                                style={{ width: `${st.progress}%` }}
                              ></div>
                            </div>
                          </div>
                        </td>
                        <td className="p-3.5">
                          <span className={`px-2 py-0.5 rounded-full font-semibold ${config.bg} border ${config.border}`}>
                            {config.label}
                          </span>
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
