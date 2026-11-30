import 'dart:convert';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../../core/theme/color_schemes.dart';

/// Current installed app version matching pubspec.yaml (`1.0.0+1`).
const String kCurrentAppVersion = '1.0.0';
const String kGithubLatestReleaseApi =
    'https://api.github.com/repos/Dhineshkumardhina/Intern_smvmch/releases/latest';

class AppUpdateInfo {
  final String version;
  final String releaseUrl;
  final String? notes;

  const AppUpdateInfo({
    required this.version,
    required this.releaseUrl,
    this.notes,
  });
}

/// Checks GitHub Releases for a newer version of InternPulse and displays
/// a non-intrusive update banner when a newer release is available.
class AppUpdateBanner extends StatefulWidget {
  const AppUpdateBanner({super.key});

  @override
  State<AppUpdateBanner> createState() => _AppUpdateBannerState();
}

class _AppUpdateBannerState extends State<AppUpdateBanner> {
  AppUpdateInfo? _availableUpdate;
  bool _dismissed = false;

  @override
  void initState() {
    super.initState();
    _checkForUpdate();
  }

  bool _isNewerVersion(String remote, String current) {
    final cleanRemote = remote.replaceFirst(RegExp(r'^v'), '').split('+').first;
    final cleanCurrent =
        current.replaceFirst(RegExp(r'^v'), '').split('+').first;
    final rParts =
        cleanRemote.split('.').map((e) => int.tryParse(e) ?? 0).toList();
    final cParts =
        cleanCurrent.split('.').map((e) => int.tryParse(e) ?? 0).toList();
    final len = rParts.length > cParts.length ? rParts.length : cParts.length;
    for (int i = 0; i < len; i++) {
      final r = i < rParts.length ? rParts[i] : 0;
      final c = i < cParts.length ? cParts[i] : 0;
      if (r > c) return true;
      if (r < c) return false;
    }
    return false;
  }

  Future<void> _checkForUpdate() async {
    try {
      final client = HttpClient()
        ..connectionTimeout = const Duration(seconds: 5);
      final req = await client.getUrl(Uri.parse(kGithubLatestReleaseApi));
      req.headers.set('Accept', 'application/vnd.github+json');
      req.headers.set('User-Agent', 'InternPulse-App');
      final res = await req.close();
      if (res.statusCode != 200) return;

      final body = await res.transform(utf8.decoder).join();
      final data = jsonDecode(body) as Map<String, dynamic>;
      final tagName = (data['tag_name'] as String?) ?? '';
      final htmlUrl = (data['html_url'] as String?) ??
          'https://github.com/Dhineshkumardhina/Intern_smvmch/releases/latest';
      final notes = data['name'] as String?;

      if (tagName.isNotEmpty && _isNewerVersion(tagName, kCurrentAppVersion)) {
        if (!mounted) return;
        setState(() {
          _availableUpdate = AppUpdateInfo(
            version: tagName.replaceFirst(RegExp(r'^v'), ''),
            releaseUrl: htmlUrl,
            notes: notes,
          );
        });
      }
    } catch (_) {
      // Ignore offline/network errors silently
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_availableUpdate == null || _dismissed) {
      return const SizedBox.shrink();
    }

    final update = _availableUpdate!;
    return Container(
      margin: const EdgeInsets.only(bottom: 16),
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      decoration: BoxDecoration(
        color: PulseColors.primary,
        borderRadius: BorderRadius.circular(12),
      ),
      child: Row(
        children: [
          Container(
            width: 8,
            height: 8,
            decoration: const BoxDecoration(
              color: PulseColors.secondary,
              shape: BoxShape.circle,
            ),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              'New update available (v${update.version}). Tap Update to get the latest release.',
              style: const TextStyle(
                color: Colors.white,
                fontSize: 12,
                fontWeight: FontWeight.w500,
              ),
            ),
          ),
          TextButton(
            onPressed: () async {
              await Clipboard.setData(ClipboardData(text: update.releaseUrl));
              if (!context.mounted) return;
              ScaffoldMessenger.of(context).showSnackBar(
                SnackBar(
                  content: Text('Release link copied: ${update.releaseUrl}'),
                  backgroundColor: PulseColors.primary,
                ),
              );
            },
            style: TextButton.styleFrom(
              backgroundColor: PulseColors.secondary,
              foregroundColor: Colors.black,
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
              minimumSize: Size.zero,
              tapTargetSize: MaterialTapTargetSize.shrinkWrap,
            ),
            child: const Text(
              'Update',
              style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700),
            ),
          ),
          const SizedBox(width: 4),
          IconButton(
            icon: const Icon(Icons.close, color: Colors.white70, size: 16),
            padding: EdgeInsets.zero,
            constraints: const BoxConstraints(),
            onPressed: () => setState(() => _dismissed = true),
          ),
        ],
      ),
    );
  }
}
