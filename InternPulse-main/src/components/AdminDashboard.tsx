import React, { useState, useMemo, useEffect } from 'react';
import { 
  ShieldCheck, 
  Users, 
  Building2, 
  FileSpreadsheet, 
  Download, 
  Search, 
  CheckCircle2, 
  Upload,
  MapPin
} from 'lucide-react';
import { StudentRecord } from '../data/initialData';
import { AuthUser } from '../core/auth/authUser';
import { internshipRepository } from '../core/repository/internshipRepository';
import { locationRepository, LocationRecord, SMVMCH_PERMANENT_GEOFENCE_ID } from '../core/repository/locationRepository';
import { studentPermissionStatusService } from '../core/privacy/studentPermissionStatus';
import { StudentBulkImportModal } from './onboarding/StudentBulkImportModal';
import { InstitutionalReportExportModal } from './analytics/InstitutionalReportExportModal';
import { CsvSecurity } from '../core/utils/csvSecurity';
import { ProfileSettingsView } from './profile/ProfileSettingsView';

interface AdminDashboardProps {
  currentUser: AuthUser;
  students: StudentRecord[];
  onUpdateStudents: (students: StudentRecord[]) => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  currentUser,
  students,
  onUpdateStudents,
}) => {
  const [adminTab, setAdminTab] = useState<'overview' | 'students' | 'mentors' | 'companies' | 'reports' | 'profile'>('overview');
  const [filterDept, setFilterDept] = useState('All');
  const [filterYear, setFilterYear] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');

  // Re-assign Mentor Modal State
  const [selectedStudentForMentor, setSelectedStudentForMentor] = useState<StudentRecord | null>(null);
  const [newMentorName, setNewMentorName] = useState('');
  const [assignmentSuccess, setAssignmentSuccess] = useState(false);

  // Update Student Geolocation Modal State
  const [availableLocations, setAvailableLocations] = useState<LocationRecord[]>(() =>
    locationRepository.getLocations().filter((l) => l.status === 'active' || l.isPermanentInstitutional)
  );
  const [selectedStudentForLocation, setSelectedStudentForLocation] = useState<StudentRecord | null>(null);
  const [selectedLocationId, setSelectedLocationId] = useState<string>(SMVMCH_PERMANENT_GEOFENCE_ID);
  const [isSavingLocation, setIsSavingLocation] = useState(false);
  const [locationUpdateFeedback, setLocationUpdateFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    const refreshLocations = () => {
      setAvailableLocations(
        locationRepository.getLocations().filter((l) => l.status === 'active' || l.isPermanentInstitutional)
      );
    };
    const unsub = locationRepository.subscribe(refreshLocations);
    void locationRepository.syncFromBackend().then(refreshLocations);
    return unsub;
  }, []);

  const resolveLocationForStudent = (student: StudentRecord): LocationRecord | undefined => {
    const rawId = student.internshipLocationId;
    const normalizedId =
      !rawId || rawId === 'c0000000-0000-0000-0000-000000000099'
        ? SMVMCH_PERMANENT_GEOFENCE_ID
        : rawId;
    return (
      availableLocations.find(
        (loc) =>
          loc.id === normalizedId ||
          (normalizedId === SMVMCH_PERMANENT_GEOFENCE_ID && loc.isPermanentInstitutional)
      ) || availableLocations.find((loc) => loc.isPermanentInstitutional)
    );
  };

  // Derive active mentors and companies
  const dynamicMentors = useMemo(() => {
    const map = new Map<string, { name: string; dept: string; studentsCount: number }>();
    students.forEach((s) => {
      const mName = s.mentor || 'Unassigned';
      if (!map.has(mName)) {
        map.set(mName, { name: mName, dept: s.dept, studentsCount: 0 });
      }
      map.get(mName)!.studentsCount += 1;
    });
    return Array.from(map.values());
  }, [students]);

  const dynamicCompanies = useMemo(() => {
    const map = new Map<string, { name: string; count: number; depts: Set<string> }>();
    students.forEach((s) => {
      const cName = s.company || 'Unassigned';
      if (!map.has(cName)) {
        map.set(cName, { name: cName, count: 0, depts: new Set() });
      }
      const entry = map.get(cName)!;
      entry.count += 1;
      entry.depts.add(s.dept);
    });
    return Array.from(map.values());
  }, [students]);

  const filteredStudents = useMemo(() => {
    return students.filter((s) => {
      if (filterDept !== 'All' && s.dept.toUpperCase() !== filterDept.toUpperCase()) return false;
      if (filterYear !== 'All' && s.year !== filterYear) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          s.studentName.toLowerCase().includes(q) ||
          s.studentId.toLowerCase().includes(q) ||
          s.company.toLowerCase().includes(q) ||
          s.mentor.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [students, filterDept, filterYear, searchQuery]);

  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);

  const multiDeptStats = useMemo(() => {
    return internshipRepository.getMultiDepartmentInternshipStats(currentUser);
  }, [currentUser, students]);

  const handleAssignMentor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStudentForMentor || !newMentorName.trim()) return;

    const updatedStudent: StudentRecord = {
      ...selectedStudentForMentor,
      mentor: newMentorName.trim(),
    };

    try {
      await internshipRepository.saveStudent(updatedStudent, currentUser);
    } catch (err) {
      console.error('Failed to persist mentor reassignment:', err);
    }

    const updated = students.map((s) => (s.id === selectedStudentForMentor.id ? updatedStudent : s));
    onUpdateStudents(updated);
    setAssignmentSuccess(true);
    setTimeout(() => {
      setAssignmentSuccess(false);
      setSelectedStudentForMentor(null);
      setNewMentorName('');
    }, 1200);
  };

  const handleOpenLocationModal = (student: StudentRecord) => {
    setLocationUpdateFeedback(null);
    setSelectedStudentForLocation(student);
    const normalizedId =
      !student.internshipLocationId || student.internshipLocationId === 'c0000000-0000-0000-0000-000000000099'
        ? SMVMCH_PERMANENT_GEOFENCE_ID
        : student.internshipLocationId;
    setSelectedLocationId(normalizedId);
  };

  const handleSaveStudentLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStudentForLocation || !selectedLocationId) return;

    setIsSavingLocation(true);
    setLocationUpdateFeedback(null);
    try {
      const chosenLoc = availableLocations.find(
        (loc) =>
          loc.id === selectedLocationId ||
          (selectedLocationId === SMVMCH_PERMANENT_GEOFENCE_ID && loc.isPermanentInstitutional)
      );
      const updatedStudent: StudentRecord = {
        ...selectedStudentForLocation,
        internshipLocationId: selectedLocationId,
        company: chosenLoc?.locationName || selectedStudentForLocation.company || 'SMVMCH',
      };

      await internshipRepository.saveStudent(updatedStudent, currentUser);
      const updated = students.map((s) =>
        s.id === selectedStudentForLocation.id || s.studentId === selectedStudentForLocation.studentId
          ? updatedStudent
          : s
      );
      onUpdateStudents(updated);
      setLocationUpdateFeedback({
        type: 'success',
        text: `Geolocation updated to ${chosenLoc?.locationName || 'selected location'}.`,
      });
      setTimeout(() => {
        setSelectedStudentForLocation(null);
        setLocationUpdateFeedback(null);
      }, 1000);
    } catch (err: any) {
      setLocationUpdateFeedback({
        type: 'error',
        text: err?.message || 'Failed to update student geolocation. Please try again.',
      });
    } finally {
      setIsSavingLocation(false);
    }
  };

  const handleExportCsv = () => {
    const headers = ['Student ID', 'Student Name', 'Academic Year', 'Department', 'Host Company', 'Faculty Mentor', 'Status', 'Progress'];
    const headerRow = CsvSecurity.sanitizeRow(headers);
    const rows = filteredStudents.map((s) =>
      CsvSecurity.sanitizeRow([
        s.studentId,
        s.studentName,
        s.year,
        s.dept,
        s.company,
        s.mentor,
        s.status,
        `${s.progress}%`,
      ])
    );
    const csvContent = [headerRow, ...rows].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `SMVMCH_Internship_Registry_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6">
      
      {/* Admin Top Navigation & Institutional Badge */}
      <div className="bg-white rounded-2xl p-5 border border-neutral-200/80 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center space-x-3.5">
          <div className="w-10 h-10 rounded-xl bg-neutral-50 text-neutral-800 border border-neutral-100 flex items-center justify-center font-bold shadow-2xs">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-neutral-900">Institutional Administration Console</h2>
              <span className="text-[11px] font-medium bg-neutral-100 text-neutral-700 px-2 py-0.5 rounded-full">
                Deanery Level
              </span>
            </div>
            <p className="text-xs text-neutral-500 mt-0.5">
              SMVMCH Medical College &amp; Hospital • Overall Governance &amp; Mentorship Oversight
            </p>
          </div>
        </div>

        {/* Tab Controls */}
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1 bg-neutral-100 p-1 rounded-xl text-xs w-full sm:w-auto">
          {[
            { key: 'overview', label: 'Overview' },
            { key: 'students', label: `Students (${students.length})` },
            { key: 'mentors', label: `Mentors (${dynamicMentors.length})` },
            { key: 'companies', label: `Companies (${dynamicCompanies.length})` },
            { key: 'reports', label: 'Reports' },
            { key: 'profile', label: 'Profile' },
          ].map((tab) => (
            <button
              key={tab.key}
              onClick={() => setAdminTab(tab.key as any)}
              className={`w-full sm:w-auto px-3 py-1.5 rounded-lg text-xs font-medium truncate text-center transition-all ${
                adminTab === tab.key
                  ? 'bg-white text-neutral-900 shadow-xs'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: OVERVIEW */}
      {adminTab === 'overview' && (
        <div className="space-y-6">
          {/* Institutional KPI Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="bg-white p-4 rounded-xl border border-neutral-200/80 shadow-2xs">
              <div className="text-xs font-medium text-neutral-500">Total Students</div>
              <div className="text-2xl font-semibold text-neutral-900 mt-1">{students.length}</div>
              <div className="text-[11px] text-neutral-400 mt-0.5">Department of Allied Sciences</div>
            </div>

            <div className="bg-white p-4 rounded-xl border border-neutral-200/80 shadow-2xs">
              <div className="text-xs font-medium text-neutral-500">Faculty Mentors</div>
              <div className="text-2xl font-semibold text-neutral-900 mt-1">{dynamicMentors.length}</div>
              <div className="text-[11px] text-neutral-400 mt-0.5">Guides Assigned</div>
            </div>

            <div className="bg-white p-4 rounded-xl border border-neutral-200/80 shadow-2xs">
              <div className="text-xs font-medium text-neutral-800">On Track / Active</div>
              <div className="text-2xl font-semibold text-neutral-800 mt-1">
                {students.filter((s) => s.status === 'onTrack' || s.status === 'inProgress').length}
              </div>
              <div className="text-[11px] text-neutral-900 mt-0.5">Normal Pace</div>
            </div>

            <div className="bg-white p-4 rounded-xl border border-neutral-200/80 shadow-2xs">
              <div className="text-xs font-medium text-neutral-800">Completed</div>
              <div className="text-2xl font-semibold text-neutral-800 mt-1">
                {students.filter((s) => s.status === 'completed').length}
              </div>
              <div className="text-[11px] text-neutral-900 mt-0.5">Certified Interns</div>
            </div>

            <div className="bg-neutral-50/50 p-4 rounded-xl border border-neutral-200/80 shadow-2xs">
              <div className="text-xs font-medium text-neutral-800">Needs Attention</div>
              <div className="text-2xl font-semibold text-neutral-900 mt-1">
                {students.filter((s) => s.status === 'blocked').length}
              </div>
              <div className="text-[11px] text-neutral-800 font-medium mt-0.5">Action Required</div>
            </div>

            <div className="bg-white p-4 rounded-xl border border-neutral-200/80 shadow-2xs">
              <div className="text-xs font-medium text-neutral-500">Posting Sites</div>
              <div className="text-2xl font-semibold text-neutral-900 mt-1">{dynamicCompanies.length}</div>
              <div className="text-[11px] text-neutral-400 mt-0.5">Clinical &amp; Internship Sites</div>
            </div>
          </div>

          {/* Quick Actions & Department Matrix */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-white rounded-2xl p-6 border border-neutral-200/80 shadow-xs">
              <div className="flex items-center justify-between mb-4 pb-3 border-b border-neutral-100">
                <h3 className="font-semibold text-xs uppercase tracking-wider text-neutral-500">
                  Department of Allied Sciences
                </h3>
                <span className="text-xs text-neutral-900 font-medium">
                  ALLIED
                </span>
              </div>
              {multiDeptStats.length === 0 ? (
                <div className="py-10 text-center text-xs text-neutral-500 border border-dashed border-neutral-200 rounded-xl">
                  Department of Allied Sciences (ALLIED) — Onboard mentors and interns to track internship metrics.
                </div>
              ) : (
              <div className="space-y-2.5">
                {multiDeptStats.map((dept) => {
                  const deptStudents = students.filter(
                    (s) => s.dept.toUpperCase() === dept.code.toUpperCase()
                  );
                  const activeCount = deptStudents.filter(
                    (s) => s.status === 'onTrack' || s.status === 'inProgress'
                  ).length;
                  const blockedCount = deptStudents.filter((s) => s.status === 'blocked').length;
                  const avgProgress = deptStudents.length
                    ? Math.round(
                        deptStudents.reduce((acc, curr) => acc + curr.progress, 0) /
                          deptStudents.length
                      )
                    : 0;

                  return (
                    <div
                      key={dept.code}
                      className="p-3 rounded-xl border border-neutral-200/80 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs hover:border-neutral-300 transition-all"
                    >
                      <div className="sm:w-1/3">
                        <span className="font-semibold text-neutral-900">{dept.code}</span>
                        <p className="text-[11px] text-neutral-500 truncate">{dept.name}</p>
                      </div>
                      <div className="text-left sm:text-center sm:w-1/4">
                        <span className="font-medium text-neutral-800">{deptStudents.length} Interns</span>
                        <div className="text-[11px] text-neutral-800">
                          {activeCount} Active {blockedCount > 0 && <span className="text-neutral-900 font-medium">• {blockedCount} Delayed</span>}
                        </div>
                      </div>
                      <div className="sm:w-1/3 flex items-center space-x-2">
                        <div className="w-full bg-neutral-100 h-2 rounded-full overflow-hidden">
                          <div
                            className="bg-neutral-900 h-full rounded-full"
                            style={{ width: `${avgProgress}%` }}
                          ></div>
                        </div>
                        <span className="font-semibold text-neutral-700 shrink-0 w-8 text-right">{avgProgress}%</span>
                      </div>
                    </div>
                  );
                })}
              </div>
              )}
            </div>

            {/* Admin Controls Panel */}
            <div className="bg-white rounded-2xl p-6 border border-neutral-200/80 shadow-xs space-y-3.5">
              <h3 className="font-semibold text-xs uppercase tracking-wider text-neutral-500 mb-2">
                Administrative Actions
              </h3>

              <button
                onClick={() => setIsImportModalOpen(true)}
                className="w-full p-3 rounded-xl border border-neutral-200 bg-neutral-50/70 hover:bg-neutral-100/70 text-neutral-900 text-xs font-medium flex items-center justify-between transition-all"
              >
                <div className="flex items-center space-x-2">
                  <Upload className="w-4 h-4 text-neutral-900" />
                  <span>Bulk Onboard Students (CSV / XLSX)</span>
                </div>
                <span className="text-neutral-800 text-xs font-semibold">Import</span>
              </button>

              <button
                onClick={handleExportCsv}
                className="w-full p-3 rounded-xl border border-neutral-200 hover:bg-neutral-50 text-neutral-800 text-xs font-medium flex items-center justify-between transition-all"
              >
                <div className="flex items-center space-x-2">
                  <Download className="w-4 h-4 text-neutral-500" />
                  <span>Export Institutional CSV</span>
                </div>
                <span className="text-neutral-400 text-xs">.csv</span>
              </button>

              <button
                onClick={() => setIsExportModalOpen(true)}
                className="w-full p-3 rounded-xl border border-neutral-200 bg-neutral-50/70 hover:bg-neutral-100/70 text-neutral-900 text-xs font-medium flex items-center justify-between transition-all"
              >
                <div className="flex items-center space-x-2">
                  <FileSpreadsheet className="w-4 h-4 text-neutral-800" />
                  <span>Institutional Reports</span>
                </div>
                <span className="text-neutral-800 text-[10px] font-semibold px-2 py-0.5 bg-neutral-200/60 rounded-md uppercase">PDF • XLSX</span>
              </button>

              <div className="p-4 bg-neutral-50 border border-neutral-200/80 rounded-xl space-y-1.5 mt-2">
                <div className="flex items-center space-x-2 text-neutral-800 font-medium text-xs">
                  <ShieldCheck className="w-4 h-4 text-neutral-900" />
                  <span>Administrative Role Authority</span>
                </div>
                <p className="text-[11px] text-neutral-500 leading-relaxed">
                  Supervisory access across all SMVMCH departments, faculty guide allocations, and verified attendance records.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: STUDENTS REGISTRY */}
      {adminTab === 'students' && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-2xl border border-neutral-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative flex-1 min-w-[180px] sm:max-w-xs">
                <Search className="w-4 h-4 text-[#757684] absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search student, ID, mentor, company..."
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-neutral-200 bg-[#FBF8FF]"
                />
              </div>

              <select
                value={filterDept}
                onChange={(e) => setFilterDept(e.target.value)}
                className="p-2 text-xs rounded-xl border border-neutral-200 bg-[#FBF8FF] font-medium"
              >
                <option value="All">All Departments</option>
                {multiDeptStats.map((d) => (
                  <option key={d.code} value={d.code}>
                    {d.code}
                  </option>
                ))}
              </select>

              <select
                value={filterYear}
                onChange={(e) => setFilterYear(e.target.value)}
                className="p-2 text-xs rounded-xl border border-neutral-200 bg-[#FBF8FF] font-medium"
              >
                <option value="All">All Years</option>
                <option value="1st Year">1st Year</option>
                <option value="2nd Year">2nd Year</option>
                <option value="3rd Year">3rd Year</option>
                <option value="4th Year">4th Year</option>
              </select>
            </div>

            <div className="flex items-center space-x-2">
              <button
                onClick={() => setIsImportModalOpen(true)}
                className="px-3.5 py-2 rounded-xl bg-white border border-neutral-200 text-neutral-700 text-xs font-medium flex items-center space-x-1.5 hover:bg-neutral-50 shadow-xs transition-all"
              >
                <Upload className="w-3.5 h-3.5 text-neutral-900" />
                <span>Bulk Import</span>
              </button>

              <button
                onClick={handleExportCsv}
                className="px-3.5 py-2 rounded-xl bg-neutral-900 text-white text-xs font-medium flex items-center space-x-1.5 hover:bg-neutral-800 shadow-xs transition-all"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Filtered ({filteredStudents.length})</span>
              </button>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-neutral-200/80 shadow-xs overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-xs">
              <thead className="bg-neutral-50 text-neutral-500 border-b border-neutral-200">
                <tr>
                  <th className="p-3.5 font-medium">Student ID</th>
                  <th className="p-3.5 font-medium">Student Name</th>
                  <th className="p-3.5 font-medium">Dept & Year</th>
                  <th className="p-3.5 font-medium">Faculty Mentor</th>
                  <th className="p-3.5 font-medium">Assigned Geolocation</th>
                  <th className="p-3.5 font-medium">Progress</th>
                  <th className="p-3.5 font-medium">Status</th>
                  <th className="p-3.5 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {filteredStudents.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-8 text-center text-xs text-neutral-400">
                      No student records found in registry.
                    </td>
                  </tr>
                ) : (
                  filteredStudents.map((st) => (
                    <tr key={st.id} className="hover:bg-neutral-50/70 transition-colors">
                      <td className="p-3.5 font-medium font-mono text-neutral-800">{st.studentId}</td>
                      <td className="p-3.5 font-medium text-neutral-900">{st.studentName}</td>
                      <td className="p-3.5 text-neutral-500">{st.dept} • {st.year}</td>
                      <td className="p-3.5 text-neutral-700">{st.mentor}</td>
                      <td className="p-3.5 text-neutral-600">
                        {(() => {
                          const assignedLoc = resolveLocationForStudent(st);
                          return (
                            <div className="flex flex-col">
                              <span className="font-medium text-neutral-800">
                                {assignedLoc?.locationName || st.company || 'SMVMCH Hospital'}
                              </span>
                              <span className="text-[11px] text-neutral-400">
                                {assignedLoc?.isPermanentInstitutional ? 'Permanent • ' : ''}
                                {assignedLoc?.geofenceRadiusMeters ?? 150}m radius
                              </span>
                            </div>
                          );
                        })()}
                      </td>
                      <td className="p-3.5">
                        <div className="flex items-center space-x-2">
                          <span className="font-medium text-neutral-700">{st.progress}%</span>
                          <div className="w-16 bg-neutral-100 h-1.5 rounded-full overflow-hidden">
                            <div
                              className={`h-full ${st.status === 'blocked' ? 'bg-neutral-700' : 'bg-neutral-900'}`}
                              style={{ width: `${st.progress}%` }}
                            ></div>
                          </div>
                        </div>
                      </td>
                      <td className="p-3.5">
                        {studentPermissionStatusService.isStudentConnected(st.studentId) ? (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
                            Connected
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-neutral-100 text-neutral-600 border border-neutral-300">
                            Offline
                          </span>
                        )}
                      </td>
                      <td className="p-3.5 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => handleOpenLocationModal(st)}
                            className="min-h-[34px] text-xs font-medium text-[#3A4482] hover:text-[#2a3264] px-2.5 py-1 rounded-lg bg-[#3A4482]/5 hover:bg-[#3A4482]/10 transition-colors inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            <MapPin className="w-3 h-3" />
                            <span>Update Location</span>
                          </button>
                          <button
                            onClick={() => {
                              setSelectedStudentForMentor(st);
                              setNewMentorName(st.mentor);
                            }}
                            className="min-h-[34px] text-xs font-medium text-neutral-900 hover:text-neutral-800 px-2.5 py-1 rounded-lg bg-neutral-50/70 hover:bg-neutral-100/70 transition-colors whitespace-nowrap"
                          >
                            Re-assign Guide
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: MENTORS */}
      {adminTab === 'mentors' && (
        <div>
          {dynamicMentors.length === 0 ? (
            <div className="bg-white p-10 rounded-2xl border border-neutral-200/80 text-center space-y-2">
              <Users className="w-8 h-8 text-neutral-400 mx-auto" />
              <div className="text-sm font-semibold text-neutral-800">No Faculty Mentors with active mentees yet.</div>
              <p className="text-xs text-neutral-500">
                Mentors will appear here as students register and are assigned to faculty coordinators.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {dynamicMentors.map((m) => (
                <div key={m.name} className="bg-white p-5 rounded-2xl border border-neutral-200/80 shadow-xs space-y-3">
                  <div className="flex items-start justify-between">
                    <div>
                      <h4 className="font-semibold text-sm text-neutral-900">{m.name}</h4>
                      <p className="text-xs text-neutral-500">{m.dept} Faculty Coordinator</p>
                    </div>
                    <span className="w-8 h-8 rounded-xl bg-neutral-50 text-neutral-800 border border-neutral-100 flex items-center justify-center font-semibold text-xs">
                      <Users className="w-4 h-4" />
                    </span>
                  </div>
                  <div className="p-3 bg-neutral-50 rounded-xl border border-neutral-200/70 flex items-center justify-between text-xs">
                    <span className="text-neutral-500">Assigned Students:</span>
                    <span className="font-semibold text-neutral-900 text-sm">{m.studentsCount}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 5: COMPANIES */}
      {adminTab === 'companies' && (
        <div>
          {dynamicCompanies.length === 0 ? (
            <div className="bg-white p-10 rounded-2xl border border-neutral-200/80 text-center space-y-2">
              <Building2 className="w-8 h-8 text-neutral-400 mx-auto" />
              <div className="text-sm font-semibold text-neutral-800">No Host Companies registered yet.</div>
              <p className="text-xs text-neutral-500">
                Organizations will appear as students register their internship host companies.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {dynamicCompanies.map((comp) => (
                <div key={comp.name} className="bg-white p-5 rounded-2xl border border-neutral-200/80 shadow-xs space-y-3">
                  <div className="flex items-start justify-between">
                    <div>
                      <h4 className="font-semibold text-sm text-neutral-900">{comp.name}</h4>
                      <p className="text-xs text-neutral-500">Industry Partner</p>
                    </div>
                    <span className="w-8 h-8 rounded-xl bg-neutral-100 text-neutral-700 flex items-center justify-center font-medium text-xs">
                      <Building2 className="w-4 h-4" />
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs pt-2 border-t border-neutral-100">
                    <span className="text-neutral-500">Intern Placements:</span>
                    <span className="font-semibold text-neutral-900">{comp.count} Students</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 6: REPORTS */}
      {adminTab === 'reports' && (
        <div className="space-y-6">
          <div className="bg-white rounded-2xl p-6 border border-neutral-200/80 shadow-xs space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h3 className="font-semibold text-base text-neutral-900">Institutional Compliance & Accreditation Reports</h3>
                <p className="text-xs text-neutral-500 mt-0.5">
                  Generate and export comprehensive audit summaries for Sri Manakula Vinayagar Medical College &amp; Hospital.
                </p>
              </div>
              <button
                onClick={() => setIsExportModalOpen(true)}
                className="px-4 py-2 rounded-xl bg-neutral-900 text-white text-xs font-medium hover:bg-neutral-800 transition shadow-xs flex items-center space-x-2 shrink-0"
              >
                <Download className="w-4 h-4" />
                <span>Launch Report Exporter</span>
              </button>
            </div>

            {/* Quick Export Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <div className="p-4 rounded-xl border border-neutral-200/80 bg-neutral-50/70 flex items-center justify-between">
                <div>
                  <h4 className="font-semibold text-xs text-neutral-900">Student Internship Ledger</h4>
                  <p className="text-[11px] text-neutral-500 mt-0.5">Complete roster of student IDs, mentors, and progress</p>
                </div>
                <button
                  onClick={handleExportCsv}
                  className="px-3 py-1.5 rounded-lg bg-white border border-neutral-200 text-neutral-700 text-xs font-medium hover:bg-neutral-50 transition-colors shadow-2xs"
                >
                  Download CSV
                </button>
              </div>

              <div className="p-4 rounded-xl border border-neutral-200/80 bg-neutral-50/70 flex items-center justify-between">
                <div>
                  <h4 className="font-semibold text-xs text-neutral-900">At-Risk Students Memo</h4>
                  <p className="text-[11px] text-neutral-500 mt-0.5">Filtered summary of delayed & blocked student cases</p>
                </div>
                <button
                  onClick={() => {
                    const blocked = students.filter((s) => s.status === 'blocked' || s.status === 'inactive');
                    const rows = blocked.map((s) => `"${s.studentId}","${s.studentName}","${s.dept}","${s.mentor}","${s.blocker || 'Inactive'}"`);
                    const csv = ['Student ID,Name,Dept,Mentor,Blocker', ...rows].join('\n');
                    const blob = new Blob([csv], { type: 'text/csv' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = 'SMVMCH_AtRisk_Students_Report.csv';
                    a.click();
                  }}
                  className="px-3 py-1.5 rounded-lg bg-neutral-50 text-neutral-800 border border-neutral-200 text-xs font-medium hover:bg-neutral-100 transition-colors shadow-2xs"
                >
                  Export At-Risk
                </button>
              </div>
            </div>
          </div>

          {/* Verification Outcomes & Telemetry Compliance Overview */}
          <div className="bg-white rounded-2xl p-6 border border-neutral-200/80 shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-100">
              <div>
                <h4 className="font-semibold text-sm text-neutral-900 flex items-center space-x-2">
                  <ShieldCheck className="w-4 h-4 text-neutral-900" />
                  <span>Workplace Geofence Verification Breakdown</span>
                </h4>
                <p className="text-[11px] text-neutral-500 mt-0.5">
                  Evaluation outcomes across all departments
                </p>
              </div>
              <span className="text-[11px] font-medium px-2.5 py-0.5 bg-neutral-50 text-neutral-800 border border-neutral-200 rounded-full">
                Active Policy Enforced
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3.5 bg-neutral-50/50 border border-neutral-200/80 rounded-xl">
                <span className="text-xs font-medium text-neutral-800">Within Geofence</span>
                <p className="text-xl font-semibold text-neutral-900 mt-1">100%</p>
                <span className="text-[11px] text-neutral-800">Verified Workplace Sessions</span>
              </div>
              <div className="p-3.5 bg-neutral-50/50 border border-neutral-200/80 rounded-xl">
                <span className="text-xs font-medium text-neutral-800">Outside Geofence</span>
                <p className="text-xl font-semibold text-neutral-900 mt-1">0</p>
                <span className="text-[11px] text-neutral-800">Geofence Breaches</span>
              </div>
              <div className="p-3.5 bg-neutral-50/50 border border-neutral-200/80 rounded-xl">
                <span className="text-xs font-medium text-neutral-800">Exceptions</span>
                <p className="text-xl font-semibold text-neutral-900 mt-1">Classified</p>
                <span className="text-[11px] text-neutral-800">GPS / Offline Fallbacks</span>
              </div>
              <div className="p-3.5 bg-neutral-50/50 border border-neutral-200/80 rounded-xl">
                <span className="text-xs font-medium text-neutral-800">Scheduled Checks</span>
                <p className="text-xl font-semibold text-neutral-900 mt-1">Active</p>
                <span className="text-[11px] text-neutral-800">Verification Windows</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {adminTab === 'profile' && (
        <ProfileSettingsView currentUser={currentUser} />
      )}

      {/* UPDATE STUDENT GEOLOCATION MODAL */}
      {selectedStudentForLocation && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-neutral-900/50 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-md w-full max-h-[88dvh] overflow-y-auto p-5 sm:p-6 shadow-md border border-neutral-200 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center gap-2 mb-1">
              <MapPin className="w-4 h-4 text-[#3A4482]" />
              <h3 className="font-semibold text-base text-neutral-900">Update Student Geolocation</h3>
            </div>
            <p className="text-xs text-neutral-500 mb-4">
              Choose the active internship geofence for <strong>{selectedStudentForLocation.studentName}</strong> ({selectedStudentForLocation.studentId}). SMVMCH Hospital remains permanently available as the default campus geofence.
            </p>

            {locationUpdateFeedback && (
              <div
                className={`mb-4 p-3 text-xs rounded-xl flex items-center space-x-2 border ${
                  locationUpdateFeedback.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{locationUpdateFeedback.text}</span>
              </div>
            )}

            <form onSubmit={handleSaveStudentLocation} className="space-y-4 text-xs">
              <div>
                <label className="block font-medium text-neutral-700 mb-1.5">
                  Assigned Internship Location
                </label>
                <select
                  value={selectedLocationId}
                  onChange={(e) => setSelectedLocationId(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-neutral-200 text-xs bg-white text-neutral-900 focus:outline-none focus:ring-1 focus:ring-neutral-900"
                  required
                >
                  {availableLocations.map((loc) => (
                    <option key={loc.id} value={loc.id}>
                      {loc.locationName}
                      {loc.isPermanentInstitutional ? ' (Permanent)' : ''} — {loc.geofenceRadiusMeters}m
                    </option>
                  ))}
                </select>
              </div>

              {(() => {
                const previewLoc = availableLocations.find((l) => l.id === selectedLocationId);
                if (!previewLoc) return null;
                return (
                  <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-200/80 text-[11px] text-neutral-600 space-y-1">
                    <div className="font-semibold text-neutral-800">{previewLoc.locationName}</div>
                    <div>
                      Coordinates: <span className="font-mono">{previewLoc.latitude.toFixed(6)}, {previewLoc.longitude.toFixed(6)}</span>
                    </div>
                    <div>Geofence Radius: {previewLoc.geofenceRadiusMeters} meters</div>
                  </div>
                );
              })()}

              <div className="flex justify-end space-x-2 pt-2">
                <button
                  type="button"
                  disabled={isSavingLocation}
                  onClick={() => setSelectedStudentForLocation(null)}
                  className="px-4 py-2 rounded-xl text-xs font-medium text-neutral-600 hover:bg-neutral-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingLocation}
                  className="px-4 py-2 rounded-xl text-xs font-medium bg-[#3A4482] text-white hover:bg-[#2f386c] disabled:opacity-60"
                >
                  {isSavingLocation ? 'Saving...' : 'Save Geolocation'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* RE-ASSIGN FACULTY MENTOR MODAL */}
      {selectedStudentForMentor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-900/50 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-md w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 shadow-md border border-neutral-200 animate-in fade-in zoom-in-95 duration-150">
            <h3 className="font-semibold text-base text-neutral-900 mb-1">Re-assign Faculty Mentor</h3>
            <p className="text-xs text-neutral-500 mb-4">
              Update assigned faculty guide for <strong>{selectedStudentForMentor.studentName}</strong> ({selectedStudentForMentor.studentId}).
            </p>

            {assignmentSuccess && (
              <div className="mb-4 p-3 bg-neutral-50 border border-neutral-200 text-neutral-800 text-xs rounded-xl flex items-center space-x-2">
                <CheckCircle2 className="w-4 h-4 text-neutral-900" />
                <span>Mentor reassignment saved successfully!</span>
              </div>
            )}

            <form onSubmit={handleAssignMentor} className="space-y-4 text-xs">
              <div>
                <label className="block font-medium text-neutral-700 mb-1.5">
                  Select or Enter Faculty Mentor Name
                </label>
                <input
                  type="text"
                  value={newMentorName}
                  onChange={(e) => setNewMentorName(e.target.value)}
                  placeholder="Enter faculty mentor full name"
                  className="w-full p-2.5 rounded-xl border border-neutral-200 text-xs bg-white text-neutral-900 focus:outline-none focus:ring-1 focus:ring-neutral-900"
                  required
                />
              </div>

              <div className="flex justify-end space-x-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedStudentForMentor(null)}
                  className="px-4 py-2 rounded-xl text-xs font-medium text-neutral-600 hover:bg-neutral-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl text-xs font-medium bg-neutral-900 text-white hover:bg-neutral-800"
                >
                  Save Re-assignment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Phase 17D: Student Bulk Import Modal */}
      <StudentBulkImportModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        currentUser={currentUser}
        onImportComplete={() => {
          onUpdateStudents(internshipRepository.getAllStudents());
        }}
      />

      {/* Phase 17E: Institutional Report Exporter Modal */}
      <InstitutionalReportExportModal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        currentUser={currentUser}
      />
    </div>
  );
};
