/**
 * Phase 44 — Self-Service Profile & Account Management Service
 * Sri Manakula Vinayagar Engineering College (SMVEC)
 */

import { getNeonClient } from '../../lib/neonClient';
import { AuthUser } from '../auth/authUser';
import { authService } from '../auth/authService';
import { AuthorizationPolicy, ForbiddenException } from '../auth/rbac/authorizationPolicy';

export const MAX_AVATAR_BYTES = 5 * 1024 * 1024; // 5 MB
export const MIN_PASSWORD_LENGTH = 12;

const COMMON_COMPROMISED_PASSWORDS = new Set([
  'password123456',
  '123456789012',
  'qwertyuiop12',
  'admin1234567',
  'welcome12345',
  'smvec1234567',
  'internpulse1',
  'letmein12345',
]);

export interface NotificationPreferences {
  attendanceReminders: boolean;
  verificationUpdates: boolean;
  geofenceAlerts: boolean;
  institutionalAnnouncements: boolean;
  /** Mandatory security alerts cannot be disabled */
  securityAlerts: true;
}

export interface PrivacySettings {
  showEmailToPeers: boolean;
  showPhoneToPeers: boolean;
  showPhotoToPeers: boolean;
}

export interface EditableProfileInput {
  name?: string;
  phone?: string;
  address?: string;
  designation?: string;
  avatarUrl?: string | null;
  // Restricted fields — always rejected if supplied by student/mentor
  role?: unknown;
  institutionId?: unknown;
  departmentId?: unknown;
  departmentCode?: unknown;
  studentId?: unknown;
  mentorId?: unknown;
  accountStatus?: unknown;
  isActive?: unknown;
  attendance?: unknown;
  geofence?: unknown;
}

export interface UserProfileRecord {
  userId: string;
  email: string;
  role: AuthUser['role'];
  name: string;
  phone: string;
  address: string;
  designation: string;
  avatarUrl: string | null;
  departmentCode: string;
  registerNumber?: string;
  mentorId?: string;
  institutionId: string;
  notificationPreferences: NotificationPreferences;
  privacySettings: PrivacySettings;
  updatedAt: string;
}

const RESTRICTED_KEYS = [
  'role',
  'institutionId',
  'departmentId',
  'departmentCode',
  'studentId',
  'mentorId',
  'accountStatus',
  'isActive',
  'attendance',
  'geofence',
] as const;

const PROFILE_STORAGE_KEY = 'internpulse_phase44_profiles_v1';

export class ProfileManagementService {
  private profiles = new Map<string, UserProfileRecord>();
  private listeners = new Set<() => void>();

  constructor() {
    this.loadFromStorage();
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    this.listeners.forEach((fn) => fn());
  }

