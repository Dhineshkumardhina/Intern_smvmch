import { AuthUser, UserRole } from './authUser';
import { getSupabaseClient, DbProfile } from '../../lib/supabase';
import { DEFAULT_HODS } from '../../data/initialData';

export const COLLEGE_NAME = 'Sri Manakula Vinayagar Engineering College';

/**
 * Security Guard (SEC-16): Prevents demo accounts from being loaded or exposed in production environments.
 */
export function isDemoAccountAccessPermitted(): boolean {
  if (typeof process !== 'undefined' && process.env && process.env.NODE_ENV === 'production') {
    return false;
  }
  return true;
}

export interface SampleLoginAccount {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  departmentCode: string;
  designationOrYear?: string;
  password?: string;
}

/**
 * Returns HOD accounts only for the login screen.
 * Teachers and students are managed through the application by the HOD.
 */
export function getDefaultSampleLogins(): {
  hods: SampleLoginAccount[];
  mentors: SampleLoginAccount[];
  students: SampleLoginAccount[];
  admins: SampleLoginAccount[];
} {
  return {
    hods: DEFAULT_HODS.map(h => ({
      id: h.hodId,
      name: h.name,
      email: h.email,
      role: 'hod' as UserRole,
      departmentCode: h.departmentCode,
      designationOrYear: `HOD, ${h.departmentCode}`,
    })),
    mentors: [],
    students: [],
    admins: [],
  };
}

/**
 * Fetches institutional accounts directly from Supabase database (`profiles` table).
 * Falls back to HOD-only defaults if offline.
 */
export async function fetchSupabaseLiveSampleLogins(): Promise<{
  hods: SampleLoginAccount[];
  mentors: SampleLoginAccount[];
  students: SampleLoginAccount[];
  admins: SampleLoginAccount[];
}> {
  const defaults = getDefaultSampleLogins();
  if (!isDemoAccountAccessPermitted()) {
    return { hods: [], mentors: [], students: [], admins: [] };
  }

  const client = getSupabaseClient();
  if (!client) {
    return defaults;
  }

  try {
    const fetchDb = async () => {
      const { data: profiles, error } = await client
        .from('profiles')
        .select('*')
        .eq('is_active', true)
        .limit(30);

      if (!error && profiles && profiles.length > 0) {
        const live: {
          hods: SampleLoginAccount[];
          mentors: SampleLoginAccount[];
          students: SampleLoginAccount[];
          admins: SampleLoginAccount[];
        } = { hods: [], mentors: [], students: [], admins: [] };

        profiles.forEach((p: DbProfile) => {
          const item: SampleLoginAccount = {
            id: p.student_id || p.mentor_id || p.id,
            name: p.full_name,
            email: p.email,
            role: p.role,
            departmentCode: (p.department_code || 'CSEBS').toUpperCase(),
            designationOrYear: p.role === 'hod' ? `HOD, ${(p.department_code || 'CSEBS').toUpperCase()}`
              : p.role === 'mentor' ? 'Faculty Mentor'
              : p.role === 'platform_super_admin' || p.role === 'super_admin' || p.role === 'admin' ? 'Institutional Administrator'
              : 'Student Intern',
          };

          if (p.role === 'hod') live.hods.push(item);
          else if (p.role === 'mentor') live.mentors.push(item);
          else if (p.role === 'student') live.students.push(item);
          else if (p.role === 'platform_super_admin' || p.role === 'super_admin' || p.role === 'admin') live.admins.push(item);
        });

        if (live.hods.length > 0 || live.mentors.length > 0 || live.students.length > 0) {
          return {
            hods: live.hods.length > 0 ? live.hods : defaults.hods,
            mentors: live.mentors,
            students: live.students,
            admins: live.admins,
          };
        }
      }
      return defaults;
    };

    const timeout = new Promise<{
      hods: SampleLoginAccount[];
      mentors: SampleLoginAccount[];
      students: SampleLoginAccount[];
      admins: SampleLoginAccount[];
    }>((resolve) => setTimeout(() => resolve(defaults), 1500));

    return await Promise.race([fetchDb(), timeout]);
  } catch (err) {
    console.warn('Live sample login fetch failed; using default HOD accounts:', err);
    return defaults;
  }
}

export const DEMO_ACCOUNTS: { email: string; password?: string; user: AuthUser }[] = [];
