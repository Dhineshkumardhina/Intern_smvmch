import React, { useState, useMemo } from 'react';
import { 
  Users, 
  Search, 
  Filter, 
  UserPlus, 
  FileSpreadsheet, 
  Download, 
  Eye, 
  Briefcase, 
  Power, 
  CheckCircle2, 
  AlertTriangle, 
  Clock, 
  TrendingUp, 
  Building2,
  Mail,
  Phone,
  ShieldCheck,
  RefreshCw
} from 'lucide-react';
import { StudentRecord } from '../../data/initialData';
import { AuthUser } from '../../core/auth/authUser';
import { StudentProfileModal } from './StudentProfileModal';
import { StudentOnboardingModal } from './StudentOnboardingModal';
import { BulkStudentImportModal } from './BulkStudentImportModal';
import { InternshipAssignmentModal } from './InternshipAssignmentModal';
import { internshipRepository } from '../../core/repository/internshipRepository';
import { CsvSecurity } from '../../core/utils/csvSecurity';

interface MentorStudentManagementViewProps {
  currentUser: AuthUser;
  scopedStudents: StudentRecord[];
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

export const MentorStudentManagementView: React.FC<MentorStudentManagementViewProps> = ({
  currentUser,
  scopedStudents,
  onRefreshData,
}) => {
  const mentorDept = currentUser.departmentCode || currentUser.dept?.split(' ')[0] || 'UNASSIGNED';

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState('');
  const [filterYear, setFilterYear] = useState('All Years');
  const [filterStatus, setFilterStatus] = useState('All Status');
  const [filterAccountStatus, setFilterAccountStatus] = useState('All');

  // Modals state
  const [profileModalStudent, setProfileModalStudent] = useState<StudentRecord | null>(null);
  const [assignmentModalStudent, setAssignmentModalStudent] = useState<StudentRecord | null>(null);
  const [isOnboardingOpen, setIsOnboardingOpen] = useState(false);
  const [isBulkImportOpen, setIsBulkImportOpen] = useState(false);
  const [actionToast, setActionToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setActionToast({ message, type });
    setTimeout(() => setActionToast(null), 3000);
  };

  // Scoped Department Metric Cards
  const stats = useMemo(() => {
    const total = scopedStudents.length;
    const active = scopedStudents.filter(s => (s.accountStatus || 'active') === 'active').length;
    const deactivated = scopedStudents.filter(s => s.accountStatus === 'inactive' || s.accountStatus === 'suspended').length;
    const unassigned = scopedStudents.filter(s => s.company === 'Not Assigned' || s.company === 'Unassigned').length;
    const completed = scopedStudents.filter(s => s.status === 'completed').length;
    const atRisk = scopedStudents.filter(s => s.status === 'blocked' || s.status === 'delayed').length;
    return { total, active, deactivated, unassigned, completed, atRisk };
  }, [scopedStudents]);

  // Filtered Students Stream
  const filteredStudents = useMemo(() => {
    return scopedStudents.filter(s => {
      if (filterYear !== 'All Years' && s.academicYear !== filterYear && s.year !== filterYear) {
        return false;
      }
      if (filterStatus !== 'All Status') {
        const target = filterStatus.toLowerCase().replace(/\s+/g, '');
        const current = s.status.toLowerCase();
        if (target === 'ontrack' && current !== 'ontrack' && current !== 'inprogress') return false;
        if (target !== 'ontrack' && current !== target) return false;
      }
      if (filterAccountStatus !== 'All') {
        const sAccount = s.accountStatus || 'active';
        if (sAccount !== filterAccountStatus.toLowerCase()) return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matches = 
          s.studentName.toLowerCase().includes(q) ||
          s.studentId.toLowerCase().includes(q) ||
          (s.email && s.email.toLowerCase().includes(q)) ||
          (s.phone && s.phone.includes(q)) ||
          s.company.toLowerCase().includes(q) ||
          (s.role && s.role.toLowerCase().includes(q)) ||
          s.mentor.toLowerCase().includes(q);
        if (!matches) return false;
      }
      return true;
    });
  }, [scopedStudents, filterYear, filterStatus, filterAccountStatus, searchQuery]);

  // Toggle Activation
  const handleToggleActivation = async (student: StudentRecord) => {
    const current = student.accountStatus || 'active';
    const nextStatus = current === 'active' ? 'inactive' : 'active';
    try {
      await internshipRepository.setStudentAccountStatus(student.studentId, nextStatus, currentUser);
      showToast(
        nextStatus === 'active' 
          ? `Student ${student.studentName} has been activated.` 
          : `Student ${student.studentName} has been deactivated.`
      );
      if (onRefreshData) onRefreshData();
      if (profileModalStudent?.studentId === student.studentId) {
        setProfileModalStudent(prev => prev ? { ...prev, accountStatus: nextStatus } : null);
      }
    } catch (err: any) {
      showToast(err?.message || 'Failed to update student activation status.', 'error');
    }
  };

  // Handle Onboard Student Submit
  const handleOnboardSubmit = async (data: Omit<StudentRecord, 'id'>) => {
    await internshipRepository.onboardStudent(data, currentUser);
    showToast(`Student ${data.studentName} onboarded successfully!`);
    if (onRefreshData) onRefreshData();
  };

  // Handle Bulk Commit
  const handleBulkCommit = async (validStudents: Array<Omit<StudentRecord, 'id'>>) => {
    const result = await internshipRepository.bulkImportStudents(validStudents, currentUser);
    showToast(`Successfully imported ${result.count} students!`);
    if (onRefreshData) onRefreshData();
    return result;
  };

  // Handle Assignment Submit
  const handleAssignSubmit = async (assignment: any) => {
    await internshipRepository.assignInternship(assignment, currentUser);
    showToast(`Internship placement for ${assignment.company} assigned!`);
    if (onRefreshData) onRefreshData();
  };

  // Export CSV of currently filtered students with Formula Injection Defense (CWE-1236)
  const handleExportCsv = () => {
    const headers = [
      'Register Number',
      'Student Name',
      'Email',
      'Phone',
      'Department',
      'Academic Year',
      'Host Company',
      'Role',
      'Faculty Mentor',
      'Status',
      'Account Status',
      'Progress',
      'Hours',
    ];
    const headerRow = CsvSecurity.sanitizeRow(headers);
    const rows = filteredStudents.map(s => 
      CsvSecurity.sanitizeRow([
        s.studentId,
        s.studentName,
        s.email || '',
        s.phone || '',
        s.dept || s.departmentCode,
        s.academicYear || s.year,
        s.company,
        s.role || 'Intern',
        s.mentor,
        s.status,
        s.accountStatus || 'active',
        `${s.progress}%`,
        s.hours,
      ])
    );
    const content = [headerRow, ...rows].join('\r\n');
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `SMVMCH_${mentorDept}_Students_Registry_${Date.now()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6">
      
      {/* Toast Notification */}
      {actionToast && (
        <div className={`p-3.5 rounded-2xl border text-xs font-semibold flex items-center justify-between shadow-md transition-all ${
          actionToast.type === 'success' 
            ? 'bg-neutral-50 border-neutral-200 text-neutral-900' 
            : 'bg-neutral-50 border-neutral-200 text-neutral-900'
        }`}>
          <div className="flex items-center space-x-2">
            {actionToast.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-neutral-900 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-neutral-900 shrink-0" />
            )}
            <span>{actionToast.message}</span>
          </div>
          <button onClick={() => setActionToast(null)} className="text-xs opacity-60 hover:opacity-100">✕</button>
        </div>
      )}

      {/* Top Action Bar */}
      <div className="bg-white rounded-xl p-4 sm:p-5 border border-neutral-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-neutral-900">
            Students ({mentorDept})
          </h3>
          <p className="text-xs text-neutral-500 mt-0.5">
            Add, search, and manage students in your department.
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center space-x-2 flex-wrap gap-y-2">
          <button
            onClick={() => setIsOnboardingOpen(true)}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#3A4482] text-white hover:bg-[#2D3566] flex items-center space-x-1.5"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Add Student</span>
          </button>

          <button
            onClick={() => setIsBulkImportOpen(true)}
            className="px-3 py-2 rounded-xl text-xs font-medium border border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50 flex items-center space-x-1.5"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#3A4482]" />
            <span>Import CSV</span>
          </button>

          <button
            onClick={handleExportCsv}
            className="p-2 rounded-xl text-xs font-medium border border-neutral-200 text-neutral-600 hover:bg-neutral-50"
            title="Download CSV"
          >
            <Download className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Simple 3-Card Summary */}
      <div className="grid grid-cols-3 gap-3">
        <div
          onClick={() => { setFilterYear('All Years'); setFilterStatus('All Status'); setFilterAccountStatus('All'); setSearchQuery(''); }}
          className="bg-white p-3.5 rounded-xl border border-neutral-200 cursor-pointer hover:border-[#3A4482] transition-all"
        >
          <div className="text-xs font-medium text-neutral-500">All Students</div>
          <div className="text-xl font-bold text-neutral-900 mt-0.5">{stats.total}</div>
        </div>

        <div
          onClick={() => { setFilterAccountStatus('active'); setFilterStatus('All Status'); }}
          className="bg-white p-3.5 rounded-xl border border-neutral-200 cursor-pointer hover:border-[#3A4482] transition-all"
        >
          <div className="text-xs font-medium text-neutral-500">Active</div>
          <div className="text-xl font-bold text-neutral-900 mt-0.5">{stats.active}</div>
        </div>

        <div
          onClick={() => { setFilterAccountStatus('All'); setFilterStatus('Blocked'); }}
          className="bg-white p-3.5 rounded-xl border border-neutral-200 cursor-pointer hover:border-[#3A4482] transition-all"
        >
          <div className="text-xs font-medium text-neutral-500">Needs Attention</div>
          <div className="text-xl font-bold text-neutral-900 mt-0.5">{stats.atRisk + stats.deactivated}</div>
        </div>
      </div>

      {/* Simple Search & Filter Bar */}
      <div className="bg-white p-3.5 rounded-xl border border-neutral-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center space-x-2 flex-1 flex-wrap gap-y-2">
          <div className="relative w-full sm:w-auto sm:flex-1 sm:min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search by name or register number..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-neutral-200 bg-neutral-50 w-full focus:outline-none focus:border-[#3A4482]"
            />
          </div>

          <select
            value={filterYear}
            onChange={(e) => setFilterYear(e.target.value)}
            className="px-2.5 py-1.5 text-xs rounded-lg border border-neutral-200 bg-white font-medium text-neutral-700"
          >
            <option value="All Years">All Years</option>
            {ACADEMIC_YEARS.map(yr => (
              <option key={yr} value={yr}>{yr}</option>
            ))}
          </select>

          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="px-2.5 py-1.5 text-xs rounded-lg border border-neutral-200 bg-white font-medium text-neutral-700"
          >
            <option value="All Status">All Statuses</option>
            <option value="On Track">On Track</option>
            <option value="In Progress">In Progress</option>
            <option value="Delayed">Delayed</option>
            <option value="Blocked">Blocked</option>
            <option value="Inactive">Inactive</option>
            <option value="Completed">Completed</option>
          </select>
        </div>

        {(searchQuery || filterYear !== 'All Years' || filterStatus !== 'All Status' || filterAccountStatus !== 'All') && (
          <button
            onClick={() => {
              setSearchQuery('');
              setFilterYear('All Years');
              setFilterStatus('All Status');
              setFilterAccountStatus('All');
            }}
            className="text-xs font-semibold text-[#24389C] px-3 py-1.5 rounded-lg border border-neutral-200 hover:bg-[#EFEDF6]"
          >
            Reset Filters
          </button>
        )}
      </div>

      {/* Main Student Listing Table */}
      <div className="bg-white rounded-2xl border border-neutral-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center space-x-2">
            <Users className="w-4 h-4 text-[#24389C]" />
            <h4 className="font-bold text-sm text-[#1A1B22]">
              {mentorDept} Student Interns Registry
            </h4>
          </div>
          <span className="text-xs text-[#57657A]">
            Showing <strong>{filteredStudents.length}</strong> of {scopedStudents.length} students
          </span>
        </div>

        {filteredStudents.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <Users className="w-8 h-8 text-[#757684] mx-auto opacity-50" />
            <div className="text-sm font-semibold text-[#1A1B22]">No students match the current filters.</div>
            <p className="text-xs text-[#57657A]">
              Try adjusting your search query or reset the filters.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Vertical Student Cards */}
            <div className="md:hidden divide-y divide-[#E3E1EA]">
              {filteredStudents.map((student) => {
                const isAccountActive = (student.accountStatus || 'active') === 'active';
                return (
                  <div key={`m-${student.id}`} className="p-4 space-y-2.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-[#1A1B22] break-words">{student.studentName}</div>
                        <div className="font-mono text-[10px] text-[#57657A]">
                          {student.studentId} • {student.dept || student.departmentCode} ({student.academicYear || student.year})
                        </div>
                      </div>
                      <span className="shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full bg-neutral-50 text-neutral-800 border border-neutral-200">
                        {isAccountActive ? 'Active' : 'Deactivated'}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-[11px] text-[#57657A]">
                      <div className="truncate">
                        <span className="text-[10px] uppercase block text-neutral-400">Host Company</span>
                        <span className="font-semibold text-[#1A1B22]">{student.company}</span>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase block text-neutral-400">Progress</span>
                        <span className="font-bold text-[#1A1B22]">{student.progress}%</span> ({student.hours} hrs)
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <span className="text-[11px] text-[#57657A] truncate">Guide: {student.mentor}</span>
                      <div className="flex items-center space-x-1.5 shrink-0">
                        <button
                          onClick={() => setProfileModalStudent(student)}
                          className="p-2 rounded-lg border border-neutral-200 text-[#57657A] hover:text-[#24389C]"
                          title="View profile"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => setAssignmentModalStudent(student)}
                          className="p-2 rounded-lg border border-neutral-200 text-[#57657A] hover:text-[#24389C]"
                          title="Assign placement"
                        >
                          <Briefcase className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleToggleActivation(student)}
                          className="p-2 rounded-lg border border-neutral-200 text-neutral-900"
                          title={isAccountActive ? 'Deactivate' : 'Activate'}
                        >
                          <Power className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop & Tablet Student Table */}
            <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#EFEDF6] text-[#57657A] font-semibold text-[11px] uppercase tracking-wider">
                <tr>
                  <th className="p-3">Student Intern</th>
                  <th className="p-3">Contact</th>
                  <th className="p-3">Year & Dept</th>
                  <th className="p-3">Host Placement</th>
                  <th className="p-3">Faculty Guide</th>
                  <th className="p-3">Account</th>
                  <th className="p-3">Progress</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3E1EA]">
                {filteredStudents.map(student => {
                  const config = STATUS_CONFIG[student.status] || STATUS_CONFIG.onTrack;
                  const isAccountActive = (student.accountStatus || 'active') === 'active';
                  const isMyMentee = student.mentorId?.toLowerCase() === (currentUser.mentorId || currentUser.id).toLowerCase() ||
                                     student.mentor.toLowerCase() === currentUser.name.toLowerCase();

                  return (
                    <tr key={student.id} className="hover:bg-[#FBF8FF] transition-colors">
                      {/* Student Name & Register Number */}
                      <td className="p-3">
                        <div className="flex items-center space-x-2.5">
                          <div className="w-8 h-8 rounded-lg bg-[#DEE0FF] text-[#00105C] flex items-center justify-center font-bold text-xs shrink-0">
                            {student.studentName.slice(0, 2).toUpperCase()}
                          </div>
                          <div>
                            <div className="font-bold text-[#1A1B22] flex items-center space-x-1.5">
                              <span>{student.studentName}</span>
                              {isMyMentee && (
                                <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-neutral-100 text-neutral-800">
                                  My Mentee
                                </span>
                              )}
                            </div>
                            <span className="font-mono text-[10px] text-[#57657A]">{student.studentId}</span>
                          </div>
                        </div>
                      </td>

                      {/* Contact */}
                      <td className="p-3 text-[11px]">
                        <div className="flex items-center space-x-1 text-[#57657A] font-mono">
                          <Mail className="w-3 h-3 text-[#757684]" />
                          <span className="truncate max-w-[130px]">{student.email || 'None'}</span>
                        </div>
                        <div className="flex items-center space-x-1 text-[#57657A] mt-0.5">
                          <Phone className="w-3 h-3 text-[#757684]" />
                          <span>{student.phone || '+91 98401 00000'}</span>
                        </div>
                      </td>

                      {/* Year & Dept */}
                      <td className="p-3">
                        <div className="font-bold text-[#1A1B22]">{student.dept || student.departmentCode}</div>
                        <div className="text-[11px] text-[#57657A]">{student.academicYear || student.year}</div>
                      </td>

                      {/* Host Company & Role */}
                      <td className="p-3">
                        <div className="font-semibold text-[#1A1B22] flex items-center space-x-1">
                          <Building2 className="w-3 h-3 text-[#24389C]" />
                          <span className="truncate max-w-[130px]">{student.company}</span>
                        </div>
                        <div className="text-[11px] text-[#57657A] truncate max-w-[130px]">{student.role || 'Intern'}</div>
                      </td>

                      {/* Faculty Guide */}
                      <td className="p-3 font-medium text-[#1A1B22]">
                        <span className="text-xs">{student.mentor}</span>
                      </td>

                      {/* Account Status Badge */}
                      <td className="p-3">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          isAccountActive
                            ? 'bg-neutral-50 text-neutral-800 border border-neutral-200'
                            : 'bg-neutral-50 text-neutral-800 border border-neutral-200'
                        }`}>
                          {isAccountActive ? 'Active' : 'Deactivated'}
                        </span>
                      </td>

                      {/* Progress */}
                      <td className="p-3">
                        <div className="flex items-center space-x-2">
                          <div className="w-16 bg-[#EFEDF6] h-1.5 rounded-full overflow-hidden">
                            <div 
                              className={`h-full rounded-full ${student.status === 'blocked' ? 'bg-neutral-900' : 'bg-[#24389C]'}`}
                              style={{ width: `${student.progress}%` }}
                            />
                          </div>
                          <span className="font-bold text-[11px] text-[#1A1B22]">{student.progress}%</span>
                        </div>
                        <div className="text-[10px] text-[#57657A] mt-0.5 font-medium">{student.hours} hrs logged</div>
                      </td>

                      {/* Actions */}
                      <td className="p-3 text-right">
                        <div className="flex items-center justify-end space-x-1">
                          {/* View Profile */}
                          <button
                            onClick={() => setProfileModalStudent(student)}
                            className="p-1.5 rounded-lg border border-neutral-200 text-[#57657A] hover:text-[#24389C] hover:bg-[#EFEDF6]"
                            title="View student profile details"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>

                          {/* Assign Internship */}
                          <button
                            onClick={() => setAssignmentModalStudent(student)}
                            className="p-1.5 rounded-lg border border-neutral-200 text-[#57657A] hover:text-[#24389C] hover:bg-[#EFEDF6]"
                            title="Assign or update internship placement"
                          >
                            <Briefcase className="w-3.5 h-3.5" />
                          </button>

                          {/* Toggle Activation */}
                          <button
                            onClick={() => handleToggleActivation(student)}
                            className={`p-1.5 rounded-lg border ${
                              isAccountActive 
                                ? 'border-neutral-200 text-neutral-900 hover:bg-neutral-50' 
                                : 'border-neutral-200 text-neutral-900 hover:bg-neutral-50'
                            }`}
                            title={isAccountActive ? 'Deactivate student account' : 'Activate student account'}
                          >
                            <Power className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>

      {/* MODALS */}
      {/* 1. Student Profile Modal */}
      <StudentProfileModal
        isOpen={!!profileModalStudent}
        student={profileModalStudent}
        currentUser={currentUser}
        onClose={() => setProfileModalStudent(null)}
        onToggleActivation={handleToggleActivation}
        onOpenAssignment={(st) => setAssignmentModalStudent(st)}
      />

      {/* 2. Student Onboarding Modal */}
      <StudentOnboardingModal
        isOpen={isOnboardingOpen}
        currentUser={currentUser}
        onClose={() => setIsOnboardingOpen(false)}
        onSubmit={handleOnboardSubmit}
        existingStudents={scopedStudents}
      />

      {/* 3. Bulk CSV Import Modal */}
      <BulkStudentImportModal
        isOpen={isBulkImportOpen}
        currentUser={currentUser}
        existingStudents={scopedStudents}
        onClose={() => setIsBulkImportOpen(false)}
        onImportSuccess={() => {
          if (onRefreshData) onRefreshData();
        }}
        onCommitImport={handleBulkCommit}
      />

      {/* 4. Internship Assignment Modal */}
      <InternshipAssignmentModal
        isOpen={!!assignmentModalStudent}
        student={assignmentModalStudent}
        currentUser={currentUser}
        onClose={() => setAssignmentModalStudent(null)}
        onAssign={handleAssignSubmit}
      />

    </div>
  );
};

