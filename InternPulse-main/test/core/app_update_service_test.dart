import 'package:flutter_test/flutter_test.dart';
import 'package:internpulse/core/update/app_update_service.dart';

void main() {
  group('AppUpdateService', () {
    test('detects newer semantic versions accurately', () {
      expect(AppUpdateService.isNewerVersion('v1.0.1', '1.0.0'), isTrue);
      expect(AppUpdateService.isNewerVersion('1.10.0', '1.2.0'), isTrue);
      expect(AppUpdateService.isNewerVersion('V2.0.0+12', '1.9.9'), isTrue);
      expect(AppUpdateService.isNewerVersion('v1.0.0', '1.0.0'), isFalse);
      expect(AppUpdateService.isNewerVersion('0.9.9', '1.0.0'), isFalse);
    });

    test('prefers universal APK asset over ABI-split APKs', () {
      final info = AppUpdateService.parseReleaseResponse(
        {
          'tag_name': 'v1.0.2',
          'name': 'InternPulse v1.0.2',
          'body': 'Geofence and mobile update improvements.',
          'html_url':
              'https://github.com/Dhineshkumardhina/Intern_smvmch/releases/tag/v1.0.2',
          'assets': [
            {
              'name': 'InternPulse-v1.0.2-armeabi-v7a.apk',
              'browser_download_url': 'https://example.com/armeabi-v7a.apk',
            },
            {
              'name': 'InternPulse-v1.0.2-arm64-v8a.apk',
              'browser_download_url': 'https://example.com/arm64-v8a.apk',
            },
            {
              'name': 'InternPulse-v1.0.2.apk',
              'browser_download_url': 'https://example.com/universal.apk',
            },
          ],
        },
        installedVersion: '1.0.0',
      );

      expect(info, isNotNull);
      expect(info!.latestVersion, '1.0.2');
      expect(info.isDirectApk, isTrue);
      expect(info.downloadUrl, 'https://example.com/universal.apk');
      expect(info.releaseNotes, 'Geofence and mobile update improvements.');
    });

    test('falls back to html_url when release has no APK asset', () {
      final info = AppUpdateService.parseReleaseResponse(
        {
          'tag_name': 'v1.1.0',
          'html_url':
              'https://github.com/Dhineshkumardhina/Intern_smvmch/releases/tag/v1.1.0',
          'assets': [],
        },
        installedVersion: '1.0.0',
      );

      expect(info, isNotNull);
      expect(info!.isDirectApk, isFalse);
      expect(
        info.downloadUrl,
        'https://github.com/Dhineshkumardhina/Intern_smvmch/releases/tag/v1.1.0',
      );
    });

    test('ignores draft, prerelease, or older releases', () {
      expect(
        AppUpdateService.parseReleaseResponse(
          {'tag_name': 'v2.0.0', 'draft': true},
          installedVersion: '1.0.0',
        ),
        isNull,
      );
      expect(
        AppUpdateService.parseReleaseResponse(
          {'tag_name': 'v2.0.0-beta.1', 'prerelease': true},
          installedVersion: '1.0.0',
        ),
        isNull,
      );
      expect(
        AppUpdateService.parseReleaseResponse(
          {'tag_name': 'v1.0.0'},
          installedVersion: '1.0.0',
        ),
        isNull,
      );
    });
  });
}
