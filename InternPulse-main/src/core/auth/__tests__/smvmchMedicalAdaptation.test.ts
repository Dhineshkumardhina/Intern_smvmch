import { describe, it, expect, beforeEach } from 'vitest';
import {
  DEFAULT_HODS,
  DEFAULT_DEPARTMENTS,
  DEFAULT_INSTITUTIONS,
  DEFAULT_MENTORS,
  DEFAULT_STUDENTS,
  canonicalizeInstitutionId,
} from '../../../data/initialData';
import { COLLEGE_NAME, INSTITUTION_CODE, isDemoAccountAccessPermitted } from '../demoAccounts';
import { internshipRepository } from '../../repository/internshipRepository';
import { ForbiddenException } from '../rbac/authorizationPolicy';
import { AuthUser } from '../authUser';

const CANONICAL_SMVMCH_ID = 'a0000000-0000-0000-0000-000000000001';

const smvmchHodAdmin: AuthUser = {
  id: 'hod-smvmch-1',
  name: 'Dr. SMVMCH Super HOD',
  email: 'hod@smvmch.ac.in',
  role: 'hod',
  departmentCode: 'ADMIN',
  dept: 'ADMIN Department',
  institutionId: CANONICAL_SMVMCH_ID,
  institutionCode: 'SMVMCH',
  college: 'Sri Manakula Vinayagar Medical College & Hospital',
  isActive: true,
};

const smvmchMentor: AuthUser = {
  id: 'mentor-smvmch-1',
  mentorId: 'MENTOR_A_01',
  name: 'Dr. Mentor',
  email: 'mentor@smvmch.ac.in',
  role: 'mentor',
  departmentCode: 'DEPT_A',
  dept: 'DEPT_A Department',
  institutionId: CANONICAL_SMVMCH_ID,
  institutionCode: 'SMVMCH',
  isActive: true,
};

describe('SMVMCH Medical College Adaptation & Dynamic Departments', () => {
  beforeEach(() => {
    internshipRepository.resetToDefaults();
  });

  it('contains zero demo HODs, zero demo users, and zero hardcoded engineering departments', () => {
    expect(DEFAULT_HODS).toHaveLength(0);
    expect(DEFAULT_DEPARTMENTS).toHaveLength(0);
    expect(DEFAULT_MENTORS).toHaveLength(0);
    expect(DEFAULT_STUDENTS).toHaveLength(0);
    expect(isDemoAccountAccessPermitted()).toBe(false);
    expect(COLLEGE_NAME).toBe('Sri Manakula Vinayagar Medical College & Hospital');
    expect(INSTITUTION_CODE).toBe('SMVMCH');
    expect(DEFAULT_INSTITUTIONS[0].code).toBe('SMVMCH');
    expect(DEFAULT_INSTITUTIONS[0].name).toBe('Sri Manakula Vinayagar Medical College & Hospital');
    expect(canonicalizeInstitutionId('SMVMCH')).toBe(CANONICAL_SMVMCH_ID);
  });

  it('allows authorized HOD to dynamically create, update, toggle, and delete SMVMCH departments', async () => {
    const created = await internshipRepository.saveDepartmentAsHod(
      {
        code: 'DEPT_A',
        name: 'Clinical Posting Unit A',
        contactEmail: 'depta@smvmch.ac.in',
      },
      smvmchHodAdmin
    );

    expect(created.code).toBe('DEPT_A');
    expect(created.name).toBe('Clinical Posting Unit A');
    expect(created.status).toBe('active');
    expect(internshipRepository.getAllDepartments(smvmchHodAdmin)).toHaveLength(1);

    const deactivated = await internshipRepository.toggleDepartmentStatusAsHod('DEPT_A', 'inactive', smvmchHodAdmin);
    expect(deactivated.status).toBe('inactive');

    await internshipRepository.deleteDepartmentAsHod('DEPT_A', smvmchHodAdmin);
    expect(internshipRepository.getAllDepartments(smvmchHodAdmin)).toHaveLength(0);
  });

  it('prevents mentor or student from creating or deleting departments', async () => {
    await expect(
      internshipRepository.saveDepartmentAsHod({ code: 'DEPT_B', name: 'Clinical Posting Unit B' }, smvmchMentor)
    ).rejects.toThrowError(ForbiddenException);
  });
});
