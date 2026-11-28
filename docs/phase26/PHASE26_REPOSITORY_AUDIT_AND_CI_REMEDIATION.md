# Phase 26: Repository Audit, CI Failure Investigation & Remediation

## 1. Baseline
- **Repository:** `https://github.com/Dhineshkumardhina/Intern_smvmch.git`
- **Branch:** `main` (up to date with `origin/main`)
- **Baseline Commit:** `46e024df9ae18a4ebab81a4b5b73b85236d37088` (`46e024d` — *Cleanup: remove obsolete lockfile, empty backup directory, and outdated phase documentation/migrations*)
- **Pre-existing Local Working Tree State:**
  - Modified: `InternPulse-main/package.json` (`test` script updated to `tsx scripts/setup-tests.ts && vitest run`)
  - Untracked: `InternPulse-main/scripts/setup-tests.ts` (contained literal `\n` escape sequences instead of newlines)

## 2. Repository & Architecture Audit
- **Frontend (React + TypeScript + Vite):** Located in `InternPulse-main/src/`. TypeScript compilation (`tsc --noEmit`), Vite production bundle (`vite build`), and 37 Vitest test suites (737 tests) are present and passing.
- **Backend (Supabase PostgreSQL + PostGIS + RLS):** Located in `supabase/migrations/` (28 sequential SQL migrations through `20261106000028_smvmch_permanent_immutable_geofence.sql`). No Express server source files exist in `src/`; Supabase is the sole backend.
- **Flutter Mobile App:** Located in `InternPulse-main/lib/` and `InternPulse-main/test/` (12 Dart test files).
- **Android:** `InternPulse-main/android/` contains `build.gradle`, `app/build.gradle`, `gradlew`, `gradlew.bat`, and `GeolocationForegroundService.kt`. Note: `release` buildType currently uses `signingConfigs.debug` until a production keystore is configured.
- **iOS:** `InternPulse-main/ios/` contains `Podfile`, `Runner.xcodeproj`, `Runner.xcworkspace`, `AppDelegate.swift`, and `Info.plist`.
- **Duplicate / Obsolete Findings:**
  - `InternPulse-main/package.json` listed `"vite": "^6.2.3"` in both `dependencies` and `devDependencies` (removed from `dependencies`).
  - `express`, `@types/express`, and `@google/genai` in `InternPulse-main/package.json` are unused by `src/` (documented; retained to avoid breaking external scripts).
  - `InternPulse-main/scripts/setup-tests.ts` had literal `\n` characters preventing `dotenv.config({ path: ".env.test" })` from executing (fixed to valid multi-line TypeScript).
  - `npm audit` reported `0` vulnerabilities.

## 3. CI Failure Investigation (GitHub Actions)
- **Failing Run:** `45628488135` (`Flutter CI/CD Validation`, commit `46e024df9ae18a4ebab81a4b5b73b85236d37088`)
- **Failing Job:** `Native Flutter Static Analysis & Automated Testing` (`139254979680`), step `Run Native Unit & Integration Tests (flutter test)`. Downstream `Android Debug APK Compilation` (`139255900230`) was skipped.
- **Exact Compiler / Test Errors Observed:**
  1. `lib/core/geolocation/mobile_location_service.dart:374:12`:
     `Error: The method 'evaluateGeofenceReading' isn't defined for the type 'MobileLocationService'.`
     `evaluateSMVMCHGeofence` called a non-existent `evaluateGeofenceReading` method instead of `evaluateVerification`. Additionally, `consentTimestamp` was not accepted or forwarded by `evaluateSMVMCHGeofence`.
  2. `test/geolocation/real_gps_geofence_test.dart:26:37`:
     `Error: Cannot invoke a non-'const' constructor where a const expression is expected.`
     `const simulated = DeviceLocationReading(..., timestamp: null ?? DateTime.fromMillisecondsSinceEpoch(1772600000000), ...)` failed because `DateTime.fromMillisecondsSinceEpoch` is not a `const` constructor.
  3. Because both `test/geolocation/geolocation_verification_test.dart` and `test/geolocation/real_gps_geofence_test.dart` import `mobile_location_service.dart`, `flutter test` failed to load both suites (`00:05 +18 -2`).
- **Determinism:** 100% deterministic compile-time errors.
- **CI Workflow Gap:** `flutter analyze` in `.github/workflows/flutter-ci.yml` previously used `|| true` and never exited non-zero on errors; frontend, backend, and iOS checks were absent.

## 4. Root Cause Fixes Applied
1. `InternPulse-main/lib/core/geolocation/mobile_location_service.dart`: Updated `evaluateSMVMCHGeofence` to call `evaluateVerification` and accept/forward optional `consentTimestamp` and `maxAccuracyThreshold`.
2. `InternPulse-main/test/geolocation/real_gps_geofence_test.dart`: Changed `const simulated` to `final simulated` with `DateTime.fromMillisecondsSinceEpoch(1772600000000)`, and added test case 10 covering `evaluateSMVMCHGeofence`.
3. `InternPulse-main/scripts/setup-tests.ts`: Replaced literal `\n` escapes with proper newlines.
4. `InternPulse-main/package.json`: Removed duplicate `"vite": "^6.2.3"` from `dependencies`.
5. `.github/workflows/flutter-ci.yml`: Added `frontend-checks`, `backend-checks`, hardened `validate` (strict `set -o pipefail` and non-zero exit on `flutter analyze` / `flutter test` failures), gated `build-android-debug` on `[frontend-checks, backend-checks, validate]`, and added `ios-checks` on `macos-latest`.

## 5. Remaining Local Environment Blockers
- Flutter SDK, Dart SDK, Android SDK, and macOS/Xcode are not installed on this local Windows workstation; therefore, `flutter analyze`, `flutter test`, `flutter build apk --debug`, `flutter build apk --release`, and `flutter build ios --no-codesign --debug` must be executed on GitHub Actions runners (Ubuntu + macOS) after push.
