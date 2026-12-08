import 'dart:convert';
import 'dart:io';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';
import '../theme/color_schemes.dart';

/// Metadata describing an available mobile application release.
class AppUpdateInfo {
  final String latestVersion;
  final String releaseTitle;
  final String releaseNotes;
  final String downloadUrl;
  final String releasePageUrl;
  final bool isDirectApk;

  const AppUpdateInfo({
    required this.latestVersion,
    required this.releaseTitle,
    required this.releaseNotes,
    required this.downloadUrl,
    required this.releasePageUrl,
    required this.isDirectApk,
  });
}

/// Checks GitHub Releases for newer InternPulse versions and opens the
/// published APK or release page on the user's mobile device.
class AppUpdateService {
  AppUpdateService._();

  /// Installed app version matching `pubspec.yaml` (`1.0.0+1`) unless
  /// overridden at build time with `--dart-define=INTERNPULSE_APP_VERSION=x.y.z`.
  static const String currentVersion = String.fromEnvironment(
    'INTERNPULSE_APP_VERSION',
    defaultValue: '1.0.0',
  );

  static const String defaultReleasePageUrl =
      'https://github.com/Dhineshkumardhina/Intern_smvmch/releases/latest';
  static const String _latestReleaseApi =
      'https://api.github.com/repos/Dhineshkumardhina/Intern_smvmch/releases/latest';

  static bool _hasShownDialogThisSession = false;
  static bool _hasFetched = false;
  static AppUpdateInfo? _cachedUpdate;
  static Future<AppUpdateInfo?>? _inFlightCheck;

  /// Parses a GitHub Releases `/latest` JSON payload into [AppUpdateInfo] when
  /// the remote release is strictly newer than [installedVersion].
  @visibleForTesting
  static AppUpdateInfo? parseReleaseResponse(
    Map<String, dynamic> json, {
    String installedVersion = currentVersion,
  }) {
    if (json['draft'] == true || json['prerelease'] == true) {
      return null;
    }

    final rawTag = (json['tag_name'] as String? ?? '').trim();
    final latestVersion = normalizeVersion(rawTag);
    if (latestVersion.isEmpty ||
        !isNewerVersion(latestVersion, installedVersion)) {
      return null;
    }

    final releasePageUrl =
        (json['html_url'] as String?)?.trim().isNotEmpty == true
            ? (json['html_url'] as String).trim()
            : defaultReleasePageUrl;

    String downloadUrl = releasePageUrl;
    bool isDirectApk = false;
    final apkUrls = <String>[];

    final assets = json['assets'] as List<dynamic>? ?? const [];
    for (final asset in assets) {
      if (asset is Map<String, dynamic>) {
        final name = (asset['name'] as String? ?? '').toLowerCase();
        final url = (asset['browser_download_url'] as String? ?? '').trim();
        if (name.endsWith('.apk') && url.isNotEmpty) {
          apkUrls.add(url);
        }
      }
    }

    if (apkUrls.isNotEmpty) {
      isDirectApk = true;
      downloadUrl = apkUrls.firstWhere(
        (u) {
          final lower = u.toLowerCase();
          return !lower.contains('armeabi') &&
              !lower.contains('x86_64') &&
              !lower.contains('arm64');
        },
        orElse: () => apkUrls.firstWhere(
          (u) => u.toLowerCase().contains('arm64'),
          orElse: () => apkUrls.first,
        ),
      );
    }

    final rawTitle = (json['name'] as String? ?? '').trim();
    final rawNotes = (json['body'] as String? ?? '').trim();

    return AppUpdateInfo(
      latestVersion: latestVersion,
      releaseTitle:
          rawTitle.isNotEmpty ? rawTitle : 'InternPulse v$latestVersion',
      releaseNotes: rawNotes.isNotEmpty
          ? rawNotes
          : 'A new version of InternPulse is available with fixes and improvements.',
      downloadUrl: downloadUrl,
      releasePageUrl: releasePageUrl,
      isDirectApk: isDirectApk,
    );
  }

  /// Normalizes version tags (`v1.2.3+4` -> `1.2.3`) for comparison.
  @visibleForTesting
  static String normalizeVersion(String raw) {
    return raw
        .trim()
        .replaceFirst(RegExp(r'^[vV]'), '')
        .split('+')
        .first
        .split('-')
        .first
        .trim();
  }

