import React, { useState, useEffect } from 'react';
import {
  UserPlus,
  Users,
  GraduationCap,
  CheckCircle2,
  AlertTriangle,
  Mail,
  Building2,
  Briefcase,
  Phone,
  Hash,
  Lock,
  Eye,
  EyeOff,
  Pencil,
  Trash2,
  X,
  MapPin,
} from 'lucide-react';
import { AuthUser } from '../../core/auth/authUser';
import { authService } from '../../core/auth/authService';
import { MentorRecord, StudentRecord, DepartmentRecord } from '../../data/initialData';
import { internshipRepository } from '../../core/repository/internshipRepository';
import {
  locationRepository,
  LocationRecord,
  SMVMCH_PERMANENT_GEOFENCE_ID,
} from '../../core/repository/locationRepository';

interface HodPeopleManagementViewProps {
  currentUser: AuthUser;
  departmentMentors: MentorRecord[];
  departmentStudents: StudentRecord[];
}

export const HodPeopleManagementView: React.FC<HodPeopleManagementViewProps> = ({
  currentUser,
  departmentMentors,
  departmentStudents,
}) => {
  const [departments, setDepartments] = useState<DepartmentRecord[]>(() =>
    internshipRepository.getAllDepartments(currentUser).filter((d) => d.status === 'active')
  );
  useEffect(() => {
    const sync = () =>
      setDepartments(
        internshipRepository.getAllDepartments(currentUser).filter((d) => d.status === 'active')
      );
    sync();
    return internshipRepository.subscribe(sync);
  }, [currentUser]);

  const rawDefaultDept = (currentUser.departmentCode || currentUser.dept?.split(' ')[0] || '').toUpperCase();
  const defaultDept =
    rawDefaultDept && rawDefaultDept !== 'ADMIN' && rawDefaultDept !== 'ALL'
      ? rawDefaultDept
      : departments[0]?.code || 'ALLIED';
  const [activeSubTab, setActiveSubTab] = useState<'mentor' | 'student'>('mentor');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Mentor Form State (Create + Edit)
  const [editingMentorId, setEditingMentorId] = useState<string | null>(null);
  const [mentorName, setMentorName] = useState('');
  const [mentorEmail, setMentorEmail] = useState('');
  const [mentorPassword, setMentorPassword] = useState('');
  const [showMentorPassword, setShowMentorPassword] = useState(false);
  const [mentorId, setMentorId] = useState('');
  const [mentorDept, setMentorDept] = useState(defaultDept);
  const [mentorDesignation, setMentorDesignation] = useState('Assistant Professor');
  const [mentorCapacity, setMentorCapacity] = useState('15');

  // Student Form State (Create + Edit)
  const PRESET_BATCHES = [
    '2026-2027 (Batch A)',
    '2026-2027 (Batch B)',
    '2025-2026',
    '2024-2025',
    '2023-2024',
  ];
  const [editingStudentId, setEditingStudentId] = useState<string | null>(null);
  const [studentRegNo, setStudentRegNo] = useState('');
  const [studentName, setStudentName] = useState('');
  const [studentEmail, setStudentEmail] = useState('');
  const [studentPassword, setStudentPassword] = useState('');
  const [showStudentPassword, setShowStudentPassword] = useState(false);
  const [studentPhone, setStudentPhone] = useState('');
  const [studentYear, setStudentYear] = useState('3rd Year');
  const [studentBatch, setStudentBatch] = useState('');
  const [customBatchName, setCustomBatchName] = useState('');
  const [studentDept, setStudentDept] = useState(defaultDept);
  const [assignedMentorId, setAssignedMentorId] = useState('');
  const [studentLocationId, setStudentLocationId] = useState(SMVMCH_PERMANENT_GEOFENCE_ID);
  const [availableLocations, setAvailableLocations] = useState<LocationRecord[]>(() =>
    locationRepository.getLocations()
  );
  const [studentCompany, setStudentCompany] = useState('SMVMCH');
  const [studentRole, setStudentRole] = useState('Intern');

  useEffect(() => {
    const syncLocs = () => setAvailableLocations(locationRepository.getLocations());
    syncLocs();
    const unsub = locationRepository.subscribe(syncLocs);
    locationRepository.syncFromBackend().catch(() => {});
    return () => unsub();
  }, []);

  useEffect(() => {
    if (departments.length === 0) return;
    const fallback = defaultDept;
    if (!editingMentorId && (!mentorDept || mentorDept === 'UNASSIGNED')) {
      setMentorDept(fallback);
    }
    if (!editingStudentId && (!studentDept || studentDept === 'UNASSIGNED')) {
      setStudentDept(fallback);
    }
  }, [departments, defaultDept, editingMentorId, editingStudentId, mentorDept, studentDept]);

  const resetMentorForm = () => {
    setEditingMentorId(null);
    setMentorName('');
    setMentorEmail('');
    setMentorPassword('');
    setMentorId('');
    setMentorDept(defaultDept);
    setMentorDesignation('Assistant Professor');
    setMentorCapacity('15');
  };

  const resetStudentForm = () => {
    setEditingStudentId(null);
    setStudentRegNo('');
    setStudentName('');
    setStudentEmail('');
    setStudentPassword('');
    setStudentPhone('');
    setStudentYear('3rd Year');
    setStudentBatch('');
    setCustomBatchName('');
    setStudentDept(defaultDept);
    setAssignedMentorId('');
    setStudentLocationId(SMVMCH_PERMANENT_GEOFENCE_ID);
    setStudentCompany('SMVMCH');
    setStudentRole('Intern');
  };

  const handleEditMentorClick = (m: MentorRecord) => {
    setActiveSubTab('mentor');
    setFeedback(null);
    setEditingMentorId(m.id);
    setMentorId(m.id);
    setMentorName(m.name);
    setMentorEmail(m.email);
    setMentorPassword('');
    setMentorDept(m.departmentCode || defaultDept);
    setMentorDesignation(m.designation || 'Faculty Mentor');
    setMentorCapacity(String(m.capacity || 15));
  };

  const handleDeleteMentorClick = async (m: MentorRecord) => {
    if (!window.confirm(`Delete mentor "${m.name}" (${m.id})?`)) return;
    setFeedback(null);
    try {
      await internshipRepository.deleteMentor(m.id, currentUser);
      if (editingMentorId === m.id) resetMentorForm();
      setFeedback({ type: 'success', text: `Mentor "${m.name}" deleted.` });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Failed to delete mentor.' });
    }
  };

  const handleEditStudentClick = (s: StudentRecord) => {
    setActiveSubTab('student');
    setFeedback(null);
    setEditingStudentId(s.studentId);
    setStudentRegNo(s.studentId);
    setStudentName(s.studentName);
    setStudentEmail(s.email || '');
    setStudentPassword('');
    setStudentPhone(s.phone || '');
    setStudentYear(s.year || s.academicYear || '3rd Year');
    const existingBatch = s.batchName || '';
    if (!existingBatch) {
      setStudentBatch('');
      setCustomBatchName('');
    } else if (PRESET_BATCHES.includes(existingBatch)) {
      setStudentBatch(existingBatch);
      setCustomBatchName('');
    } else {
      setStudentBatch('__CUSTOM__');
      setCustomBatchName(existingBatch);
    }
    setStudentDept(s.departmentCode || s.dept || defaultDept);
    setAssignedMentorId(s.mentorId || '');
    const normalizedLocId =
      s.internshipLocationId === 'c0000000-0000-0000-0000-000000000099'
        ? SMVMCH_PERMANENT_GEOFENCE_ID
        : s.internshipLocationId || SMVMCH_PERMANENT_GEOFENCE_ID;
    setStudentLocationId(normalizedLocId);
    setStudentCompany(s.company || 'SMVMCH');
    setStudentRole(s.role || 'Intern');
  };

  const handleDeleteStudentClick = async (s: StudentRecord) => {
    if (!window.confirm(`Delete student "${s.studentName}" (${s.studentId})?`)) return;
    setFeedback(null);
    try {
      await internshipRepository.deleteStudent(s.studentId, currentUser);
      if (editingStudentId === s.studentId) resetStudentForm();
      setFeedback({ type: 'success', text: `Student "${s.studentName}" deleted.` });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Failed to delete student.' });
    }
  };

  const handleSaveMentor = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const cleanName = mentorName.trim();
    const cleanEmail = mentorEmail.trim().toLowerCase();
    const cleanId = (editingMentorId || mentorId.trim() || `MENTOR_${mentorDept}_${Date.now().toString().slice(-4)}`).toUpperCase();

    if (!cleanName || !cleanEmail) {
      setFeedback({ type: 'error', text: 'Please enter the mentor full name and email address.' });
      return;
    }

    // Password required on create; optional on edit (only update if provided)
    if (!editingMentorId && mentorPassword.length < 8) {
      setFeedback({ type: 'error', text: 'Please set a login password of at least 8 characters for the mentor.' });
      return;
    }
    if (editingMentorId && mentorPassword.length > 0 && mentorPassword.length < 8) {
      setFeedback({ type: 'error', text: 'New password must be at least 8 characters.' });
      return;
    }

    setIsSaving(true);
    try {
      const existing = departmentMentors.find(m => m.id === editingMentorId);
      const updatedMentor: MentorRecord = {
        id: cleanId,
        name: cleanName,
        email: cleanEmail,
        institutionId: currentUser.institutionId,
        institutionCode: currentUser.institutionCode || 'SMVMCH',
        departmentCode: mentorDept,
        departmentCodes: [mentorDept],
        assignedStudentsCount: existing?.assignedStudentsCount ?? 0,
        capacity: Math.max(1, parseInt(mentorCapacity, 10) || 15),
        studentIds: existing?.studentIds ?? [],
        averageProgress: existing?.averageProgress ?? 0,
        atRiskCount: existing?.atRiskCount ?? 0,
        designation: mentorDesignation.trim() || 'Faculty Mentor',
      };

      if (editingMentorId) {
        const updateRes = await authService.updateProvisionedAccount({
          email: cleanEmail,
          previousEmail: existing?.email,
          password: mentorPassword.length >= 8 ? mentorPassword : undefined,
          role: 'mentor',
          fullName: cleanName,
          departmentCode: mentorDept,
          mentorId: cleanId,
        });
        if (!updateRes.success) {
          setFeedback({ type: 'error', text: updateRes.message || 'Failed to update mentor login credentials.' });
          setIsSaving(false);
          return;
        }
        await internshipRepository.saveMentor(updatedMentor, currentUser);
      } else {
        const authRes = await authService.provisionSupabaseAccount(cleanEmail, mentorPassword, 'mentor', {
          id: cleanId,
          mentorId: cleanId,
          name: cleanName,
          departmentCode: mentorDept,
        });
        if (!authRes.success) {
          setFeedback({ type: 'error', text: authRes.message || 'Failed to create mentor login credentials.' });
          setIsSaving(false);
          return;
        }
        await internshipRepository.saveMentor(updatedMentor, currentUser);
      }

      setFeedback({
        type: 'success',
        text: editingMentorId
          ? `Mentor "${cleanName}" (${cleanId}) updated${mentorPassword.length >= 8 ? ' with new password' : ''}.`
          : `Mentor "${cleanName}" (${cleanId}) added with login credentials (${cleanEmail}).`,
      });
      resetMentorForm();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Failed to save mentor.' });
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const cleanReg = (editingStudentId || studentRegNo.trim()).toUpperCase();
    const cleanName = studentName.trim();
    const cleanEmail = (studentEmail.trim() || `${cleanReg.toLowerCase()}@smvmch.ac.in`).toLowerCase();

    const resolvedBatch =
      studentBatch === '__CUSTOM__' ? customBatchName.trim() : studentBatch.trim();

    if (!cleanReg || !cleanName) {
      setFeedback({ type: 'error', text: 'Please enter the student register number and full name.' });
      return;
    }

    if (!resolvedBatch) {
      setFeedback({ type: 'error', text: 'Please select or enter the student batch.' });
      return;
    }

    if (!editingStudentId && studentPassword.length < 8) {
      setFeedback({ type: 'error', text: 'Please set a login password of at least 8 characters for the student.' });
      return;
    }
    if (editingStudentId && studentPassword.length > 0 && studentPassword.length < 8) {
      setFeedback({ type: 'error', text: 'New password must be at least 8 characters.' });
      return;
    }

    const selectedMentor = departmentMentors.find(m => m.id === assignedMentorId);

    setIsSaving(true);
    try {
      const existing = departmentStudents.find(s => s.studentId === editingStudentId);
      const updatedStudent: StudentRecord = {
        ...(existing || {}),
        id: existing?.id || `st-${cleanReg.toLowerCase()}`,
        studentId: cleanReg,
        studentName: cleanName,
        institutionId: currentUser.institutionId,
        institutionCode: currentUser.institutionCode || 'SMVMCH',
        email: cleanEmail,
        phone: studentPhone.trim() || undefined,
        academicYear: studentYear,
        year: studentYear,
        batchName: resolvedBatch,
        departmentCode: studentDept,
        dept: studentDept,
        internshipLocationId: studentLocationId || SMVMCH_PERMANENT_GEOFENCE_ID,
        company: studentCompany.trim() || 'SMVMCH',
        mentorId: selectedMentor?.id || '',
        mentor: selectedMentor?.name || 'Unassigned',
        mentorEmail: selectedMentor?.email || '',
        role: studentRole.trim() || 'Intern',
        status: existing?.status || 'onTrack',
        accountStatus: existing?.accountStatus || 'active',
        progress: existing?.progress ?? 0,
        hours: existing?.hours ?? 0,
        work: existing?.work || 'Added by HOD. Ready for internship attendance.',
        time: existing?.time || 'Just now',
      };

      if (editingStudentId) {
        const updateRes = await authService.updateProvisionedAccount({
          email: cleanEmail,
          previousEmail: existing?.email,
          password: studentPassword.length >= 8 ? studentPassword : undefined,
          role: 'student',
          fullName: cleanName,
          phone: studentPhone.trim() || undefined,
          departmentCode: studentDept,
          studentId: cleanReg,
          mentorId: selectedMentor?.id || '',
          batchName: resolvedBatch,
        });
        if (!updateRes.success) {
          setFeedback({ type: 'error', text: updateRes.message || 'Failed to update student login credentials.' });
          setIsSaving(false);
          return;
        }
        await internshipRepository.saveStudent(updatedStudent, currentUser);
      } else {
        const authRes = await authService.provisionSupabaseAccount(cleanEmail, studentPassword, 'student', {
          id: cleanReg,
          studentId: cleanReg,
          mentorId: selectedMentor?.id,
          name: cleanName,
          departmentCode: studentDept,
          year: studentYear,
          phone: studentPhone.trim() || undefined,
          company: studentCompany.trim() || 'SMVMCH',
          internshipRole: studentRole.trim() || 'Intern',
          ...(resolvedBatch ? { batchName: resolvedBatch } : {}),
        } as any);
        if (!authRes.success) {
          setFeedback({ type: 'error', text: authRes.message || 'Failed to create student login credentials.' });
          setIsSaving(false);
          return;
        }
        await internshipRepository.saveStudent(updatedStudent, currentUser);
      }

      setFeedback({
        type: 'success',
        text: editingStudentId
          ? `Student "${cleanName}" (${cleanReg}) updated${studentPassword.length >= 8 ? ' with new password' : ''}.`
          : `Student "${cleanName}" (${cleanReg}) added with login credentials (${cleanEmail})${selectedMentor ? ` and assigned to ${selectedMentor.name}` : ''}.`,
      });
      resetStudentForm();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Failed to save student.' });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Sub-tab Switcher */}
      <div className="bg-white rounded-xl border border-neutral-200 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-base font-bold text-neutral-900 flex items-start gap-2">
            <UserPlus className="w-4 h-4 text-[#3A4482] shrink-0 mt-1" />
            <span>Manage Teachers (Mentors) &amp; Students ({defaultDept})</span>
          </h2>
          <p className="text-xs text-neutral-500 mt-1">
            Create, edit, or delete faculty mentors and student interns with their login credentials.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:inline-flex gap-1 bg-neutral-100 p-1 rounded-xl text-xs font-semibold w-full sm:w-auto shrink-0">
          <button
            type="button"
            onClick={() => {
              setActiveSubTab('mentor');
              setFeedback(null);
            }}
            className={`min-w-0 w-full sm:w-auto px-2.5 sm:px-4 py-2 rounded-lg flex items-center justify-center gap-1.5 transition-all ${
              activeSubTab === 'mentor'
                ? 'bg-white text-[#3A4482] shadow-2xs'
                : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            <Users className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Mentors ({departmentMentors.length})</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveSubTab('student');
              setFeedback(null);
            }}
            className={`min-w-0 w-full sm:w-auto px-2.5 sm:px-4 py-2 rounded-lg flex items-center justify-center gap-1.5 transition-all ${
              activeSubTab === 'student'
                ? 'bg-white text-[#3A4482] shadow-2xs'
                : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            <GraduationCap className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Students ({departmentStudents.length})</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center space-x-2.5 ${
            feedback.type === 'success'
              ? 'bg-neutral-50 border-[#3A4482]/30 text-neutral-900'
              : 'bg-neutral-50 border-neutral-400 text-neutral-900'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-[#3A4482] shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-[#DBA328] shrink-0" />
          )}
          <span className="font-medium">{feedback.text}</span>
        </div>
      )}

      {/* Main Content: Form + Live List */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Form */}
        <div className="lg:col-span-6 bg-white rounded-xl border border-neutral-200 p-4 sm:p-6">
          {activeSubTab === 'mentor' ? (
            <form onSubmit={handleSaveMentor} className="space-y-4 text-xs">
              <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
                <h3 className="text-sm font-bold text-neutral-900">
                  {editingMentorId ? `Edit Teacher (${editingMentorId})` : 'Add New Teacher / Mentor'}
                </h3>
                {editingMentorId && (
                  <button
                    type="button"
                    onClick={resetMentorForm}
                    className="text-xs text-neutral-500 hover:text-neutral-900 inline-flex items-center space-x-1"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Cancel Edit</span>
                  </button>
                )}
              </div>

              <div>
                <label className="block font-semibold text-neutral-700 mb-1">
                  Full Name <span className="text-neutral-900">*</span>
                </label>
                <input
                  type="text"
                  value={mentorName}
                  onChange={e => setMentorName(e.target.value)}
                  placeholder="Enter faculty mentor full name"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 focus:outline-none focus:border-[#3A4482]"
                  required
                />
              </div>

              <div>
                <label className="block font-semibold text-neutral-700 mb-1">
                  Institutional Email <span className="text-neutral-900">*</span>
                </label>
                <div className="relative">
                  <Mail className="w-3.5 h-3.5 text-neutral-400 absolute left-3.5 top-3" />
                  <input
                    type="email"
                    value={mentorEmail}
                    onChange={e => setMentorEmail(e.target.value)}
                    placeholder="e.g. faculty@smvmch.ac.in"
                    className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-neutral-200 focus:outline-none focus:border-[#3A4482]"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-neutral-700 mb-1">
                  {editingMentorId ? 'New Login Password (leave blank to keep current)' : 'Login Password *'}
                </label>
                <div className="relative">
                  <Lock className="w-3.5 h-3.5 text-neutral-400 absolute left-3.5 top-3" />
                  <input
                    type={showMentorPassword ? 'text' : 'password'}
                    value={mentorPassword}
                    onChange={e => setMentorPassword(e.target.value)}
                    placeholder={editingMentorId ? 'Leave blank to keep existing (min 8 chars)' : 'Minimum 8 characters'}
                    minLength={editingMentorId ? undefined : 8}
                    className="w-full pl-9 pr-9 py-2.5 rounded-xl border border-neutral-200 focus:outline-none focus:border-[#3A4482]"
                    required={!editingMentorId}
                  />
                  <button
                    type="button"
                    onClick={() => setShowMentorPassword(!showMentorPassword)}
                    className="absolute right-3 top-2.5 text-neutral-400 hover:text-neutral-600"
                  >
                    {showMentorPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-neutral-700 mb-1">
                    Mentor ID
                  </label>
                  <div className="relative">
                    <Hash className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-3" />
                    <input
                      type="text"
                      value={mentorId}
                      disabled={Boolean(editingMentorId)}
                      onChange={e => setMentorId(e.target.value)}
                      placeholder={`MENTOR_${mentorDept}_01`}
                      className="w-full pl-8 pr-3 py-2.5 rounded-xl border border-neutral-200 focus:outline-none focus:border-[#3A4482] disabled:bg-neutral-100"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-neutral-700 mb-1">
                    Department
                  </label>
                  <select
                    value={mentorDept}
                    onChange={e => setMentorDept(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-neutral-200 bg-white focus:outline-none focus:border-[#3A4482]"
                  >
                    {departments.length === 0 ? (
                      <option value="ALLIED">ALLIED — Department of Allied Sciences</option>
                    ) : (
                      departments.map(d => (
                        <option key={d.code} value={d.code}>
                          {d.code} — {d.name}
                        </option>
                      ))
                    )}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-neutral-700 mb-1">
                    Designation
                  </label>
                  <input
                    type="text"
                    value={mentorDesignation}
                    onChange={e => setMentorDesignation(e.target.value)}
                    placeholder="Assistant Professor"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 focus:outline-none focus:border-[#3A4482]"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-neutral-700 mb-1">
                    Max Students
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={mentorCapacity}
                    onChange={e => setMentorCapacity(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 focus:outline-none focus:border-[#3A4482]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isSaving}
                className="w-full py-2.5 px-4 bg-[#3A4482] hover:bg-[#2D3566] text-white font-semibold rounded-xl transition-all flex items-center justify-center space-x-2 disabled:opacity-60"
              >
                <UserPlus className="w-4 h-4" />
                <span>{isSaving ? 'Saving...' : editingMentorId ? 'Update Teacher' : 'Add Teacher'}</span>
              </button>
            </form>
          ) : (
            <form onSubmit={handleSaveStudent} className="space-y-4 text-xs">
              <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
                <h3 className="text-sm font-bold text-neutral-900">
                  {editingStudentId ? `Edit Student (${editingStudentId})` : 'Add New Student Intern'}
                </h3>
                {editingStudentId && (
                  <button
                    type="button"
                    onClick={resetStudentForm}
                    className="text-xs text-neutral-500 hover:text-neutral-900 inline-flex items-center space-x-1"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Cancel Edit</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-neutral-700 mb-1">
                    Register Number <span className="text-neutral-900">*</span>
                  </label>
                  <input
                    type="text"
                    value={studentRegNo}
                    disabled={Boolean(editingStudentId)}
                    onChange={e => setStudentRegNo(e.target.value)}
                    placeholder="e.g. SMVMCH-INT-001"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 focus:outline-none focus:border-[#3A4482] uppercase disabled:bg-neutral-100"
                    required
                  />
                </div>

                <div>
                  <label className="block font-semibold text-neutral-700 mb-1">
                    Academic Year
                  </label>
                  <select
                    value={studentYear}
                    onChange={e => setStudentYear(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-neutral-200 bg-white focus:outline-none focus:border-[#3A4482]"
                  >
                    <option value="1st Year">1st Year</option>
                    <option value="2nd Year">2nd Year</option>
                    <option value="3rd Year">3rd Year</option>
                    <option value="4th Year">4th Year</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-neutral-700 mb-1">
                    Batch <span className="text-neutral-900">*</span>
                  </label>
                  <select
                    value={studentBatch}
                    onChange={e => setStudentBatch(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-neutral-200 bg-white focus:outline-none focus:border-[#3A4482]"
                    required
                  >
                    <option value="">-- Select Batch --</option>
                    {PRESET_BATCHES.map(b => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                    <option value="__CUSTOM__">Custom Batch...</option>
                  </select>
                </div>

                {studentBatch === '__CUSTOM__' && (
                  <div>
                    <label className="block font-semibold text-neutral-700 mb-1">
                      Custom Batch Name <span className="text-neutral-900">*</span>
                    </label>
                    <input
                      type="text"
                      value={customBatchName}
                      onChange={e => setCustomBatchName(e.target.value)}
                      placeholder="e.g. 2026-2027 CRRI Batch 1"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 focus:outline-none focus:border-[#3A4482]"
                      required
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="block font-semibold text-neutral-700 mb-1">
                  Student Full Name <span className="text-neutral-900">*</span>
                </label>
                <input
                  type="text"
                  value={studentName}
                  onChange={e => setStudentName(e.target.value)}
                  placeholder="Enter student full name"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 focus:outline-none focus:border-[#3A4482]"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-neutral-700 mb-1">
                    Email <span className="text-neutral-900">*</span>
                  </label>
                  <input
                    type="email"
                    value={studentEmail}
                    onChange={e => setStudentEmail(e.target.value)}
                    placeholder="intern@smvmch.ac.in"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 focus:outline-none focus:border-[#3A4482]"
                    required
                  />
                </div>

                <div>
                  <label className="block font-semibold text-neutral-700 mb-1">
                    {editingStudentId ? 'New Password (optional)' : 'Login Password *'}
                  </label>
                  <div className="relative">
                    <Lock className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-3" />
                    <input
                      type={showStudentPassword ? 'text' : 'password'}
                      value={studentPassword}
                      onChange={e => setStudentPassword(e.target.value)}
                      placeholder={editingStudentId ? 'Leave blank to keep (min 8 chars)' : 'Min 8 chars'}
                      minLength={editingStudentId ? undefined : 8}
                      className="w-full pl-8 pr-8 py-2.5 rounded-xl border border-neutral-200 focus:outline-none focus:border-[#3A4482]"
                      required={!editingStudentId}
                    />
                    <button
                      type="button"
                      onClick={() => setShowStudentPassword(!showStudentPassword)}
                      className="absolute right-2.5 top-2.5 text-neutral-400 hover:text-neutral-600"
                    >
                      {showStudentPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-neutral-700 mb-1">
                  Phone
                </label>
                <div className="relative">
                  <Phone className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-3" />
                  <input
                    type="tel"
                    value={studentPhone}
                    onChange={e => setStudentPhone(e.target.value)}
                    placeholder="+91 ..."
                    className="w-full pl-8 pr-3 py-2.5 rounded-xl border border-neutral-200 focus:outline-none focus:border-[#3A4482]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-neutral-700 mb-1">
                    Department
                  </label>
                  <select
                    value={studentDept}
                    onChange={e => setStudentDept(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-neutral-200 bg-white focus:outline-none focus:border-[#3A4482]"
                  >
                    {departments.length === 0 ? (
                      <option value="ALLIED">ALLIED — Department of Allied Sciences</option>
                    ) : (
                      departments.map(d => (
                        <option key={d.code} value={d.code}>
                          {d.code} — {d.name}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-neutral-700 mb-1">
                    Assign Mentor
                  </label>
                  <select
                    value={assignedMentorId}
                    onChange={e => setAssignedMentorId(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-neutral-200 bg-white focus:outline-none focus:border-[#3A4482]"
                  >
                    <option value="">-- Unassigned --</option>
                    {departmentMentors.map(m => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({m.id})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-neutral-700 mb-1">
                  Internship Location *
                </label>
                <div className="relative">
                  <MapPin className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-3 pointer-events-none" />
                  <select
                    value={studentLocationId}
                    onChange={e => {
                      const nextId = e.target.value;
                      setStudentLocationId(nextId);
                      const picked = availableLocations.find(l => l.id === nextId);
                      if (picked) {
                        setStudentCompany(
                          picked.isPermanentInstitutional || picked.id === SMVMCH_PERMANENT_GEOFENCE_ID
                            ? 'SMVMCH'
                            : picked.companyName || picked.locationName
                        );
                      }
                    }}
                    className="w-full pl-8 pr-3 py-2.5 rounded-xl border border-neutral-200 bg-white focus:outline-none focus:border-[#3A4482]"
                    required
                  >
                    {availableLocations.map(loc => (
                      <option key={loc.id} value={loc.id}>
                        {loc.isPermanentInstitutional || loc.id === SMVMCH_PERMANENT_GEOFENCE_ID
                          ? `${loc.locationName} (Permanent)`
                          : `${loc.locationName}${loc.companyName && loc.companyName !== loc.locationName ? ` — ${loc.companyName}` : ''}`}
                      </option>
                    ))}
                  </select>
                </div>
                <p className="text-[11px] text-neutral-500 mt-1">
                  SMVMCH Hospital is the permanent default. You can assign or update this student to any added location.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-neutral-700 mb-1">
                    Host Organization
                  </label>
                  <div className="relative">
                    <Building2 className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-3" />
                    <input
                      type="text"
                      value={studentCompany}
                      onChange={e => setStudentCompany(e.target.value)}
                      placeholder="SMVMCH"
                      className="w-full pl-8 pr-3 py-2.5 rounded-xl border border-neutral-200 focus:outline-none focus:border-[#3A4482]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-neutral-700 mb-1">
                    Internship Role
                  </label>
                  <div className="relative">
                    <Briefcase className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-3" />
                    <input
                      type="text"
                      value={studentRole}
                      onChange={e => setStudentRole(e.target.value)}
                      placeholder="Intern"
                      className="w-full pl-8 pr-3 py-2.5 rounded-xl border border-neutral-200 focus:outline-none focus:border-[#3A4482]"
                    />
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={isSaving}
                className="w-full py-2.5 px-4 bg-[#3A4482] hover:bg-[#2D3566] text-white font-semibold rounded-xl transition-all flex items-center justify-center space-x-2 disabled:opacity-60"
              >
                <GraduationCap className="w-4 h-4" />
                <span>{isSaving ? 'Saving...' : editingStudentId ? 'Update Student' : 'Add Student'}</span>
              </button>
            </form>
          )}
        </div>

        {/* Right: Current Teachers / Students List with Edit & Delete */}
        <div className="lg:col-span-6 bg-white rounded-xl border border-neutral-200 p-4 sm:p-6">
          {activeSubTab === 'mentor' ? (
            <div>
              <h3 className="text-sm font-bold text-neutral-900 border-b border-neutral-100 pb-3 mb-4">
                Department Teachers / Mentors ({departmentMentors.length})
              </h3>
              {departmentMentors.length === 0 ? (
                <div className="text-center py-12 text-xs text-neutral-400">
                  <Users className="w-8 h-8 mx-auto mb-2 text-neutral-300" />
                  No teachers added yet. Use the form on the left to add your first teacher.
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-1">
                  {departmentMentors.map(m => (
                    <div
                      key={m.id}
                      className={`p-3 rounded-xl border flex items-center justify-between gap-2 text-xs ${
                        editingMentorId === m.id
                          ? 'border-[#3A4482] bg-[#EEF0F8]/50'
                          : 'border-neutral-200 bg-neutral-50/50'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-neutral-900 truncate">{m.name}</div>
                        <div className="text-neutral-500 truncate">
                          {m.email} • <span className="font-mono text-[11px]">{m.id}</span>
                        </div>
                        <div className="text-[11px] text-neutral-500 mt-0.5">
                          {m.designation || 'Faculty Mentor'} • {m.assignedStudentsCount}/{m.capacity} students
                        </div>
                      </div>

                      <div className="flex items-center space-x-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleEditMentorClick(m)}
                          title="Edit teacher"
                          className="px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-100 text-[#3A4482] font-medium inline-flex items-center space-x-1"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteMentorClick(m)}
                          title="Delete teacher"
                          className="p-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-100 text-neutral-700"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div>
              <h3 className="text-sm font-bold text-neutral-900 border-b border-neutral-100 pb-3 mb-4">
                Department Students ({departmentStudents.length})
              </h3>
              {departmentStudents.length === 0 ? (
                <div className="text-center py-12 text-xs text-neutral-400">
                  <GraduationCap className="w-8 h-8 mx-auto mb-2 text-neutral-300" />
                  No students added yet. Use the form on the left to add your first student.
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-1">
                  {departmentStudents.map(s => (
                    <div
                      key={s.studentId}
                      className={`p-3 rounded-xl border flex items-center justify-between gap-2 text-xs ${
                        editingStudentId === s.studentId
                          ? 'border-[#3A4482] bg-[#EEF0F8]/50'
                          : 'border-neutral-200 bg-neutral-50/50'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-neutral-900 truncate">
                          {s.studentName}{' '}
                          <span className="font-mono text-[11px] text-neutral-500">({s.studentId})</span>
                        </div>
                        <div className="text-neutral-500 truncate">
                          {s.year || s.academicYear}{s.batchName ? ` • Batch: ${s.batchName}` : ''} • {s.company || 'SMVMCH'} • Mentor: {s.mentor || 'Unassigned'}
                        </div>
                      </div>

                      <div className="flex items-center space-x-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleEditStudentClick(s)}
                          title="Edit student"
                          className="px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-100 text-[#3A4482] font-medium inline-flex items-center space-x-1"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteStudentClick(s)}
                          title="Delete student"
                          className="p-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-100 text-neutral-700"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
