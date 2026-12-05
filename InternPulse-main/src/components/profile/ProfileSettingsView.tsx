import React, { useState, useEffect, useRef } from 'react';
import {
  User,
  Camera,
  Lock,
  Bell,
  Shield,
  LogOut,
  CheckCircle2,
  AlertTriangle,
  Trash2,
} from 'lucide-react';
import { AuthUser } from '../../core/auth/authUser';
import { authService } from '../../core/auth/authService';
import {
  profileManagementService,
  UserProfileRecord,
} from '../../core/profile/profileManagementService';

interface ProfileSettingsViewProps {
  currentUser: AuthUser;
  onLogout?: () => void;
}

export const ProfileSettingsView: React.FC<ProfileSettingsViewProps> = ({
  currentUser,
  onLogout,
}) => {
  const [profile, setProfile] = useState<UserProfileRecord>(() =>
    profileManagementService.getOwnProfile(currentUser.id, currentUser)
  );
  const [name, setName] = useState(profile.name);
  const [phone, setPhone] = useState(profile.phone);
  const [address, setAddress] = useState(profile.address);
  const [designation, setDesignation] = useState(profile.designation);

  // Photo preview before save
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingPhotoBytes, setPendingPhotoBytes] = useState<Uint8Array | null>(null);
  const [pendingPhotoMime, setPendingPhotoMime] = useState<string | undefined>(undefined);
  const [pendingPreviewUrl, setPendingPreviewUrl] = useState<string | null>(null);

  // Password change
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPhoto, setSavingPhoto] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const hasEditedProfileRef = useRef(false);

  useEffect(() => {
    let active = true;
    const syncFields = (latest: UserProfileRecord) => {
      setProfile(latest);
      if (!hasEditedProfileRef.current) {
        setName(latest.name);
        setPhone(latest.phone);
        setAddress(latest.address);
        setDesignation(latest.designation);
      }
    };

    const unsub = profileManagementService.subscribe(() => {
      const latest = profileManagementService.getOwnProfile(currentUser.id, currentUser);
      syncFields(latest);
    });

    profileManagementService
      .loadOwnProfileFromBackend(currentUser.id, currentUser)
      .then((hydrated) => {
        if (active) syncFields(hydrated);
      })
      .catch(() => undefined);

    return () => {
      active = false;
      unsub();
    };
  }, [currentUser]);

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setFeedback(null);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      profileManagementService.validateImageBytes(bytes, file.type);
      const reader = new FileReader();
      reader.onload = () => {
        setPendingPhotoBytes(bytes);
        setPendingPhotoMime(file.type);
        setPendingPreviewUrl(String(reader.result || ''));
      };
      reader.readAsDataURL(file);
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Unable to upload photograph. Please try again.' });
    }
  };

  const handleSavePhoto = async () => {
    if (!pendingPhotoBytes) return;
    setSavingPhoto(true);
    setFeedback(null);
    try {
      const updated = await profileManagementService.uploadProfilePhoto(
        currentUser.id,
        pendingPhotoBytes,
        pendingPhotoMime,
        currentUser,
        pendingPreviewUrl || undefined
      );
      setProfile(updated);
      setPendingPhotoBytes(null);
      setPendingPreviewUrl(null);
      setFeedback({ type: 'success', text: 'Profile photograph updated.' });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Unable to upload photograph. Please try again.' });
    } finally {
      setSavingPhoto(false);
    }
  };

  const handleRemovePhoto = async () => {
    setSavingPhoto(true);
    setFeedback(null);
    try {
      const updated = await profileManagementService.removeProfilePhoto(currentUser.id, currentUser);
      setProfile(updated);
      setPendingPhotoBytes(null);
      setPendingPreviewUrl(null);
      setFeedback({ type: 'success', text: 'Profile photograph removed.' });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Unable to remove photograph.' });
    } finally {
      setSavingPhoto(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setFeedback(null);
    try {
      const updated = await profileManagementService.updateOwnProfile(
        currentUser.id,
        {
          name,
          phone,
          address: currentUser.role === 'student' ? address : undefined,
          designation: currentUser.role !== 'student' ? designation : undefined,
        },
        currentUser
      );
      hasEditedProfileRef.current = false;
      setProfile(updated);
      setFeedback({ type: 'success', text: 'Profile updated successfully.' });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Failed to update profile.' });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPassword(true);
    setFeedback(null);
    try {
      const res = await profileManagementService.changePassword(
        currentUser,
        currentPassword,
        newPassword,
        confirmPassword
      );
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setFeedback({ type: 'success', text: res.message });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Failed to change password.' });
    } finally {
      setSavingPassword(false);
    }
  };

  const handleForgotPassword = async () => {
    setFeedback(null);
    const res = await authService.resetPassword(currentUser.email);
    setFeedback({ type: res.success ? 'success' : 'error', text: res.message });
  };

  const handleToggleNotification = async (
    key: 'attendanceReminders' | 'verificationUpdates' | 'geofenceAlerts' | 'institutionalAnnouncements',
    value: boolean
  ) => {
    try {
      const updated = await profileManagementService.updateNotificationPreferences(
        currentUser.id,
        { [key]: value },
        currentUser
      );
      setProfile(updated);
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Failed to update notification preferences.' });
    }
  };

  const handleTogglePrivacy = async (
    key: 'showEmailToPeers' | 'showPhoneToPeers' | 'showPhotoToPeers',
    value: boolean
  ) => {
    try {
      const updated = await profileManagementService.updatePrivacySettings(
        currentUser.id,
        { [key]: value },
        currentUser
      );
      setProfile(updated);
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Failed to update privacy settings.' });
    }
  };

  const handleSignOutOthers = async () => {
    setFeedback(null);
    try {
      const res = await profileManagementService.signOutOtherSessions(currentUser);
      setFeedback({ type: 'success', text: res.message });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Unable to sign out other sessions.' });
    }
  };

  const activePhoto = pendingPreviewUrl || profile.avatarUrl;

  return (
    <div className="space-y-5 max-w-4xl">
      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-medium flex items-center space-x-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* 1. Profile Photograph & Personal Info */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="bg-white rounded-xl border border-neutral-200 p-5 space-y-4">
          <h3 className="text-sm font-bold text-neutral-900 flex items-center space-x-2">
            <Camera className="w-4 h-4 text-[#3A4482]" />
            <span>Profile Photo</span>
          </h3>
          <div className="flex flex-col items-center space-y-3">
            {activePhoto ? (
              <img
                src={activePhoto}
                alt="Profile"
                className="w-24 h-24 rounded-2xl object-cover border border-neutral-200"
              />
            ) : (
              <div className="w-24 h-24 rounded-2xl bg-[#3A4482] text-white flex items-center justify-center text-2xl font-bold">
                {profile.name.slice(0, 2).toUpperCase()}
              </div>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handlePhotoSelect}
              className="hidden"
            />

            <div className="flex flex-wrap gap-2 justify-center">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-3 py-1.5 rounded-lg border border-neutral-200 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
              >
                {activePhoto ? 'Change Photo' : 'Choose Photo'}
              </button>

              {pendingPreviewUrl && (
                <button
                  type="button"
                  disabled={savingPhoto}
                  onClick={handleSavePhoto}
                  className="px-3 py-1.5 rounded-lg bg-[#3A4482] text-white text-xs font-semibold hover:bg-[#2D3566] disabled:opacity-60"
                >
                  {savingPhoto ? 'Saving...' : 'Save Photo'}
                </button>
              )}

              {profile.avatarUrl && !pendingPreviewUrl && (
                <button
                  type="button"
                  disabled={savingPhoto}
                  onClick={handleRemovePhoto}
                  className="px-2.5 py-1.5 rounded-lg border border-neutral-200 text-xs text-rose-600 hover:bg-rose-50 flex items-center space-x-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Remove</span>
                </button>
              )}
            </div>
            <p className="text-[11px] text-neutral-500 text-center">JPG, PNG, or WebP up to 5 MB</p>
          </div>
        </div>

        <form onSubmit={handleSaveProfile} className="md:col-span-2 bg-white rounded-xl border border-neutral-200 p-5 space-y-4">
          <h3 className="text-sm font-bold text-neutral-900 flex items-center space-x-2">
            <User className="w-4 h-4 text-[#3A4482]" />
            <span>Personal &amp; Contact Information</span>
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-medium text-neutral-700 mb-1">Display Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => {
                  hasEditedProfileRef.current = true;
                  setName(e.target.value);
                }}
                className="w-full px-3 py-2 rounded-lg border border-neutral-200 focus:outline-none focus:border-[#3A4482]"
              />
            </div>
            <div>
              <label className="block font-medium text-neutral-700 mb-1">Phone Number</label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => {
                  hasEditedProfileRef.current = true;
                  setPhone(e.target.value);
                }}
                placeholder="+91 ..."
                className="w-full px-3 py-2 rounded-lg border border-neutral-200 focus:outline-none focus:border-[#3A4482]"
              />
            </div>

            {currentUser.role === 'student' ? (
              <div className="sm:col-span-2">
                <label className="block font-medium text-neutral-700 mb-1">Address</label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => {
                    hasEditedProfileRef.current = true;
                    setAddress(e.target.value);
                  }}
                  placeholder="Enter your residential address"
                  className="w-full px-3 py-2 rounded-lg border border-neutral-200 focus:outline-none focus:border-[#3A4482]"
                />
              </div>
            ) : (
              <div className="sm:col-span-2">
                <label className="block font-medium text-neutral-700 mb-1">Designation</label>
                <input
                  type="text"
                  value={designation}
                  onChange={(e) => {
                    hasEditedProfileRef.current = true;
                    setDesignation(e.target.value);
                  }}
                  placeholder="e.g. Head of Department / Assistant Professor"
                  className="w-full px-3 py-2 rounded-lg border border-neutral-200 focus:outline-none focus:border-[#3A4482]"
                />
              </div>
            )}

            <div>
              <label className="block font-medium text-neutral-500 mb-1">Email (Verified)</label>
              <input
                type="text"
                disabled
                value={profile.email}
                className="w-full px-3 py-2 rounded-lg border border-neutral-200 bg-neutral-50 text-neutral-500"
              />
            </div>
            <div>
              <label className="block font-medium text-neutral-500 mb-1">
                {currentUser.role === 'student' ? 'Register No. & Dept' : 'Department'}
              </label>
              <input
                type="text"
                disabled
                value={(() => {
                  const deptDisplay =
                    !profile.departmentCode ||
                    profile.departmentCode === 'ADMIN' ||
                    profile.departmentCode === 'ALLIED'
                      ? 'ALLIED — Department of Allied Sciences'
                      : profile.departmentCode;
                  return currentUser.role === 'student' && profile.registerNumber
                    ? `${profile.registerNumber} • ${deptDisplay}`
                    : deptDisplay;
                })()}
                className="w-full px-3 py-2 rounded-lg border border-neutral-200 bg-neutral-50 text-neutral-500"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingProfile}
              className="px-4 py-2 rounded-xl bg-[#3A4482] text-white text-xs font-semibold hover:bg-[#2D3566] disabled:opacity-60"
            >
              {savingProfile ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>

      {/* 2. Password & Account Security */}
      <form onSubmit={handleChangePassword} className="bg-white rounded-xl border border-neutral-200 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-neutral-900 flex items-center space-x-2">
            <Lock className="w-4 h-4 text-[#3A4482]" />
            <span>Password &amp; Security</span>
          </h3>
          <button
            type="button"
            onClick={handleForgotPassword}
            className="text-xs font-semibold text-[#3A4482] hover:underline"
          >
            Forgot Password?
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div>
            <label className="block font-medium text-neutral-700 mb-1">Current Password</label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-neutral-200 focus:outline-none focus:border-[#3A4482]"
            />
          </div>
          <div>
            <label className="block font-medium text-neutral-700 mb-1">New Password (12+ chars)</label>
            <input
              type="password"
              required
              minLength={12}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-neutral-200 focus:outline-none focus:border-[#3A4482]"
            />
          </div>
          <div>
            <label className="block font-medium text-neutral-700 mb-1">Confirm New Password</label>
            <input
              type="password"
              required
              minLength={12}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-neutral-200 focus:outline-none focus:border-[#3A4482]"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingPassword}
            className="px-4 py-2 rounded-xl bg-[#3A4482] text-white text-xs font-semibold hover:bg-[#2D3566] disabled:opacity-60"
          >
            {savingPassword ? 'Updating...' : 'Update Password'}
          </button>
        </div>
      </form>

      {/* 3. Notifications & Privacy */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="bg-white rounded-xl border border-neutral-200 p-5 space-y-3">
          <h3 className="text-sm font-bold text-neutral-900 flex items-center space-x-2">
            <Bell className="w-4 h-4 text-[#3A4482]" />
            <span>Notification Preferences</span>
          </h3>
          {(
            [
              ['attendanceReminders', 'Attendance Reminders'],
              ['verificationUpdates', 'Verification Updates'],
              ['geofenceAlerts', 'Geofence Alerts'],
              ['institutionalAnnouncements', 'College Announcements'],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="flex items-center justify-between gap-3 text-xs text-neutral-700 cursor-pointer">
              <span>{label}</span>
              <input
                type="checkbox"
                checked={profile.notificationPreferences[key]}
                onChange={(e) => handleToggleNotification(key, e.target.checked)}
                className="rounded border-neutral-300 text-[#3A4482] shrink-0"
              />
            </label>
          ))}
          <div className="flex items-center justify-between text-xs text-neutral-500 pt-1 border-t border-neutral-100">
            <span>Account Security Alerts (Mandatory)</span>
            <span className="font-semibold text-neutral-700">Always On</span>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-neutral-200 p-5 space-y-3">
          <h3 className="text-sm font-bold text-neutral-900 flex items-center space-x-2">
            <Shield className="w-4 h-4 text-[#3A4482]" />
            <span>Privacy &amp; Sessions</span>
          </h3>
          {(
            [
              ['showPhotoToPeers', 'Show profile photo to department peers'],
              ['showEmailToPeers', 'Show email to department peers'],
              ['showPhoneToPeers', 'Show phone number to department peers'],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="flex items-center justify-between gap-3 text-xs text-neutral-700 cursor-pointer">
              <span>{label}</span>
              <input
                type="checkbox"
                checked={profile.privacySettings[key]}
                onChange={(e) => handleTogglePrivacy(key, e.target.checked)}
                className="rounded border-neutral-300 text-[#3A4482] shrink-0"
              />
            </label>
          ))}

          <div className="pt-2 border-t border-neutral-100 flex flex-wrap gap-2 justify-between items-center text-xs">
            <span className="text-neutral-500">Signed in as {currentUser.role.toUpperCase()}</span>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleSignOutOthers}
                className="px-3 py-1.5 rounded-lg border border-neutral-200 text-neutral-700 hover:bg-neutral-50 font-medium"
              >
                Sign Out Other Devices
              </button>
              <button
                type="button"
                onClick={() => (onLogout ? onLogout() : void authService.logout())}
                className="px-3 py-1.5 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 font-medium flex items-center space-x-1"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
