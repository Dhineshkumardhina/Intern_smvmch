import React, { useState } from 'react';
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
} from 'lucide-react';
import { AuthUser } from '../../core/auth/authUser';
import { authService } from '../../core/auth/authService';
import { MentorRecord, StudentRecord, DEFAULT_DEPARTMENTS } from '../../data/initialData';
import { internshipRepository } from '../../core/repository/internshipRepository';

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
  const defaultDept = (currentUser.departmentCode || currentUser.dept?.split(' ')[0] || 'CSEBS').toUpperCase();
  const [activeSubTab, setActiveSubTab] = useState<'mentor' | 'student'>('mentor');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Mentor Form State
  const [mentorName, setMentorName] = useState('');
  const [mentorEmail, setMentorEmail] = useState('');
  const [mentorPassword, setMentorPassword] = useState('');
  const [showMentorPassword, setShowMentorPassword] = useState(false);
  const [mentorId, setMentorId] = useState('');
  const [mentorDept, setMentorDept] = useState(defaultDept);
  const [mentorDesignation, setMentorDesignation] = useState('Assistant Professor');
  const [mentorCapacity, setMentorCapacity] = useState('15');

  // Student Form State
  const [studentRegNo, setStudentRegNo] = useState('');
  const [studentName, setStudentName] = useState('');
  const [studentEmail, setStudentEmail] = useState('');
  const [studentPassword, setStudentPassword] = useState('');
  const [showStudentPassword, setShowStudentPassword] = useState(false);
  const [studentPhone, setStudentPhone] = useState('');
  const [studentYear, setStudentYear] = useState('3rd Year');
  const [studentDept, setStudentDept] = useState(defaultDept);
  const [assignedMentorId, setAssignedMentorId] = useState('');
  const [studentCompany, setStudentCompany] = useState('SMVMCH');
  const [studentRole, setStudentRole] = useState('Intern');

  const handleAddMentor = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const cleanName = mentorName.trim();
    const cleanEmail = mentorEmail.trim().toLowerCase();
    const cleanId = (mentorId.trim() || `MENTOR_${mentorDept}_${Date.now().toString().slice(-4)}`).toUpperCase();

    if (!cleanName || !cleanEmail) {
      setFeedback({ type: 'error', text: 'Please enter the mentor full name and email address.' });
      return;
    }

    if (mentorPassword.length < 6) {
      setFeedback({ type: 'error', text: 'Please set a login password of at least 6 characters for the mentor.' });
      return;
    }

    setIsSaving(true);
    try {
      const newMentor: MentorRecord = {
        id: cleanId,
        name: cleanName,
        email: cleanEmail,
        institutionId: currentUser.institutionId,
        institutionCode: currentUser.institutionCode || 'SMVEC',
        departmentCode: mentorDept,
        departmentCodes: [mentorDept],
        assignedStudentsCount: 0,
        capacity: Math.max(1, parseInt(mentorCapacity, 10) || 15),
        studentIds: [],
        averageProgress: 0,
        atRiskCount: 0,
        designation: mentorDesignation.trim() || 'Faculty Mentor',
      };

      await internshipRepository.saveMentor(newMentor, currentUser);
      const authRes = await authService.provisionSupabaseAccount(cleanEmail, mentorPassword, 'mentor', {
        id: cleanId,
        mentorId: cleanId,
        name: cleanName,
        departmentCode: mentorDept,
      });

      if (!authRes.success) {
        setFeedback({ type: 'error', text: authRes.message || 'Mentor saved, but login credential creation failed.' });
      } else {
        setFeedback({
          type: 'success',
          text: `Mentor "${cleanName}" (${cleanId}) added with login credentials (${cleanEmail}).`,
        });
      }
      setMentorName('');
      setMentorEmail('');
      setMentorPassword('');
      setMentorId('');
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Failed to add mentor.' });
    } finally {
      setIsSaving(false);
    }
  };

  const handleAddStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const cleanReg = studentRegNo.trim().toUpperCase();
    const cleanName = studentName.trim();
    const cleanEmail = (studentEmail.trim() || `${cleanReg.toLowerCase()}@smvec.ac.in`).toLowerCase();

    if (!cleanReg || !cleanName) {
      setFeedback({ type: 'error', text: 'Please enter the student register number and full name.' });
      return;
    }

    if (studentPassword.length < 6) {
      setFeedback({ type: 'error', text: 'Please set a login password of at least 6 characters for the student.' });
      return;
    }

    const selectedMentor = departmentMentors.find(m => m.id === assignedMentorId);

    setIsSaving(true);
    try {
      const newStudent: StudentRecord = {
        id: `st-${cleanReg.toLowerCase()}`,
        studentId: cleanReg,
        studentName: cleanName,
        institutionId: currentUser.institutionId,
        institutionCode: currentUser.institutionCode || 'SMVEC',
        email: cleanEmail,
        phone: studentPhone.trim() || undefined,
        academicYear: studentYear,
        year: studentYear,
        departmentCode: studentDept,
        dept: studentDept,
        company: studentCompany.trim() || 'SMVMCH',
        mentorId: selectedMentor?.id || '',
        mentor: selectedMentor?.name || 'Unassigned',
        mentorEmail: selectedMentor?.email || '',
        role: studentRole.trim() || 'Intern',
        status: 'onTrack',
        accountStatus: 'active',
        progress: 0,
        hours: 0,
        work: 'Added by HOD. Ready for internship attendance.',
        time: 'Just now',
      };

      await internshipRepository.saveStudent(newStudent, currentUser);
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
      });

      if (!authRes.success) {
        setFeedback({ type: 'error', text: authRes.message || 'Student saved, but login credential creation failed.' });
      } else {
        setFeedback({
          type: 'success',
          text: `Student "${cleanName}" (${cleanReg}) added with login credentials (${cleanEmail})${selectedMentor ? ` and assigned to ${selectedMentor.name}` : ''}.`,
        });
      }
      setStudentRegNo('');
      setStudentName('');
      setStudentEmail('');
      setStudentPassword('');
      setStudentPhone('');
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Failed to add student.' });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Sub-tab Switcher */}
      <div className="bg-white rounded-2xl border border-neutral-200/80 p-5 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-neutral-900 flex items-center space-x-2">
            <UserPlus className="w-4 h-4 text-neutral-900" />
            <span>Add Mentors &amp; Students ({defaultDept})</span>
          </h2>
          <p className="text-xs text-neutral-500 mt-0.5">
            Onboard faculty mentors and student interns directly into your department.
          </p>
        </div>

        <div className="flex bg-neutral-100 p-1 rounded-xl text-xs font-semibold self-start sm:self-auto">
          <button
            type="button"
            onClick={() => {
              setActiveSubTab('mentor');
              setFeedback(null);
            }}
            className={`px-4 py-2 rounded-lg flex items-center space-x-1.5 transition-all ${
              activeSubTab === 'mentor'
                ? 'bg-white text-neutral-800 shadow-2xs'
                : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Add Mentor ({departmentMentors.length})</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveSubTab('student');
              setFeedback(null);
            }}
            className={`px-4 py-2 rounded-lg flex items-center space-x-1.5 transition-all ${
              activeSubTab === 'student'
                ? 'bg-white text-neutral-800 shadow-2xs'
                : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            <GraduationCap className="w-3.5 h-3.5" />
            <span>Add Student ({departmentStudents.length})</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center space-x-2.5 ${
            feedback.type === 'success'
              ? 'bg-neutral-50 border-neutral-200 text-neutral-800'
              : 'bg-neutral-50 border-neutral-200 text-neutral-800'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-neutral-900 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-neutral-900 shrink-0" />
          )}
          <span className="font-medium">{feedback.text}</span>
        </div>
      )}

      {/* Main Content: Form + Live List */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Form */}
        <div className="lg:col-span-6 bg-white rounded-2xl border border-neutral-200/80 p-6 shadow-xs">
          {activeSubTab === 'mentor' ? (
            <form onSubmit={handleAddMentor} className="space-y-4 text-xs">
              <h3 className="text-sm font-bold text-neutral-900 border-b border-neutral-100 pb-3">
                New Faculty Mentor Details
              </h3>

              <div>
                <label className="block font-semibold text-neutral-700 mb-1">
                  Full Name <span className="text-neutral-700">*</span>
                </label>
                <input
                  type="text"
                  value={mentorName}
                  onChange={e => setMentorName(e.target.value)}
                  placeholder="e.g. Prof. Anitha Kumar"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 focus:outline-none focus:border-neutral-900"
                  required
                />
              </div>

              <div>
                <label className="block font-semibold text-neutral-700 mb-1">
                  Institutional Email <span className="text-neutral-700">*</span>
                </label>
                <div className="relative">
                  <Mail className="w-3.5 h-3.5 text-neutral-400 absolute left-3.5 top-3" />
                  <input
                    type="email"
                    value={mentorEmail}
                    onChange={e => setMentorEmail(e.target.value)}
                    placeholder="e.g. anitha.mentor@smvec.ac.in"
                    className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-neutral-200 focus:outline-none focus:border-neutral-900"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-neutral-700 mb-1">
                  Login Password <span className="text-neutral-700">*</span>
                </label>
                <div className="relative">
                  <Lock className="w-3.5 h-3.5 text-neutral-400 absolute left-3.5 top-3" />
                  <input
                    type={showMentorPassword ? 'text' : 'password'}
                    value={mentorPassword}
                    onChange={e => setMentorPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    minLength={6}
                    className="w-full pl-9 pr-9 py-2.5 rounded-xl border border-neutral-200 focus:outline-none focus:border-neutral-900"
                    required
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

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-neutral-700 mb-1">
                    Mentor ID (optional)
                  </label>
                  <div className="relative">
                    <Hash className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-3" />
                    <input
                      type="text"
                      value={mentorId}
                      onChange={e => setMentorId(e.target.value)}
                      placeholder={`MENTOR_${mentorDept}_01`}
                      className="w-full pl-8 pr-3 py-2.5 rounded-xl border border-neutral-200 focus:outline-none focus:border-neutral-900"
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
                    className="w-full px-3 py-2.5 rounded-xl border border-neutral-200 bg-white focus:outline-none focus:border-neutral-900"
                  >
                    {DEFAULT_DEPARTMENTS.map(d => (
                      <option key={d.code} value={d.code}>
                        {d.code}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-neutral-700 mb-1">
                    Designation
                  </label>
                  <input
                    type="text"
                    value={mentorDesignation}
                    onChange={e => setMentorDesignation(e.target.value)}
                    placeholder="Assistant Professor"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 focus:outline-none focus:border-neutral-900"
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
                    className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 focus:outline-none focus:border-neutral-900"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isSaving}
                className="w-full py-2.5 px-4 bg-neutral-900 hover:bg-neutral-800 text-white font-semibold rounded-xl transition-all flex items-center justify-center space-x-2 disabled:opacity-60"
              >
                <UserPlus className="w-4 h-4" />
                <span>{isSaving ? 'Saving Mentor...' : 'Add Mentor'}</span>
              </button>
            </form>
          ) : (
            <form onSubmit={handleAddStudent} className="space-y-4 text-xs">
              <h3 className="text-sm font-bold text-neutral-900 border-b border-neutral-100 pb-3">
                New Student Intern Details
              </h3>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-neutral-700 mb-1">
                    Register Number <span className="text-neutral-700">*</span>
                  </label>
                  <input
                    type="text"
                    value={studentRegNo}
                    onChange={e => setStudentRegNo(e.target.value)}
                    placeholder="e.g. 23CSEBS001"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 focus:outline-none focus:border-neutral-900 uppercase"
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
                    className="w-full px-3 py-2.5 rounded-xl border border-neutral-200 bg-white focus:outline-none focus:border-neutral-900"
                  >
                    <option value="1st Year">1st Year</option>
                    <option value="2nd Year">2nd Year</option>
                    <option value="3rd Year">3rd Year</option>
                    <option value="4th Year">4th Year</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-neutral-700 mb-1">
                  Student Full Name <span className="text-neutral-700">*</span>
                </label>
                <input
                  type="text"
                  value={studentName}
                  onChange={e => setStudentName(e.target.value)}
                  placeholder="e.g. Dhinesh Kumar R"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 focus:outline-none focus:border-neutral-900"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-neutral-700 mb-1">
                    Email <span className="text-neutral-700">*</span>
                  </label>
                  <input
                    type="email"
                    value={studentEmail}
                    onChange={e => setStudentEmail(e.target.value)}
                    placeholder="student@smvec.ac.in"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 focus:outline-none focus:border-neutral-900"
                    required
                  />
                </div>

                <div>
                  <label className="block font-semibold text-neutral-700 mb-1">
                    Login Password <span className="text-neutral-700">*</span>
                  </label>
                  <div className="relative">
                    <Lock className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-3" />
                    <input
                      type={showStudentPassword ? 'text' : 'password'}
                      value={studentPassword}
                      onChange={e => setStudentPassword(e.target.value)}
                      placeholder="Min 6 chars"
                      minLength={6}
                      className="w-full pl-8 pr-8 py-2.5 rounded-xl border border-neutral-200 focus:outline-none focus:border-neutral-900"
                      required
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
                    placeholder="+91 98400 00000"
                    className="w-full pl-8 pr-3 py-2.5 rounded-xl border border-neutral-200 focus:outline-none focus:border-neutral-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-neutral-700 mb-1">
                    Department
                  </label>
                  <select
                    value={studentDept}
                    onChange={e => setStudentDept(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-neutral-200 bg-white focus:outline-none focus:border-neutral-900"
                  >
                    {DEFAULT_DEPARTMENTS.map(d => (
                      <option key={d.code} value={d.code}>
                        {d.code}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-neutral-700 mb-1">
                    Assign Mentor
                  </label>
                  <select
                    value={assignedMentorId}
                    onChange={e => setAssignedMentorId(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-neutral-200 bg-white focus:outline-none focus:border-neutral-900"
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

              <div className="grid grid-cols-2 gap-3">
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
                      className="w-full pl-8 pr-3 py-2.5 rounded-xl border border-neutral-200 focus:outline-none focus:border-neutral-900"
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
                      className="w-full pl-8 pr-3 py-2.5 rounded-xl border border-neutral-200 focus:outline-none focus:border-neutral-900"
                    />
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={isSaving}
                className="w-full py-2.5 px-4 bg-neutral-900 hover:bg-neutral-800 text-white font-semibold rounded-xl transition-all flex items-center justify-center space-x-2 disabled:opacity-60"
              >
                <GraduationCap className="w-4 h-4" />
                <span>{isSaving ? 'Saving Student...' : 'Add Student'}</span>
              </button>
            </form>
          )}
        </div>

        {/* Right: Current Added Mentors / Students List */}
        <div className="lg:col-span-6 bg-white rounded-2xl border border-neutral-200/80 p-6 shadow-xs">
          {activeSubTab === 'mentor' ? (
            <div>
              <h3 className="text-sm font-bold text-neutral-900 border-b border-neutral-100 pb-3 mb-4">
                Department Mentors ({departmentMentors.length})
              </h3>
              {departmentMentors.length === 0 ? (
                <div className="text-center py-12 text-xs text-neutral-400">
                  <Users className="w-8 h-8 mx-auto mb-2 text-neutral-300" />
                  No mentors added yet. Use the form on the left to add your first mentor.
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                  {departmentMentors.map(m => (
                    <div
                      key={m.id}
                      className="p-3 rounded-xl border border-neutral-200/80 bg-neutral-50/50 flex items-center justify-between text-xs"
                    >
                      <div>
                        <div className="font-semibold text-neutral-900">{m.name}</div>
                        <div className="text-neutral-500">
                          {m.email} • <span className="font-mono text-[11px]">{m.id}</span>
                        </div>
                      </div>
                      <span className="px-2.5 py-1 rounded-lg bg-neutral-50 text-neutral-800 font-semibold text-[11px]">
                        {m.assignedStudentsCount}/{m.capacity} students
                      </span>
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
                <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                  {departmentStudents.map(s => (
                    <div
                      key={s.studentId}
                      className="p-3 rounded-xl border border-neutral-200/80 bg-neutral-50/50 flex items-center justify-between text-xs"
                    >
                      <div>
                        <div className="font-semibold text-neutral-900">
                          {s.studentName}{' '}
                          <span className="font-mono text-[11px] text-neutral-500">({s.studentId})</span>
                        </div>
                        <div className="text-neutral-500">
                          {s.year || s.academicYear} • {s.company || 'SMVMCH'} • Mentor: {s.mentor || 'Unassigned'}
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-neutral-50 text-neutral-800 font-semibold text-[11px]">
                        {s.departmentCode}
                      </span>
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
