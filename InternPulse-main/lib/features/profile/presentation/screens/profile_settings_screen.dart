import 'dart:typed_data';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import '../../../../core/network/neon_api_client.dart';
import '../../../../core/auth/neon_auth_service.dart';
import '../../../../core/update/app_update_service.dart';
import '../../../../shared/widgets/profile_avatar_action.dart';

class ProfileSettingsScreen extends StatefulWidget {
  const ProfileSettingsScreen({super.key});

  @override
  State<ProfileSettingsScreen> createState() => _ProfileSettingsScreenState();
}

class _ProfileSettingsScreenState extends State<ProfileSettingsScreen> {
  static const int _maxAvatarBytes = 5 * 1024 * 1024;
  static const int _minPasswordLength = 12;

  final _nameController = TextEditingController();
  final _phoneController = TextEditingController();
  final _addressOrDesigController = TextEditingController();
  final _currentPwController = TextEditingController();
  final _newPwController = TextEditingController();
  final _confirmPwController = TextEditingController();

  bool _loading = true;
  bool _saving = false;
  String _role = 'student';
  String _email = '';
  String _dept = '';
  String _registerOrMentorId = '';
  String? _avatarUrl;
  bool _attendanceReminders = true;
  bool _verificationUpdates = true;
  bool _geofenceAlerts = true;
  bool _announcements = true;

  @override
  void initState() {
    super.initState();
    _loadProfile();
  }

  @override
  void dispose() {
    _nameController.dispose();
    _phoneController.dispose();
    _addressOrDesigController.dispose();
    _currentPwController.dispose();
    _newPwController.dispose();
    _confirmPwController.dispose();
    super.dispose();
  }