  /// Returns true when [latest] is strictly newer than [current] using semver parts.
  @visibleForTesting
  static bool isNewerVersion(String latest, String current) {
    final latestParts = normalizeVersion(latest)
        .split('.')
        .map((e) => int.tryParse(e) ?? 0)
        .toList();
    final currentParts = normalizeVersion(current)
        .split('.')
        .map((e) => int.tryParse(e) ?? 0)
        .toList();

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

  /// Fetches the latest published release, deduplicating concurrent calls
  /// unless [forceRefresh] is true.
  static Future<AppUpdateInfo?> checkForUpdate({
    bool forceRefresh = false,
  }) async {
    // Apple App Store guidelines prohibit external APK/binary self-updates on iOS;
    // iOS updates are delivered exclusively via TestFlight and the App Store.
    if (kIsWeb || Platform.isIOS) return null;
    if (!forceRefresh && _hasFetched) {
      return _cachedUpdate;
    }
    if (!forceRefresh && _inFlightCheck != null) {
      return _inFlightCheck;
    }

    final future = _fetchLatestRelease();
    _inFlightCheck = future;
    try {
      final result = await future;
      _cachedUpdate = result;
      _hasFetched = true;
      return result;
    } finally {
      _inFlightCheck = null;
    }
  }

  static Future<AppUpdateInfo?> _fetchLatestRelease() async {
    HttpClient? client;
    try {
      client = HttpClient()..connectionTimeout = const Duration(seconds: 6);
      final req = await client.getUrl(Uri.parse(_latestReleaseApi));
      req.headers.set('Accept', 'application/vnd.github+json');
      req.headers.set('User-Agent', 'InternPulse-Mobile');
      final res = await req.close().timeout(const Duration(seconds: 8));

      if (res.statusCode != 200) return null;

      final body = await res.transform(utf8.decoder).join();
      final decoded = jsonDecode(body);
      if (decoded is! Map<String, dynamic>) return null;
      return parseReleaseResponse(decoded);
    } catch (e) {
      debugPrint('[AppUpdateService] Update check note: $e');
      return null;
    } finally {
      client?.close();
    }
  }

  /// Opens the release APK or GitHub release page externally, falling back
  /// cleanly to copying the link to the clipboard if launch fails.
  static Future<void> launchUpdateDownload(
    BuildContext context,
    AppUpdateInfo info,
  ) async {
    final uri = Uri.tryParse(info.downloadUrl);
    bool launched = false;
    if (uri != null) {
      try {
        launched = await launchUrl(uri, mode: LaunchMode.externalApplication);
      } catch (e) {
        debugPrint('[AppUpdateService] External launch note: $e');
      }
    }

    if (!launched) {
      await Clipboard.setData(ClipboardData(text: info.downloadUrl));
      if (!context.mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Download link copied: ${info.downloadUrl}'),
          backgroundColor: PulseColors.primary,
        ),
      );
    }
  }

  /// Shows an interactive update dialog when a newer release exists.
  static Future<void> showUpdateDialogIfAvailable(
    BuildContext context, {
    bool forceRefresh = false,
    bool showUpToDateMessage = false,
  }) async {
    if (!kIsWeb && Platform.isIOS) return;
    if (!forceRefresh && _hasShownDialogThisSession) return;
    if (!forceRefresh) {
      _hasShownDialogThisSession = true;
    }

    final info = await checkForUpdate(forceRefresh: forceRefresh);
    if (!context.mounted) return;

    if (info == null) {
      if (showUpToDateMessage) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('InternPulse v$currentVersion is up to date.'),
          ),
        );
      }
      return;
    }

    showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Row(
          children: [
            const Icon(Icons.system_update_rounded, color: PulseColors.primary),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                'Update Available (v${info.latestVersion})',
                style: const TextStyle(fontSize: 17),
              ),
            ),
          ],
        ),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Installed: v$currentVersion -> Latest: v${info.latestVersion}',
              style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
            ),
            const SizedBox(height: 8),
            ConstrainedBox(
              constraints: const BoxConstraints(maxHeight: 160),
              child: SingleChildScrollView(
                child: Text(
                  info.releaseNotes,
                  style: const TextStyle(
                    fontSize: 12,
                    color: PulseColors.onSurfaceVariant,
                  ),
                ),
              ),
            ),
            const SizedBox(height: 12),
            Text(
              info.isDirectApk
                  ? 'Tap "Download APK" to install the latest release package.'
                  : 'Tap "Open Release" to view and download the latest build.',
              style: const TextStyle(
                fontSize: 11,
                color: PulseColors.primary,
                fontWeight: FontWeight.w500,
              ),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Later'),
          ),
          FilledButton.icon(
            onPressed: () async {
              Navigator.pop(ctx);
              await launchUpdateDownload(context, info);
            },
            icon: const Icon(Icons.download_rounded, size: 18),
            label: Text(info.isDirectApk ? 'Download APK' : 'Open Release'),
          ),
        ],
      ),
    );
  }
}
