import 'dart:convert';
import 'dart:io';
import 'package:flutter/material.dart';
import '../theme/color_schemes.dart';

class AppUpdateInfo {
  final String latestVersion;
  final String releaseNotes;
  final String downloadUrl;

  const AppUpdateInfo({
    required this.latestVersion,
    required this.releaseNotes,
    required this.downloadUrl,
  });
}

class AppUpdateService {
  AppUpdateService._();

  /// Must match `version` in pubspec.yaml (without +buildNumber)
  static const String currentVersion = '1.0.0';
  static const String _latestReleaseApi =
      'https://api.github.com/repos/Dhineshkumardhina/Intern_smvmch/releases/latest';

  static bool _hasCheckedThisSession = false;

  static Future<AppUpdateInfo?> checkForUpdate() async {
    try {
      final client = HttpClient()
        ..connectionTimeout = const Duration(seconds: 5);
      final req = await client.getUrl(Uri.parse(_latestReleaseApi));
      req.headers.set('Accept', 'application/vnd.github+json');
      req.headers.set('User-Agent', 'InternPulse-Mobile');
      final res = await req.close();

      if (res.statusCode != 200) return null;

      final body = await res.transform(utf8.decoder).join();
      final json = jsonDecode(body) as Map<String, dynamic>;
      final rawTag = (json['tag_name'] as String? ?? '').trim();
      final latestVersion = rawTag.startsWith('v') || rawTag.startsWith('V')
          ? rawTag.substring(1)
          : rawTag;

      if (latestVersion.isEmpty ||
          !_isNewerVersion(latestVersion, currentVersion)) {
        return null;
      }

      String downloadUrl = json['html_url'] as String? ??
          'https://github.com/Dhineshkumardhina/Intern_smvmch/releases/latest';
      final assets = json['assets'] as List<dynamic>? ?? [];
      for (final asset in assets) {
        if (asset is Map<String, dynamic>) {
          final name = (asset['name'] as String? ?? '').toLowerCase();
          if (name.endsWith('.apk')) {
            downloadUrl =
                asset['browser_download_url'] as String? ?? downloadUrl;
            break;
          }
        }
      }

      return AppUpdateInfo(
        latestVersion: latestVersion,
        releaseNotes: (json['body'] as String? ??
                'A new version of InternPulse is available.')
            .trim(),
        downloadUrl: downloadUrl,
      );
    } catch (e) {
      debugPrint('[AppUpdateService] Update check note: $e');
      return null;
    }
  }

  static bool _isNewerVersion(String latest, String current) {
    final latestParts =
        latest.split('.').map((e) => int.tryParse(e) ?? 0).toList();
    final currentParts =
        current.split('.').map((e) => int.tryParse(e) ?? 0).toList();
    final maxLen = latestParts.length > currentParts.length
        ? latestParts.length
        : currentParts.length;
    for (int i = 0; i < maxLen; i++) {
      final l = i < latestParts.length ? latestParts[i] : 0;
      final c = i < currentParts.length ? currentParts[i] : 0;
      if (l > c) return true;
      if (l < c) return false;
    }
    return false;
  }

  static Future<void> showUpdateDialogIfAvailable(BuildContext context) async {
    if (_hasCheckedThisSession) return;
    _hasCheckedThisSession = true;

    final info = await checkForUpdate();
    if (info == null || !context.mounted) return;

    showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Row(
          children: [
            const Icon(Icons.system_update_rounded, color: PulseColors.primary),
            const SizedBox(width: 8),
            Text('Update Available (v${info.latestVersion})'),
          ],
        ),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'A new version of InternPulse is available (current: v$currentVersion).',
              style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
            ),
            const SizedBox(height: 8),
            Text(
              info.releaseNotes,
              maxLines: 5,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                  fontSize: 12, color: PulseColors.onSurfaceVariant),
            ),
            const SizedBox(height: 12),
            SelectableText(
              'Download: ${info.downloadUrl}',
              style: const TextStyle(fontSize: 11, color: PulseColors.primary),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Later'),
          ),
        ],
      ),
    );
  }
}