  Future<void> _loadProfile() async {
    final client = NeonAuthService().client;
    final user = client?.auth.currentUser;
    if (client == null || user == null) {
      setState(() => _loading = false);
      return;
    }

    try {
      final profile = await client
          .from('profiles')
          .select()
          .eq('id', user.id)
          .maybeSingle();
      final prefs = await client
          .from('user_notification_preferences')
          .select()
          .eq('user_id', user.id)
          .maybeSingle();

      if (profile != null && mounted) {
        _role = (profile['role'] ?? 'student').toString();
        _email = (profile['email'] ?? user.email ?? '').toString();
        final rawDept = (profile['department_code'] ?? 'ALLIED').toString();
        _dept = rawDept == 'ADMIN' || rawDept == 'UNASSIGNED'
            ? 'ALLIED — Department of Allied Sciences'
            : rawDept;
        _registerOrMentorId =
            (profile['student_id'] ?? profile['mentor_id'] ?? '').toString();
        _nameController.text = (profile['full_name'] ?? '').toString();
        _phoneController.text = (profile['phone'] ?? '').toString();
        _addressOrDesigController.text = (_role != 'student'
                ? (profile['designation'] ?? '')
                : (profile['address'] ?? ''))
            .toString();
        _avatarUrl = profile['avatar_url']?.toString();
        ProfileAvatarStore.setAvatarUrl(_avatarUrl);
      }
      if (prefs != null && mounted) {
        _attendanceReminders = prefs['attendance_reminders'] != false;
        _verificationUpdates = prefs['verification_updates'] != false;
        _geofenceAlerts = prefs['geofence_alerts'] != false;
        _announcements = prefs['institutional_announcements'] != false;
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  String? _validateImageMagicBytes(Uint8List bytes) {
    if (bytes.isEmpty || bytes.length > _maxAvatarBytes) return null;
    final isJpg = bytes.length >= 3 &&
        bytes[0] == 0xFF &&
        bytes[1] == 0xD8 &&
        bytes[2] == 0xFF;
    final isPng = bytes.length >= 8 &&
        bytes[0] == 0x89 &&
        bytes[1] == 0x50 &&
        bytes[2] == 0x4E &&
        bytes[3] == 0x47;
    final isWebp = bytes.length >= 12 &&
        bytes[0] == 0x52 &&
        bytes[1] == 0x49 &&
        bytes[2] == 0x46 &&
        bytes[3] == 0x46 &&
        bytes[8] == 0x57 &&
        bytes[9] == 0x45 &&
        bytes[10] == 0x42 &&
        bytes[11] == 0x50;
    if (isJpg) return 'jpg';
    if (isPng) return 'png';
    if (isWebp) return 'webp';
    return null;
  }

  Future<void> _pickAndUploadPhoto(ImageSource source) async {
    final client = NeonAuthService().client;
    final user = client?.auth.currentUser;
    if (client == null || user == null) return;

    final picker = ImagePicker();
    final picked = await picker.pickImage(
        source: source, maxWidth: 1024, imageQuality: 85);
    if (picked == null) return;

    setState(() => _saving = true);
    try {
      final bytes = await picked.readAsBytes();
      final ext = _validateImageMagicBytes(bytes);
      if (ext == null) {
        _showSnack(
            'Unable to upload photograph. Only valid JPG, PNG, or WebP images under 5 MB are allowed.',
            true);
        return;
      }

      final path =
          '${user.id}/avatar_${DateTime.now().millisecondsSinceEpoch}.$ext';
      await client.storage.from('profile-avatars').uploadBinary(
            path,
            bytes,
            fileOptions: FileOptions(
                upsert: true,
                contentType: 'image/${ext == 'jpg' ? 'jpeg' : ext}'),
          );

      final signedUrl = await client.storage
          .from('profile-avatars')
          .createSignedUrl(path, 60 * 60 * 24 * 7);
      await client
          .from('profiles')
          .update({'avatar_url': signedUrl}).eq('id', user.id);

      if (mounted) setState(() => _avatarUrl = signedUrl);
      ProfileAvatarStore.setAvatarUrl(signedUrl);
      _showSnack('Profile photograph updated.', false);
    } catch (_) {
      _showSnack('Unable to upload photograph. Please try again.', true);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _removePhoto() async {
    final client = NeonAuthService().client;
    final user = client?.auth.currentUser;
    if (client == null || user == null) return;

    setState(() => _saving = true);
    try {
      await client
          .from('profiles')
          .update({'avatar_url': null}).eq('id', user.id);
      if (mounted) setState(() => _avatarUrl = null);
      ProfileAvatarStore.setAvatarUrl(null);
      _showSnack('Profile photograph removed.', false);
    } catch (_) {
      _showSnack('Unable to remove photograph. Please try again.', true);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _savePersonalInfo() async {
    final client = NeonAuthService().client;
    final user = client?.auth.currentUser;
    if (client == null || user == null) return;

    final cleanName = _nameController.text.trim();
    if (cleanName.isEmpty) {
      _showSnack('Display name cannot be empty.', true);
      return;
    }

    setState(() => _saving = true);
    try {
      await client.from('profiles').update({
        'full_name': cleanName,
        'phone': _phoneController.text.trim().isEmpty
            ? null
            : _phoneController.text.trim(),
        if (_role != 'student')
          'designation': _addressOrDesigController.text.trim()
        else
          'address': _addressOrDesigController.text.trim(),
      }).eq('id', user.id);

      await client.from('user_notification_preferences').upsert({
        'user_id': user.id,
        'attendance_reminders': _attendanceReminders,
        'verification_updates': _verificationUpdates,
        'geofence_alerts': _geofenceAlerts,
        'institutional_announcements': _announcements,
        'security_alerts': true,
      }, onConflict: 'user_id');

      _showSnack('Profile updated successfully.', false);
    } catch (_) {
      _showSnack(
          'Your account does not have permission to modify this information.',
          true);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _changePassword() async {
    final client = NeonAuthService().client;
    final user = client?.auth.currentUser;
    if (client == null || user == null || user.email == null) return;

    final curr = _currentPwController.text;
    final next = _newPwController.text;
    final conf = _confirmPwController.text;

    if (next.length < _minPasswordLength || next != conf) {
      _showSnack(
          'New password must be at least 12 characters and match confirmation.',
          true);
      return;
    }

    setState(() => _saving = true);
    try {
      await client.auth.signInWithPassword(email: user.email!, password: curr);
      await client.auth.updateUser(UserAttributes(password: next));
      _currentPwController.clear();
      _newPwController.clear();
      _confirmPwController.clear();
      _showSnack('Password changed successfully.', false);
    } on NeonAuthException {
      _showSnack('Current password is incorrect.', true);
    } catch (_) {
      _showSnack('Unable to change password. Please try again.', true);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _signOutOthers() async {
    final client = NeonAuthService().client;
    if (client == null) return;
    await client.auth.signOut(scope: SignOutScope.others);
    _showSnack('All other device sessions have been signed out.', false);
  }

  void _showSnack(String msg, bool isError) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
          content: Text(msg),
          backgroundColor:
              isError ? Colors.red.shade700 : const Color(0xFF3A4482)),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) {
      return const Scaffold(body: Center(child: CircularProgressIndicator()));
    }

    return Scaffold(
      appBar: AppBar(title: const Text('Profile & Account Settings')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Center(
            child: Column(
              children: [
                Builder(
                  builder: (context) {
                    final avatarImage = buildAvatarImageProvider(_avatarUrl);
                    return CircleAvatar(
                      radius: 42,
                      backgroundImage: avatarImage,
                      child: avatarImage == null
                          ? const Icon(Icons.person, size: 40)
                          : null,
                    );
                  },
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  children: [
                    OutlinedButton.icon(
                      onPressed: _saving
                          ? null
                          : () => _pickAndUploadPhoto(ImageSource.gallery),
                      icon: const Icon(Icons.photo_library_outlined, size: 18),
                      label: const Text('Gallery'),
                    ),
                    OutlinedButton.icon(
                      onPressed: _saving
                          ? null
                          : () => _pickAndUploadPhoto(ImageSource.camera),
                      icon: const Icon(Icons.camera_alt_outlined, size: 18),
                      label: const Text('Camera'),
                    ),
                    if (_avatarUrl != null && _avatarUrl!.trim().isNotEmpty)
                      TextButton.icon(
                        onPressed: _saving ? null : _removePhoto,
                        icon: const Icon(Icons.delete_outline, size: 18),
                        label: const Text('Remove'),
                      ),
                  ],
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),
          Text(
              'Account: $_email • $_dept${_registerOrMentorId.isNotEmpty ? ' • $_registerOrMentorId' : ''}',
              style: Theme.of(context).textTheme.bodySmall),
          const SizedBox(height: 12),
          TextField(
              controller: _nameController,
              decoration: const InputDecoration(labelText: 'Display Name')),
          const SizedBox(height: 10),
          TextField(
              controller: _phoneController,
              decoration: const InputDecoration(labelText: 'Phone Number')),
          const SizedBox(height: 10),
          TextField(
            controller: _addressOrDesigController,
            decoration: InputDecoration(
                labelText: _role != 'student' ? 'Designation' : 'Address'),
          ),
          const SizedBox(height: 12),
          SwitchListTile(
            title: const Text('Attendance Reminders'),
            value: _attendanceReminders,
            onChanged: (v) => setState(() => _attendanceReminders = v),
          ),
          SwitchListTile(
            title: const Text('Verification Updates'),
            value: _verificationUpdates,
            onChanged: (v) => setState(() => _verificationUpdates = v),
          ),
          SwitchListTile(
            title: const Text('Geofence Alerts'),
            value: _geofenceAlerts,
            onChanged: (v) => setState(() => _geofenceAlerts = v),
          ),
          ElevatedButton(
            onPressed: _saving ? null : _savePersonalInfo,
            child: const Text('Save Profile & Preferences'),
          ),
          const Divider(height: 32),
          const Text('Change Password (min 12 chars)',
              style: TextStyle(fontWeight: FontWeight.bold)),
          const SizedBox(height: 8),
          TextField(
            controller: _currentPwController,
            obscureText: true,
            decoration: const InputDecoration(labelText: 'Current Password'),
          ),
          const SizedBox(height: 8),
          TextField(
            controller: _newPwController,
            obscureText: true,
            decoration: const InputDecoration(labelText: 'New Password'),
          ),
          const SizedBox(height: 8),
          TextField(
            controller: _confirmPwController,
            obscureText: true,
            decoration:
                const InputDecoration(labelText: 'Confirm New Password'),
          ),
          const SizedBox(height: 12),
          ElevatedButton(
            onPressed: _saving ? null : _changePassword,
            child: const Text('Update Password'),
          ),
          const SizedBox(height: 12),
          OutlinedButton(
            onPressed: _signOutOthers,
            child: const Text('Sign Out Other Devices'),
          ),
          const Divider(height: 32),
          const Text(
            'App Version & Updates',
            style: TextStyle(fontWeight: FontWeight.bold),
          ),
          const SizedBox(height: 6),
          Text(
            'Installed Version: v${AppUpdateService.currentVersion}',
            style: Theme.of(context).textTheme.bodySmall,
          ),
          const SizedBox(height: 10),
          OutlinedButton.icon(
            onPressed: () => AppUpdateService.showUpdateDialogIfAvailable(
              context,
              forceRefresh: true,
              showUpToDateMessage: true,
            ),
            icon: const Icon(Icons.system_update_rounded, size: 18),
            label: const Text('Check for Updates'),
          ),
        ],
      ),
    );
  }
}
