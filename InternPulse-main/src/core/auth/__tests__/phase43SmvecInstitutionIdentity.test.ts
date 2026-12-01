import { describe, it, expect, beforeEach } from 'vitest';
import { canonicalizeInstitutionId, DEFAULT_DEPARTMENTS } from '../../../data/initialData';
import { AuthorizationPolicy, ForbiddenException } from '../rbac/authorizationPolicy';
import { internshipRepository } from '../../repository/internshipRepository';
import { fiveCheckAttendanceEngine, CANONICAL_SMVMCH_LAT, CANONICAL_SMVMCH_LNG } from '../../attendance/fiveCheckAttendanceEngine';
import { locationRepository, SMVMCH_PERMANENT_GEOFENCE_ID } from '../../repository/locationRepository';
import { AuthUser } from '../authUser';

const CANONICAL_SMVEC_ID = 'a0000000-0000-0000-0000-000000000001';
const LEGACY_SMVEC_ID = 'a0000000-0000-0000-0000-000000000002';
const UNRELATED_PEC_ID = 'a0000000-0000-0000-0000-000000000003';

const smvecHod: AuthUser = {
  id: 'hod-csebs-1',
  name: 'Dr. HOD CSEBS',
  email: 'hod.csebs@smvec.ac.in',
  role: 'hod',
  departmentCode: 'CSEBS',
  dept: 'CSEBS',
  institutionId: CANONICAL_SMVEC_ID,
  institutionCode: 'SMVEC',
  college: 'Sri Manakula Vinayagar Engineering College',
  isActive: true,
};

const smvecAdmin: AuthUser = {
  id: 'admin-smvec-1',
  name: 'SMVEC Dean',
  email: 'dean@smvec.ac.in',
  role: 'admin',
  departmentCode: 'ALL',
  institutionId: CANONICAL_SMVEC_ID,
  institutionCode: 'SMVEC',
  isActive: true,
};

const mentorDeptA: AuthUser = {
  id: 'mentor-a-1',
  mentorId: 'MENTOR_CSEBS_1',
  name: 'Prof. Mentor A',
  email: 'mentora@smvec.ac.in',
  role: 'mentor',
  departmentCode: 'CSEBS',
  dept: 'CSEBS',
  institutionId: CANONICAL_SMVEC_ID,
  institutionCode: 'SMVEC',
  isActive: true,
};

const studentWithCollegeName: AuthUser = {
  id: 'stu-dept-a-uuid',
  studentId: '25UCB019',
  name: 'Student Dept A',
  email: '25ucb019@smvec.ac.in',
  role: 'student',
  departmentCode: 'CSEBS',
  dept: 'CSEBS',
  college: 'Sri Manakula Vinayagar Engineering College',
  isActive: true,
};

const pecUser: AuthUser = {
  id: 'pec-hod-1',
  name: 'PEC HOD',
  email: 'hod@pec.edu',
  role: 'hod',
  departmentCode: 'CSEBS',
  dept: 'CSEBS',
  institutionId: UNRELATED_PEC_ID,
  institutionCode: 'PEC',
  isActive: true,
};