  public reset(): void {
    this.profiles.clear();
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(PROFILE_STORAGE_KEY);
    }
    this.notify();
  }

  private loadFromStorage(): void {
    try {
      if (typeof localStorage === 'undefined') return;
      const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Record<string, UserProfileRecord>;
      Object.entries(parsed).forEach(([k, v]) => this.profiles.set(k, v));
    } catch {
      // ignore
    }
  }

  private saveToStorage(): void {
    try {
      if (typeof localStorage === 'undefined') return;
      const obj: Record<string, UserProfileRecord> = {};
      this.profiles.forEach((v, k) => {
        obj[k] = v;
      });
      localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(obj));
    } catch {
      // ignore
    }
  }

  /**
   * Validates magic bytes of JPG, PNG, or WebP images (prevents spoofed extensions/executables).
   */
  public validateImageBytes(bytes: Uint8Array, declaredMime?: string): 'jpg' | 'png' | 'webp' {
    if (!bytes || bytes.length === 0) {
      throw new Error('Unable to upload photograph. File is empty.');
    }
    if (bytes.length > MAX_AVATAR_BYTES) {
      throw new Error('Unable to upload photograph. File exceeds the 5 MB size limit.');
    }

    // JPEG: FF D8 FF
    const isJpeg = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    const isPng =
      bytes.length >= 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a;
    // WebP: RIFF .... WEBP
    const isWebp =
      bytes.length >= 12 &&
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50;

    if (!isJpeg && !isPng && !isWebp) {
      throw new Error('Unable to upload photograph. Only valid JPG, PNG, or WebP images are permitted.');
    }
    if (declaredMime && !['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(declaredMime.toLowerCase())) {
      throw new Error('Unable to upload photograph. Unsupported image MIME type.');
    }

    return isJpeg ? 'jpg' : isPng ? 'png' : 'webp';
  }

  /**
   * Validates password strength (min 12 chars, complexity, not commonly compromised).
   */
  public validatePasswordStrength(newPassword: string, confirmPassword: string): void {
    if (!newPassword || newPassword.length < MIN_PASSWORD_LENGTH) {
      throw new Error(`Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`);
    }
    if (newPassword !== confirmPassword) {
      throw new Error('New password and confirmation do not match.');
    }
    const hasUpper = /[A-Z]/.test(newPassword);
    const hasLower = /[a-z]/.test(newPassword);
    const hasDigitOrSymbol = /[0-9!@#$%^&*(),.?":{}|<>_\-+=]/.test(newPassword);
    if (!hasUpper || !hasLower || !hasDigitOrSymbol) {
      throw new Error('Password must include uppercase, lowercase, and at least one number or symbol.');
    }
    if (COMMON_COMPROMISED_PASSWORDS.has(newPassword.toLowerCase())) {
      throw new Error('This password is too common. Please choose a stronger unique password.');
    }
  }

  /**
   * Retrieves the authenticated user's profile (strictly self-scoped).
   */
  public getOwnProfile(targetUserId: string, caller: AuthUser): UserProfileRecord {
    AuthorizationPolicy.validateIdentity(caller);
    if (caller.id !== targetUserId) {
      throw new ForbiddenException('Your account does not have permission to access another user profile.');
    }

    const existing = this.profiles.get(caller.id);
    if (existing) return existing;

    const initial: UserProfileRecord = {
      userId: caller.id,
      email: caller.email,
      role: caller.role,
      name: caller.name,
      phone: '',
      address: '',
      designation: caller.role === 'mentor' ? 'Faculty Mentor' : '',
      avatarUrl: null,
      departmentCode: caller.departmentCode || caller.dept || 'UNASSIGNED',
      registerNumber: caller.studentId,
      mentorId: caller.mentorId,
      institutionId: caller.institutionId || 'a0000000-0000-0000-0000-000000000001',
      notificationPreferences: {
        attendanceReminders: true,
        verificationUpdates: true,
        geofenceAlerts: true,
        institutionalAnnouncements: true,
        securityAlerts: true,
      },
      privacySettings: {
        showEmailToPeers: false,
        showPhoneToPeers: false,
        showPhotoToPeers: true,
      },
      updatedAt: new Date().toISOString(),
    };
    this.profiles.set(caller.id, initial);
    this.saveToStorage();
    return initial;
  }

  /**
   * Hydrates the authenticated user's profile, preferences, and privacy settings from Neon Postgres.
   */
  public async loadOwnProfileFromBackend(targetUserId: string, caller: AuthUser): Promise<UserProfileRecord> {
    AuthorizationPolicy.validateIdentity(caller);
    if (caller.id !== targetUserId) {
      throw new ForbiddenException('Your account does not have permission to access another user profile.');
    }

    const base = this.getOwnProfile(targetUserId, caller);
    const client = getNeonClient();
    if (!client || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(caller.id)) {
      return base;
    }

    const [{ data: profileRow }, { data: prefRow }] = await Promise.all([
      client
        .from('profiles')
        .select('id, role, full_name, email, phone, address, designation, avatar_url, department_code, student_id, mentor_id, institution_id, privacy_settings, updated_at')
        .eq('id', caller.id)
        .maybeSingle(),
      client
        .from('user_notification_preferences')
        .select('*')
        .eq('user_id', caller.id)
        .maybeSingle(),
    ]);

    const merged: UserProfileRecord = {
      ...base,
      name: (profileRow?.full_name || base.name || '').toString(),
      phone: (profileRow?.phone ?? base.phone ?? '').toString(),
      address: (profileRow?.address ?? base.address ?? '').toString(),
      designation: (profileRow?.designation ?? base.designation ?? '').toString(),
      avatarUrl: profileRow?.avatar_url !== undefined ? profileRow.avatar_url : base.avatarUrl,
      departmentCode: (profileRow?.department_code ?? base.departmentCode ?? 'ALLIED').toString(),
      registerNumber: profileRow?.student_id ?? base.registerNumber,
      mentorId: profileRow?.mentor_id ?? base.mentorId,
      institutionId: (profileRow?.institution_id ?? base.institutionId).toString(),
      privacySettings: profileRow?.privacy_settings
        ? {
            showEmailToPeers: Boolean(profileRow.privacy_settings.showEmailToPeers),
            showPhoneToPeers: Boolean(profileRow.privacy_settings.showPhoneToPeers),
            showPhotoToPeers: profileRow.privacy_settings.showPhotoToPeers !== false,
          }
        : base.privacySettings,
      notificationPreferences: prefRow
        ? {
            attendanceReminders: prefRow.attendance_reminders !== false,
            verificationUpdates: prefRow.verification_updates !== false,
            geofenceAlerts: prefRow.geofence_alerts !== false,
            institutionalAnnouncements: prefRow.institutional_announcements !== false,
            securityAlerts: true,
          }
        : base.notificationPreferences,
      updatedAt: (profileRow?.updated_at ?? base.updatedAt).toString(),
    };

    this.profiles.set(caller.id, merged);
    this.saveToStorage();
    this.notify();
    return merged;
  }

  /**
   * Updates permitted personal profile fields only; rejects restricted fields.
   */
  public async updateOwnProfile(
    targetUserId: string,
    updates: EditableProfileInput,
    caller: AuthUser
  ): Promise<UserProfileRecord> {
    AuthorizationPolicy.validateIdentity(caller);
    if (caller.id !== targetUserId) {
      throw new ForbiddenException('Your account does not have permission to modify this information.');
    }

    for (const key of RESTRICTED_KEYS) {
      if (updates[key] !== undefined) {
        throw new ForbiddenException('Your account does not have permission to modify this information.');
      }
    }

    const current = this.getOwnProfile(targetUserId, caller);
    const cleanName = updates.name !== undefined ? updates.name.trim() : current.name;
    if (!cleanName) {
      throw new Error('Display name cannot be empty.');
    }

    const next: UserProfileRecord = {
      ...current,
      name: cleanName,
      phone: updates.phone !== undefined ? updates.phone.trim() : current.phone,
      address: updates.address !== undefined ? updates.address.trim() : current.address,
      designation:
        caller.role !== 'student' && updates.designation !== undefined
          ? updates.designation.trim()
          : current.designation,
      avatarUrl: updates.avatarUrl !== undefined ? updates.avatarUrl : current.avatarUrl,
      updatedAt: new Date().toISOString(),
    };

    const client = getNeonClient();
    if (client && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(caller.id)) {
      const { error } = await client
        .from('profiles')
        .update({
          full_name: next.name,
          phone: next.phone || null,
          address: next.address || null,
          designation: next.designation || null,
          avatar_url: next.avatarUrl,
        })
        .eq('id', caller.id);

      if (error) {
        // Fallback if Phase 44 migration columns (address/designation) are not yet applied in remote DB
        const { error: baseErr } = await client
          .from('profiles')
          .update({
            full_name: next.name,
            phone: next.phone || null,
            avatar_url: next.avatarUrl,
          })
          .eq('id', caller.id);
        if (baseErr) {
          throw new Error(baseErr.message || 'Failed to update profile.');
        }
      }
    }

    this.profiles.set(caller.id, next);
    this.saveToStorage();
    this.notify();
    return next;
  }

  /**
   * Uploads and attaches a validated profile photograph to the user's own folder.
   */
  public async uploadProfilePhoto(
    targetUserId: string,
    bytes: Uint8Array,
    declaredMime: string | undefined,
    caller: AuthUser,
    previewDataUrl?: string
  ): Promise<UserProfileRecord> {
    AuthorizationPolicy.validateIdentity(caller);
    if (caller.id !== targetUserId) {
      throw new ForbiddenException('Your account does not have permission to modify another user photograph.');
    }

    const ext = this.validateImageBytes(bytes, declaredMime);
    const current = this.getOwnProfile(targetUserId, caller);
    const safePath = `${caller.id}/avatar_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
    let finalAvatarRef = previewDataUrl || `storage://profile-avatars/${safePath}`;

    const client = getNeonClient();
    if (client) {
      const blob = new Blob([bytes.buffer as ArrayBuffer], { type: declaredMime || `image/${ext === 'jpg' ? 'jpeg' : ext}` });
      const { error: uploadErr } = await client.storage
        .from('profile-avatars')
        .upload(safePath, blob, { upsert: true, contentType: declaredMime || `image/${ext === 'jpg' ? 'jpeg' : ext}` });

      if (uploadErr) {
        // Preserve existing photograph on failure
        throw new Error('Unable to upload photograph. Please try again.');
      }

      const { data: signedData } = await client.storage
        .from('profile-avatars')
        .createSignedUrl(safePath, 60 * 60 * 24 * 7);
      if (signedData?.signedUrl) {
        finalAvatarRef = signedData.signedUrl;
      }
    }

    return this.updateOwnProfile(targetUserId, { avatarUrl: finalAvatarRef }, caller);
  }

  public async removeProfilePhoto(targetUserId: string, caller: AuthUser): Promise<UserProfileRecord> {
    return this.updateOwnProfile(targetUserId, { avatarUrl: null }, caller);
  }

  /**
   * Securely changes password after verifying current password and strength rules.
   */
  public async changePassword(
    caller: AuthUser,
    currentPassword: string,
    newPassword: string,
    confirmPassword: string
  ): Promise<{ success: boolean; message: string }> {
    AuthorizationPolicy.validateIdentity(caller);
    if (!currentPassword) {
      throw new Error('Current password is required.');
    }
    this.validatePasswordStrength(newPassword, confirmPassword);

    const client = getNeonClient();
    if (client) {
      const { error: verifyErr } = await client.auth.signInWithPassword({
        email: caller.email,
        password: currentPassword,
      });
      if (verifyErr) {
        throw new Error('Current password is incorrect.');
      }

      const { error: updateErr } = await client.auth.updateUser({ password: newPassword });
      if (updateErr) {
        throw new Error(updateErr.message || 'Unable to update password.');
      }
    } else {
      const loginCheck = await authService.login(caller.email, currentPassword);
      if (!loginCheck.success) {
        throw new Error('Current password is incorrect.');
      }
      await authService.provisionSupabaseAccount(caller.email, newPassword, caller.role, {
        id: caller.id,
        name: caller.name,
        departmentCode: caller.departmentCode,
        studentId: caller.studentId,
        mentorId: caller.mentorId,
        institutionId: caller.institutionId,
      });
    }

    return { success: true, message: 'Password changed successfully.' };
  }

  /**
   * Updates notification preferences (securityAlerts always locked true).
   */
  public async updateNotificationPreferences(
    targetUserId: string,
    prefs: Partial<Omit<NotificationPreferences, 'securityAlerts'>>,
    caller: AuthUser
  ): Promise<UserProfileRecord> {
    AuthorizationPolicy.validateIdentity(caller);
    if (caller.id !== targetUserId) {
      throw new ForbiddenException('Your account does not have permission to modify this information.');
    }

    const current = this.getOwnProfile(targetUserId, caller);
    const updatedPrefs: NotificationPreferences = {
      ...current.notificationPreferences,
      ...prefs,
      securityAlerts: true,
    };

    const client = getNeonClient();
    if (client) {
      const { error } = await client.from('user_notification_preferences').upsert(
        {
          user_id: caller.id,
          attendance_reminders: updatedPrefs.attendanceReminders,
          verification_updates: updatedPrefs.verificationUpdates,
          geofence_alerts: updatedPrefs.geofenceAlerts,
          institutional_announcements: updatedPrefs.institutionalAnnouncements,
          security_alerts: true,
        },
        { onConflict: 'user_id' }
      );
      if (error) {
        throw new Error(error.message || 'Failed to save notification preferences.');
      }
    }

    const next: UserProfileRecord = {
      ...current,
      notificationPreferences: updatedPrefs,
      updatedAt: new Date().toISOString(),
    };
    this.profiles.set(caller.id, next);
    this.saveToStorage();
    this.notify();
    return next;
  }

  /**
   * Updates peer privacy settings (never hides mandatory administrative/attendance data from Mentor/HOD).
   */
  public async updatePrivacySettings(
    targetUserId: string,
    privacy: Partial<PrivacySettings>,
    caller: AuthUser
  ): Promise<UserProfileRecord> {
    AuthorizationPolicy.validateIdentity(caller);
    if (caller.id !== targetUserId) {
      throw new ForbiddenException('Your account does not have permission to modify this information.');
    }

    const current = this.getOwnProfile(targetUserId, caller);
    const updatedPrivacy: PrivacySettings = {
      ...current.privacySettings,
      ...privacy,
    };

    const client = getNeonClient();
    if (client) {
      const { error } = await client
        .from('profiles')
        .update({ privacy_settings: updatedPrivacy })
        .eq('id', caller.id);
      if (error) {
        throw new Error(error.message || 'Failed to save privacy settings.');
      }
    }

    const next: UserProfileRecord = {
      ...current,
      privacySettings: updatedPrivacy,
      updatedAt: new Date().toISOString(),
    };
    this.profiles.set(caller.id, next);
    this.saveToStorage();
    this.notify();
    return next;
  }

  /**
   * Signs out other sessions where supported by Supabase Auth.
   */
  public async signOutOtherSessions(caller: AuthUser): Promise<{ supported: boolean; message: string }> {
    AuthorizationPolicy.validateIdentity(caller);
    const client = getNeonClient();
    if (!client) {
      return {
        supported: false,
        message: 'Multi-device session revocation requires an active backend connection.',
      };
    }
    const { error } = await client.auth.signOut({ scope: 'others' });
    if (error) {
      throw new Error(error.message || 'Unable to sign out other sessions.');
    }
    return { supported: true, message: 'All other device sessions have been signed out.' };
  }
}

export const profileManagementService = new ProfileManagementService();
