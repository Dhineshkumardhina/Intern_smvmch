import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  profileManagementService,
  MAX_AVATAR_BYTES,
} from '../../profile/profileManagementService';
import { authService } from '../authService';
import { fiveCheckAttendanceEngine } from '../../attendance/fiveCheckAttendanceEngine';
import { setCustomSupabaseClient } from '../../../lib/supabase';
import { AuthUser } from '../authUser';

const studentUser: AuthUser = {
  id: 'stu-profile-1',
  studentId: '25UCB019',
  name: 'Dhineshkumar',
  email: '25ucb019@smvec.ac.in',
  role: 'student',
  departmentCode: 'CSEBS',
  dept: 'CSEBS',
  institutionId: 'a0000000-0000-0000-0000-000000000001',
  institutionCode: 'SMVEC',
  isActive: true,
};

const mentorUser: AuthUser = {
  id: 'mentor-profile-1',
  mentorId: 'MENTOR_01',
  name: 'Prof. Sudharsan',
  email: 'sudharsan@smvec.ac.in',
  role: 'mentor',
  departmentCode: 'CSEBS',
  dept: 'CSEBS',
  institutionId: 'a0000000-0000-0000-0000-000000000001',
  institutionCode: 'SMVEC',
  isActive: true,
};

const validPngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01]);
const validJpgBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

