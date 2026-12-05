import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import '../../app/router.dart';
import '../../core/auth/neon_auth_service.dart';
import '../../core/theme/color_schemes.dart';

class ProfileAvatarStore {
  static final ValueNotifier<String?> avatarUrl = ValueNotifier<String?>(null);

  static void setAvatarUrl(String? rawUrl) {
    final trimmed = rawUrl?.trim();
    avatarUrl.value = (trimmed == null || trimmed.isEmpty) ? null : trimmed;
  }

  static Future<void> refreshFromBackend() async {
    try {
      final client = NeonAuthService().client;
      final user = client?.auth.currentUser;
      if (client == null || user == null) {
        avatarUrl.value = null;
        return;
      }
      final row = await client
          .from('profiles')
          .select('avatar_url')
          .eq('id', user.id)
          .maybeSingle();
      setAvatarUrl(row?['avatar_url']?.toString());
    } catch (_) {
      // Keep current cached avatar if backend is temporarily unreachable
    }
  }
}

ImageProvider? buildAvatarImageProvider(String? rawUrl) {
  final url = rawUrl?.trim();
  if (url == null || url.isEmpty) return null;
  if (url.startsWith('data:image/')) {
    final commaIdx = url.indexOf(',');
    if (commaIdx != -1 && commaIdx + 1 < url.length) {
      try {
        final bytes = base64Decode(url.substring(commaIdx + 1));
        return MemoryImage(bytes);
      } catch (_) {
        return null;
      }
    }
    return null;
  }
  return NetworkImage(url);
}

class ProfileAvatarAction extends StatefulWidget {
  const ProfileAvatarAction({super.key});

  @override
  State<ProfileAvatarAction> createState() => _ProfileAvatarActionState();
}

class _ProfileAvatarActionState extends State<ProfileAvatarAction> {
  @override
  void initState() {
    super.initState();
    ProfileAvatarStore.refreshFromBackend();
  }

  String _initialLetter() {
    final auth = NeonAuthService();
    final name = auth.cachedProfile?.displayName ??
        auth.client?.auth.currentUser?.email ??
        'U';
    final trimmed = name.trim();
    return trimmed.isEmpty ? 'U' : trimmed[0].toUpperCase();
  }

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<String?>(
      valueListenable: ProfileAvatarStore.avatarUrl,
      builder: (context, avatarUrl, _) {
        final imageProvider = buildAvatarImageProvider(avatarUrl);
        return IconButton(
          tooltip: 'Profile & Settings',
          onPressed: () async {
            await context.push(AppRoutes.profileSettings);
            await ProfileAvatarStore.refreshFromBackend();
          },
          icon: CircleAvatar(
            radius: 15,
            backgroundColor: PulseColors.primary,
            backgroundImage: imageProvider,
            child: imageProvider == null
                ? Text(
                    _initialLetter(),
                    style: const TextStyle(
                      color: Colors.white,
                      fontWeight: FontWeight.w700,
                      fontSize: 13,
                    ),
                  )
                : null,
          ),
        );
      },
    );
  }
}