describe('Phase 43 — SMVEC Institutional Identity Unification', () => {
  beforeEach(() => {
    internshipRepository.resetToDefaults();
    fiveCheckAttendanceEngine.reset();
    locationRepository.resetToDefaults();
  });

  it('1-3. SMVEC college name and legacy UUID ...0002 both resolve to canonical SMVEC UUID ...0001', () => {
    expect(canonicalizeInstitutionId('Sri Manakula Vinayagar Engineering College')).toBe(CANONICAL_SMVEC_ID);
    expect(canonicalizeInstitutionId(LEGACY_SMVEC_ID)).toBe(CANONICAL_SMVEC_ID);
    expect(canonicalizeInstitutionId('inst-smvec-001')).toBe(CANONICAL_SMVEC_ID);
    expect(canonicalizeInstitutionId('SMVEC')).toBe(CANONICAL_SMVEC_ID);
  });

  it('4-7. Dynamic HOD-configured SMVMCH departments share the canonical institution ID and scopes work cleanly', async () => {
    expect(DEFAULT_DEPARTMENTS).toHaveLength(0);

    const deptA = await internshipRepository.saveDepartmentAsHod(
      { code: 'CSEBS', name: 'General Medicine Clinical Posting' },
      { ...smvecHod, departmentCode: 'ADMIN', dept: 'ADMIN' }
    );
    const deptB = await internshipRepository.saveDepartmentAsHod(
      { code: 'IT', name: 'Community Medicine Clinical Posting' },
      { ...smvecHod, departmentCode: 'ADMIN', dept: 'ADMIN' }
    );
    expect(deptA).toBeDefined();
    expect(deptB).toBeDefined();
    expect(canonicalizeInstitutionId(deptA.institutionId)).toBe(CANONICAL_SMVEC_ID);
    expect(canonicalizeInstitutionId(deptB.institutionId)).toBe(CANONICAL_SMVEC_ID);

    await internshipRepository.saveStudent(
      {
        id: 'stu-dept-a-uuid',
        studentId: '25UCB019',
        studentName: 'Student Dept A',
        institutionId: LEGACY_SMVEC_ID, // legacy UUID from older record
        institutionCode: 'SMVMCH',
        email: '25ucb019@smvec.ac.in',
        academicYear: '2nd Year',
        year: '2nd Year',
        departmentCode: 'CSEBS',
        dept: 'CSEBS',
        company: 'SMVMCH',
        mentorId: 'MENTOR_CSEBS_1',
        mentor: 'Prof. Mentor A',
        role: 'Intern',
        status: 'onTrack',
        accountStatus: 'active',
        progress: 0,
        hours: 0,
        work: 'Placement active',
        time: 'Just now',
      },
      smvecHod
    );

    const itHod: AuthUser = {
      ...smvecHod,
      id: 'hod-it-1',
      email: 'hod.it@smvec.ac.in',
      departmentCode: 'IT',
      dept: 'IT',
    };
    await internshipRepository.saveStudent(
      {
        id: 'stu-dept-b-uuid',
        studentId: '25UIT010',
        studentName: 'Student Dept B',
        institutionId: CANONICAL_SMVEC_ID,
        institutionCode: 'SMVEC',
        email: '25uit010@smvec.ac.in',
        academicYear: '2nd Year',
        year: '2nd Year',
        departmentCode: 'IT',
        dept: 'IT',
        company: 'SMVMCH',
        mentorId: 'MENTOR_IT_1',
        mentor: 'Prof. Mentor B',
        role: 'Intern',
        status: 'onTrack',
        accountStatus: 'active',
        progress: 0,
        hours: 0,
        work: 'Placement active',
        time: 'Just now',
      },
      itHod
    );

    // Institutional admin sees both departments
    const allSmvec = internshipRepository.getAllStudentsForAdmin(smvecAdmin);
    expect(allSmvec.some((s) => s.studentId === '25UCB019')).toBe(true);
    expect(allSmvec.some((s) => s.studentId === '25UIT010')).toBe(true);

    // Student with college name ('Sri Manakula Vinayagar Engineering College') can access own legacy ...0002 record without Cross-Tenant error
    const ownRecord = internshipRepository.getStudentById('25UCB019', studentWithCollegeName);
    expect(ownRecord).not.toBeNull();
    expect(ownRecord?.studentId).toBe('25UCB019');
  });

  it('8-10. Mentor accesses assigned students only; student accesses own records only', async () => {
    await internshipRepository.saveStudent(
      {
        id: 'stu-dept-a-uuid',
        studentId: '25UCB019',
        studentName: 'Student Dept A',
        institutionId: CANONICAL_SMVEC_ID,
        institutionCode: 'SMVEC',
        email: '25ucb019@smvec.ac.in',
        academicYear: '2nd Year',
        year: '2nd Year',
        departmentCode: 'CSEBS',
        dept: 'CSEBS',
        company: 'SMVMCH',
        mentorId: 'MENTOR_CSEBS_1',
        mentor: 'Prof. Mentor A',
        role: 'Intern',
        status: 'onTrack',
        accountStatus: 'active',
        progress: 0,
        hours: 0,
        work: 'Placement active',
        time: 'Just now',
      },
      smvecHod
    );

    await internshipRepository.saveStudent(
      {
        id: 'stu-dept-b-uuid',
        studentId: '25UIT010',
        studentName: 'Student Dept B',
        institutionId: CANONICAL_SMVEC_ID,
        institutionCode: 'SMVEC',
        email: '25uit010@smvec.ac.in',
        academicYear: '2nd Year',
        year: '2nd Year',
        departmentCode: 'IT',
        dept: 'IT',
        company: 'SMVMCH',
        mentorId: 'MENTOR_IT_1',
        mentor: 'Prof. Mentor B',
        role: 'Intern',
        status: 'onTrack',
        accountStatus: 'active',
        progress: 0,
        hours: 0,
        work: 'Placement active',
        time: 'Just now',
      },
      { ...smvecHod, departmentCode: 'IT', dept: 'IT' }
    );

    const assigned = internshipRepository.getStudentsForMentor('MENTOR_CSEBS_1', mentorDeptA);
    expect(assigned.some((s) => s.studentId === '25UCB019')).toBe(true);

    expect(() => internshipRepository.getStudentsForMentor('MENTOR_OTHER', mentorDeptA)).toThrow(ForbiddenException);
    expect(() => internshipRepository.getStudentById('25UIT010', studentWithCollegeName)).toThrow();
  });

  it('11-13. Unrelated institutions remain strictly isolated and invalid/arbitrary IDs are rejected', () => {
    expect(() => AuthorizationPolicy.validateInstitutionScope(smvecHod, UNRELATED_PEC_ID)).toThrow(ForbiddenException);
    expect(() => AuthorizationPolicy.validateInstitutionScope(pecUser, CANONICAL_SMVEC_ID)).toThrow(ForbiddenException);
    expect(() => AuthorizationPolicy.validateInstitutionScope(pecUser, LEGACY_SMVEC_ID)).toThrow(ForbiddenException);
    expect(() => AuthorizationPolicy.validateInstitutionScope(smvecHod, 'unknown-college-999')).toThrow(ForbiddenException);
  });

  it('14-17. Attendance & geofence remain associated with canonical SMVEC identity', () => {
    const geo = fiveCheckAttendanceEngine.getCanonicalGeofence();
    expect(geo.id).toBe(SMVMCH_PERMANENT_GEOFENCE_ID);
    const loc = locationRepository.getPermanentInstitutionalGeofence();
    expect(canonicalizeInstitutionId(loc.institutionId)).toBe(CANONICAL_SMVEC_ID);

    const verify = fiveCheckAttendanceEngine.verifyStudentLocation({
      latitude: CANONICAL_SMVMCH_LAT,
      longitude: CANONICAL_SMVMCH_LNG,
      timestamp: new Date(),
      gpsAvailable: true,
      permissionGranted: true,
    });
    expect(verify.resultState).toBe('WITHIN_GEOFENCE');
  });
});
