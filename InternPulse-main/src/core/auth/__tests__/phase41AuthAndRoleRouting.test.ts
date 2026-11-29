import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { authService } from '../authService';
import { AuthUser } from '../authUser';
import { AuthorizationPolicy, ForbiddenException, UnauthorizedException } from '../rbac/authorizationPolicy';
import { setCustomSupabaseClient } from '../../../lib/supabase';
import { internshipRepository } from '../../repository/internshipRepository';
import { StudentRecord } from '../../../data/initialData';

interface SimulatedAuthRecord {
  id: string;
  email: string;
  password: string;
}

interface SimulatedProfileRow {
  id: string;
  role: string | null;
  full_name: string;
  email: string;
  department_code: string;
  student_id?: string | null;
  mentor_id?: string | null;
  institution_id?: string | null;
  is_active: boolean;
}

/**
 * Isolated in-memory Supabase Auth + PostgREST test harness that exercises
 * the real authService, AuthorizationPolicy, and internshipRepository logic
 * without hardcoded mock shortcuts.
 */
function createIsolatedSupabaseHarness() {
  const authUsers = new Map<string, SimulatedAuthRecord>();
  const profiles = new Map<string, SimulatedProfileRow>();
  let activeSession: { user: { id: string; email: string } } | null = null;
  let sessionExpired = false;

  const buildQuery = (table: string) => {
    const filters: Array<(row: any) => boolean> = [];
    return {
      select: () => queryApi,
      eq: (col: string, val: any) => {
        filters.push((row) => row[col] === val);
        return queryApi;
      },
      ilike: (col: string, val: string) => {
        const target = String(val).toLowerCase();
        filters.push((row) => String(row[col] || '').toLowerCase() === target);
        return queryApi;
      },
      or: (expr: string) => {
        const clauses = expr.split(',').map((c) => c.trim());
        filters.push((row) =>
          clauses.some((clause) => {
            if (clause.includes('.eq.')) {
              const [col, val] = clause.split('.eq.');
              return String(row[col] ?? '') === val;
            }
            if (clause.includes('.ilike.')) {
              const [col, val] = clause.split('.ilike.');
              return String(row[col] ?? '').toLowerCase() === val.toLowerCase();
            }
            return false;
          })
        );
        return queryApi;
      },
      limit: () => queryApi,
      then: (resolve: (val: any) => void) => {
        if (table === 'profiles') {
          const rows = Array.from(profiles.values()).filter((r) => filters.every((f) => f(r)));
          resolve({ data: rows, error: null });
          return;
        }
        resolve({ data: [], error: null });
      },
      upsert: async (payload: any) => {
        if (table === 'profiles') {
          profiles.set(payload.id, payload as SimulatedProfileRow);
        }
        return { data: [payload], error: null };
      },
    };
  };

  let queryApi: any;

  const client: any = {
    auth: {
      signInWithPassword: async ({ email, password }: { email: string; password: string }) => {
        const rec = authUsers.get(email.trim().toLowerCase());
        if (!rec || rec.password !== password) {
          return { data: { session: null, user: null }, error: { message: 'Invalid login credentials' } };
        }
        sessionExpired = false;
        activeSession = { user: { id: rec.id, email: rec.email } };
        return { data: { session: activeSession, user: activeSession.user }, error: null };
      },
      signUp: async ({ email, password }: { email: string; password: string }) => {
        const clean = email.trim().toLowerCase();
        const id = `uid-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        authUsers.set(clean, { id, email: clean, password });
        return { data: { user: { id, email: clean }, session: null }, error: null };
      },
      getSession: async () => {
        if (sessionExpired || !activeSession) {
          return { data: { session: null }, error: null };
        }
        return { data: { session: activeSession }, error: null };
      },
      signOut: async () => {
        activeSession = null;
        return { error: null };
      },
      onAuthStateChange: () => ({
        data: { subscription: { unsubscribe: () => {} } },
      }),
    },
    from: (table: string) => {
      queryApi = buildQuery(table);
      return queryApi;
    },
  };

  return {
    client,
    seedUser: (auth: SimulatedAuthRecord, profile: SimulatedProfileRow | null) => {
      authUsers.set(auth.email.toLowerCase(), { ...auth, email: auth.email.toLowerCase() });
      if (profile) {
        profiles.set(profile.id, profile);
      }
    },
    expireSession: () => {
      sessionExpired = true;
      activeSession = null;
    },
  };
}

describe('Phase 41: Student & Mentor Login, Provisioning & Role-Based Dashboard Access', () => {
  let harness: ReturnType<typeof createIsolatedSupabaseHarness>;

  const hodUser: AuthUser = {
    id: 'uid-hod-1',
    name: 'Test HOD',
    email: 'hod.test@smvec.ac.in',
    role: 'hod',
    departmentCode: 'CSEBS',
    institutionId: 'a0000000-0000-0000-0000-000000000002',
    isActive: true,
  };

  beforeEach(async () => {
    harness = createIsolatedSupabaseHarness();
    setCustomSupabaseClient(harness.client);
    await authService.logout();

    harness.seedUser(
      { id: 'uid-hod-1', email: 'hod.test@smvec.ac.in', password: 'HodPassword1!' },
      {
        id: 'uid-hod-1',
        role: 'hod',
        full_name: 'Test HOD',
        email: 'hod.test@smvec.ac.in',
        department_code: 'CSEBS',
        institution_id: 'a0000000-0000-0000-0000-000000000002',
        is_active: true,
      }
    );

    harness.seedUser(
      { id: 'uid-mentor-1', email: 'mentor.test@smvec.ac.in', password: 'MentorPassword1!' },
      {
        id: 'uid-mentor-1',
        role: 'mentor',
        full_name: 'Test Mentor',
        email: 'mentor.test@smvec.ac.in',
        department_code: 'CSEBS',
        mentor_id: 'MENTOR_TEST_01',
        institution_id: 'a0000000-0000-0000-0000-000000000002',
        is_active: true,
      }
    );

    harness.seedUser(
      { id: 'uid-student-1', email: 'student.test@smvec.ac.in', password: 'StudentPassword1!' },
      {
        id: 'uid-student-1',
        role: 'student',
        full_name: 'Test Student',
        email: 'student.test@smvec.ac.in',
        department_code: 'CSEBS',
        student_id: '23TEST001',
        mentor_id: 'MENTOR_TEST_01',
        institution_id: 'a0000000-0000-0000-0000-000000000002',
        is_active: true,
      }
    );
  });

  afterEach(async () => {
    await authService.logout();
    setCustomSupabaseClient(null);
  });

  it('1. HOD login succeeds and resolves authoritative HOD role', async () => {
    const res = await authService.login('hod.test@smvec.ac.in', 'HodPassword1!');
    expect(res.success).toBe(true);
    expect(res.user?.role).toBe('hod');
    expect(AuthorizationPolicy.canAccessRoute(res.user!, '/hod/dashboard').allowed).toBe(true);
  });

  it('2. Mentor login succeeds and resolves authoritative mentor role and mentorId', async () => {
    const res = await authService.login('mentor.test@smvec.ac.in', 'MentorPassword1!');
    expect(res.success).toBe(true);
    expect(res.user?.role).toBe('mentor');
    expect(res.user?.mentorId).toBe('MENTOR_TEST_01');
    expect(AuthorizationPolicy.canAccessRoute(res.user!, '/mentor/dashboard').allowed).toBe(true);
  });

  it('3. Student login succeeds and resolves authoritative student role and studentId', async () => {
    const res = await authService.login('student.test@smvec.ac.in', 'StudentPassword1!');
    expect(res.success).toBe(true);
    expect(res.user?.role).toBe('student');
    expect(res.user?.studentId).toBe('23TEST001');
    expect(AuthorizationPolicy.canAccessRoute(res.user!, '/student/dashboard').allowed).toBe(true);
  });

  it('4. Rejects invalid password', async () => {
    const res = await authService.login('student.test@smvec.ac.in', 'WrongPass999');
    expect(res.success).toBe(false);
    expect(authService.getCurrentUser()).toBeNull();
  });

  it('5. Rejects unknown account', async () => {
    const res = await authService.login('unknown.user@smvec.ac.in', 'SomePassword1!');
    expect(res.success).toBe(false);
    expect(authService.getCurrentUser()).toBeNull();
  });

  it('6. Rejects authenticated user with missing profile row', async () => {
    harness.seedUser(
      { id: 'uid-noprofile', email: 'noprofile@smvec.ac.in', password: 'Password1!' },
      null
    );
    const res = await authService.login('noprofile@smvec.ac.in', 'Password1!');
    expect(res.success).toBe(false);
    expect(res.message).toContain('No institutional profile found');
    expect(authService.getCurrentUser()).toBeNull();
  });

  it('7. Rejects profile with missing role', async () => {
    harness.seedUser(
      { id: 'uid-norole', email: 'norole@smvec.ac.in', password: 'Password1!' },
      {
        id: 'uid-norole',
        role: null,
        full_name: 'No Role User',
        email: 'norole@smvec.ac.in',
        department_code: 'CSEBS',
        is_active: true,
      }
    );
    const res = await authService.login('norole@smvec.ac.in', 'Password1!');
    expect(res.success).toBe(false);
    expect(authService.getCurrentUser()).toBeNull();
  });

  it('8. Rejects inactive account', async () => {
    harness.seedUser(
      { id: 'uid-inactive', email: 'inactive@smvec.ac.in', password: 'Password1!' },
      {
        id: 'uid-inactive',
        role: 'student',
        full_name: 'Inactive Student',
        email: 'inactive@smvec.ac.in',
        department_code: 'CSEBS',
        student_id: '23INACT01',
        is_active: false,
      }
    );
    const res = await authService.login('inactive@smvec.ac.in', 'Password1!');
    expect(res.success).toBe(false);
    expect(res.message).toContain('deactivated');
    expect(authService.getCurrentUser()).toBeNull();
  });

  it('9. Expired session clears authentication on restoreSession', async () => {
    const loginRes = await authService.login('student.test@smvec.ac.in', 'StudentPassword1!');
    expect(loginRes.success).toBe(true);

    harness.expireSession();
    const restored = await authService.restoreSession();
    expect(restored).toBeNull();
    expect(authService.getCurrentUser()).toBeNull();
  });

  it('10 & 11. Browser refresh preserves authenticated session and allows direct dashboard navigation', async () => {
    await authService.login('mentor.test@smvec.ac.in', 'MentorPassword1!');
    const restored = await authService.restoreSession();
    expect(restored).not.toBeNull();
    expect(restored?.role).toBe('mentor');
    expect(AuthorizationPolicy.canAccessRoute(restored!, '/mentor/dashboard').allowed).toBe(true);
  });

  it('12. Mentor attempting to access student dashboard is denied', async () => {
    const res = await authService.login('mentor.test@smvec.ac.in', 'MentorPassword1!');
    const check = AuthorizationPolicy.canAccessRoute(res.user!, '/student/dashboard');
    expect(check.allowed).toBe(false);
  });

  it('13. Student attempting to access mentor dashboard is denied', async () => {
    const res = await authService.login('student.test@smvec.ac.in', 'StudentPassword1!');
    const check = AuthorizationPolicy.canAccessRoute(res.user!, '/mentor/dashboard');
    expect(check.allowed).toBe(false);
  });

  it('14. Unauthenticated dashboard access is denied', () => {
    expect(AuthorizationPolicy.canAccessRoute(null, '/student/dashboard').allowed).toBe(false);
    expect(AuthorizationPolicy.canAccessRoute(null, '/mentor/dashboard').allowed).toBe(false);
    expect(AuthorizationPolicy.canAccessRoute(null, '/hod/dashboard').allowed).toBe(false);
    expect(() => AuthorizationPolicy.validateIdentity(null)).toThrow(UnauthorizedException);
  });

  it('15. Mentor accessing unauthorized student records is blocked', async () => {
    const res = await authService.login('mentor.test@smvec.ac.in', 'MentorPassword1!');
    const otherStudent: StudentRecord = {
      id: 'st-other',
      studentId: '23OTHER01',
      studentName: 'Other Student',
      departmentCode: 'IT',
      dept: 'IT',
      mentorId: 'MENTOR_OTHER_99',
      mentor: 'Other Mentor',
      company: 'SMVMCH',
      status: 'onTrack',
      progress: 0,
      hours: 0,
    };
    expect(() =>
      AuthorizationPolicy.validateStudentResourceAccess(res.user!, otherStudent.studentId, otherStudent)
    ).toThrow(ForbiddenException);
  });

  it('16. Student accessing another student records is blocked', async () => {
    const res = await authService.login('student.test@smvec.ac.in', 'StudentPassword1!');
    const otherStudent: StudentRecord = {
      id: 'st-23other02',
      studentId: '23OTHER02',
      studentName: 'Another Student',
      departmentCode: 'CSEBS',
      dept: 'CSEBS',
      company: 'SMVMCH',
      status: 'onTrack',
      progress: 0,
      hours: 0,
    };
    expect(() =>
      AuthorizationPolicy.validateStudentResourceAccess(res.user!, otherStudent.studentId, otherStudent)
    ).toThrow(ForbiddenException);
  });

  it('17. HOD creates student account followed by successful student login and dashboard access', async () => {
    await authService.login('hod.test@smvec.ac.in', 'HodPassword1!');
    const prov = await authService.provisionSupabaseAccount('new.student@smvec.ac.in', 'NewStud123!', 'student', {
      id: '23NEW001',
      studentId: '23NEW001',
      name: 'New Student',
      departmentCode: 'CSEBS',
      institutionId: hodUser.institutionId,
    });
    expect(prov.success).toBe(true);

    // HOD session must NOT be hijacked during provisioning
    expect(authService.getCurrentUser()?.role).toBe('hod');

    await authService.logout();
    const loginRes = await authService.login('new.student@smvec.ac.in', 'NewStud123!');
    expect(loginRes.success).toBe(true);
    expect(loginRes.user?.role).toBe('student');
    expect(loginRes.user?.studentId).toBe('23NEW001');
    expect(AuthorizationPolicy.canAccessRoute(loginRes.user!, '/student/dashboard').allowed).toBe(true);
  });

  it('18. HOD creates mentor account followed by successful mentor login and assigned students access', async () => {
    await authService.login('hod.test@smvec.ac.in', 'HodPassword1!');
    const prov = await authService.provisionSupabaseAccount('new.mentor@smvec.ac.in', 'NewMent123!', 'mentor', {
      id: 'MENTOR_NEW_01',
      mentorId: 'MENTOR_NEW_01',
      name: 'New Mentor',
      departmentCode: 'CSEBS',
      institutionId: hodUser.institutionId,
    });
    expect(prov.success).toBe(true);

    // HOD session must NOT be hijacked during provisioning
    expect(authService.getCurrentUser()?.role).toBe('hod');

    await internshipRepository.saveStudent(
      {
        id: 'st-23new002',
        studentId: '23NEW002',
        studentName: 'Assigned Student',
        departmentCode: 'CSEBS',
        dept: 'CSEBS',
        mentorId: 'MENTOR_NEW_01',
        mentor: 'New Mentor',
        company: 'SMVMCH',
        status: 'onTrack',
        progress: 0,
        hours: 0,
      },
      authService.getCurrentUser()!
    );

    await authService.logout();
    const loginRes = await authService.login('new.mentor@smvec.ac.in', 'NewMent123!');
    expect(loginRes.success).toBe(true);
    expect(loginRes.user?.role).toBe('mentor');
    expect(loginRes.user?.mentorId).toBe('MENTOR_NEW_01');
    expect(AuthorizationPolicy.canAccessRoute(loginRes.user!, '/mentor/dashboard').allowed).toBe(true);

    const assigned = internshipRepository.getStudentsForMentor(
      loginRes.user!.mentorId || loginRes.user!.id,
      loginRes.user!
    );
    expect(assigned.some((s) => s.studentId === '23NEW002')).toBe(true);
  });
});