describe('Phase 44 — Student & Mentor Profile Management & Account Security', () => {
  const mockUsers = new Map<string, string>();
  const mockSupabase: any = {
    auth: {
      signUp: async ({ email, password }: any) => {
        mockUsers.set(email.toLowerCase(), password);
        return { data: { user: { id: email === studentUser.email ? studentUser.id : mentorUser.id, email } }, error: null };
      },
      signInWithPassword: async ({ email, password }: any) => {
        const expected = mockUsers.get(email.toLowerCase());
        if (!expected || expected !== password) {
          return { data: { user: null, session: null }, error: { message: 'Invalid login credentials' } };
        }
        return { data: { user: { id: email === studentUser.email ? studentUser.id : mentorUser.id, email }, session: {} }, error: null };
      },
      updateUser: async ({ password }: any) => {
        if (password) {
          mockUsers.set(studentUser.email.toLowerCase(), password);
        }
        return { data: { user: {} }, error: null };
      },
      resetPasswordForEmail: async () => ({ data: {}, error: null }),
      signOut: async () => ({ error: null }),
      getUser: async () => ({ data: { user: null }, error: null }),
    },
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }), ilike: () => ({ limit: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) }),
      upsert: async () => ({ error: null }),
      update: () => ({ eq: async () => ({ error: null }) }),
    }),
    storage: {
      from: () => ({
        upload: async () => ({ error: null }),
        createSignedUrl: async (p: string) => ({ data: { signedUrl: `https://signed.local/${p}` }, error: null }),
      }),
    },
  };

  beforeEach(() => {
    mockUsers.clear();
    setCustomSupabaseClient(mockSupabase);
    profileManagementService.reset();
    fiveCheckAttendanceEngine.reset();
  });

  afterEach(() => {
    setCustomSupabaseClient(null);
  });

  it('1-4. Student and Mentor can view and update their own permitted profile fields', async () => {
    const sProf = profileManagementService.getOwnProfile(studentUser.id, studentUser);
    expect(sProf.email).toBe(studentUser.email);

    const mProf = profileManagementService.getOwnProfile(mentorUser.id, mentorUser);
    expect(mProf.email).toBe(mentorUser.email);

    const updatedStudent = await profileManagementService.updateOwnProfile(
      studentUser.id,
      { name: 'Dhinesh K', phone: '+91 98765 43210', address: 'Puducherry' },
      studentUser
    );
    expect(updatedStudent.name).toBe('Dhinesh K');
    expect(updatedStudent.address).toBe('Puducherry');

    const updatedMentor = await profileManagementService.updateOwnProfile(
      mentorUser.id,
      { name: 'Dr. Sudharsan', designation: 'Associate Professor' },
      mentorUser
    );
    expect(updatedMentor.name).toBe('Dr. Sudharsan');
    expect(updatedMentor.designation).toBe('Associate Professor');
  });

  it('5-9. Student & Mentor upload valid photos; invalid, oversized, and cross-user uploads are rejected', async () => {
    const sRes = await profileManagementService.uploadProfilePhoto(
      studentUser.id,
      validPngBytes,
      'image/png',
      studentUser
    );
    expect(sRes.avatarUrl).toContain(studentUser.id);

    const mRes = await profileManagementService.uploadProfilePhoto(
      mentorUser.id,
      validJpgBytes,
      'image/jpeg',
      mentorUser
    );
    expect(mRes.avatarUrl).toContain(mentorUser.id);

    // Invalid executable / spoofed file
    const exeBytes = new Uint8Array([0x4d, 0x5a, 0x90, 0x00]); // MZ header
    await expect(
      profileManagementService.uploadProfilePhoto(studentUser.id, exeBytes, 'image/png', studentUser)
    ).rejects.toThrow();

    // Oversized image
    const oversized = new Uint8Array(MAX_AVATAR_BYTES + 1);
    oversized.set(validPngBytes);
    await expect(
      profileManagementService.uploadProfilePhoto(studentUser.id, oversized, 'image/png', studentUser)
    ).rejects.toThrow(/5 MB/i);

    // Cross-user upload rejected
    await expect(
      profileManagementService.uploadProfilePhoto(mentorUser.id, validPngBytes, 'image/png', studentUser)
    ).rejects.toThrow();
  });

  it('10-15. Password strength, mismatch, current password check, and forgot password workflow', async () => {
    // Weak password (< 12 chars)
    await expect(
      profileManagementService.changePassword(studentUser, 'OldPass123456!', 'short', 'short')
    ).rejects.toThrow(/12 characters/i);

    // Common compromised password
    await expect(
      profileManagementService.changePassword(studentUser, 'OldPass123456!', 'Password123456', 'Password123456')
    ).rejects.toThrow(/too common/i);

    // Confirmation mismatch
    await expect(
      profileManagementService.changePassword(studentUser, 'OldPass123456!', 'StrongPass#2026!', 'MismatchPass#2026!')
    ).rejects.toThrow(/do not match/i);

    // Incorrect current password
    await expect(
      profileManagementService.changePassword(studentUser, 'WrongCurrent123!', 'StrongPass#2026!', 'StrongPass#2026!')
    ).rejects.toThrow(/Current password is incorrect/i);

    // Valid local credential change for Student & Mentor
    await authService.provisionSupabaseAccount(studentUser.email, 'StudentOld#2026', 'student', {
      id: studentUser.id,
      studentId: studentUser.studentId,
      name: studentUser.name,
      departmentCode: 'CSEBS',
    });
    const sChange = await profileManagementService.changePassword(
      studentUser,
      'StudentOld#2026',
      'StudentNew#2026!',
      'StudentNew#2026!'
    );
    expect(sChange.success).toBe(true);

    await authService.provisionSupabaseAccount(mentorUser.email, 'MentorOld#2026', 'mentor', {
      id: mentorUser.id,
      mentorId: mentorUser.mentorId,
      name: mentorUser.name,
      departmentCode: 'CSEBS',
    });
    const mChange = await profileManagementService.changePassword(
      mentorUser,
      'MentorOld#2026',
      'MentorNew#2026!',
      'MentorNew#2026!'
    );
    expect(mChange.success).toBe(true);

    // Forgot password workflow
    const resetRes = await authService.resetPassword(studentUser.email);
    expect(resetRes.success).toBe(true);
  });

  it('16-24. Restricted field escalation, raw GPS tampering, notification persistence, and unauthorized access blocked', async () => {
    await expect(
      profileManagementService.updateOwnProfile(studentUser.id, { role: 'hod' }, studentUser)
    ).rejects.toThrow();
    await expect(
      profileManagementService.updateOwnProfile(mentorUser.id, { role: 'super_admin' }, mentorUser)
    ).rejects.toThrow();
    await expect(
      profileManagementService.updateOwnProfile(studentUser.id, { institutionId: 'other-inst' }, studentUser)
    ).rejects.toThrow();
    await expect(
      profileManagementService.updateOwnProfile(mentorUser.id, { departmentCode: 'IT' }, mentorUser)
    ).rejects.toThrow();

    // Student cannot modify attendance & mentor cannot modify raw GPS results
    expect(() => fiveCheckAttendanceEngine.modifyRawCheckResult(studentUser)).toThrow();
    expect(() => fiveCheckAttendanceEngine.modifyRawCheckResult(mentorUser)).toThrow();

    // Notification preferences persist & mandatory securityAlerts stays true
    const updatedPrefs = await profileManagementService.updateNotificationPreferences(
      studentUser.id,
      { attendanceReminders: false, geofenceAlerts: true },
      studentUser
    );
    expect(updatedPrefs.notificationPreferences.attendanceReminders).toBe(false);
    expect(updatedPrefs.notificationPreferences.securityAlerts).toBe(true);

    // Unauthorized profile access rejected
    expect(() => profileManagementService.getOwnProfile(mentorUser.id, studentUser)).toThrow();
  });

  it('25. Cross-platform Flutter & Supabase migration artifacts exist and match security contract', () => {
    const rootDir = path.resolve(__dirname, '../../../..');
    const flutterProfile = fs.readFileSync(
      path.join(rootDir, 'lib/features/profile/presentation/screens/profile_settings_screen.dart'),
      'utf-8'
    );
    expect(flutterProfile).toContain('profile-avatars');
    expect(flutterProfile).toContain('SignOutScope.others');

    const iosPlist = fs.readFileSync(path.join(rootDir, 'ios/Runner/Info.plist'), 'utf-8');
    expect(iosPlist).toContain('NSCameraUsageDescription');
    expect(iosPlist).toContain('NSPhotoLibraryUsageDescription');

    const androidManifest = fs.readFileSync(
      path.join(rootDir, 'android/app/src/main/AndroidManifest.xml'),
      'utf-8'
    );
    expect(androidManifest).toContain('android.permission.CAMERA');
  });
});
