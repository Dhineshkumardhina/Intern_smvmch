# Phase 29: InternPulse iOS Audit, Hardening & Readiness Report

**Final Result:** `BLOCKED` (for macOS/Xcode compilation, Simulator/Physical-Device runtime, Archive & TestFlight — local host is Windows with no macOS, Xcode, CocoaPods, Apple Developer Team signing, `GoogleService-Info.plist`, or physical iPhone hardware). All static iOS configuration, entitlements, `Info.plist`, `AppDelegate.swift`, and Dart iOS platform integrations have been audited and hardened.

---

## 1. iOS Configuration & Project Audit
- **Bundle Identifier:** `com.smvec.internpulse` (consistent across Debug & Release in `ios/Runner.xcodeproj/project.pbxproj`).
- **Deployment Target:** `IPHONEOS_DEPLOYMENT_TARGET = 13.0` (matches `ios/Podfile` `platform :ios, '13.0'`).
- **Deep Link URL Scheme:** `io.supabase.internpulse` configured in `ios/Runner/Info.plist`.
- **Entitlements (`ios/Runner/Runner.entitlements`):** Was **missing**. Created `Runner.entitlements` with `aps-environment = development` and wired `CODE_SIGN_ENTITLEMENTS = Runner/Runner.entitlements` into `project.pbxproj` (note: switch/override `aps-environment` to `production` when archiving with an App Store / TestFlight distribution profile).
- **Firebase (`GoogleService-Info.plist`):** **Missing** from `ios/Runner/`. Required for real APNs/FCM push delivery on iOS devices; `PushNotificationService` catches initialization errors gracefully in unprovisioned environments.
- **AppDelegate (`ios/Runner/AppDelegate.swift`):** Updated to set `UNUserNotificationCenter.current().delegate = self` (iOS 10+ foreground notification presentation & APNs delegate routing) and `application.setMinimumBackgroundFetchInterval(UIApplication.backgroundFetchIntervalMinimum)`.

---

## 2. Location Permissions & Background Execution
- **Info.plist Purpose Strings:** Verified `NSLocationWhenInUseUsageDescription`, `NSLocationAlwaysAndWhenInUseUsageDescription`, `NSLocationAlwaysUsageDescription`, and `NSLocationTemporaryUsageDescriptionDictionary` (`InternPulsePreciseAccuracy`).
- **iOS 14+ Precise Location:** Updated `lib/core/geolocation/mobile_location_service.dart` to query `Geolocator.getLocationAccuracy()` and call `Geolocator.requestTemporaryFullAccuracy(purposeKey: 'InternPulsePreciseAccuracy')` when `LocationAccuracyStatus.reduced` is detected.
- **Background Modes & Workmanager:** `UIBackgroundModes` includes `location`, `fetch`, and `remote-notification`. Added `BGTaskSchedulerPermittedIdentifiers` (`in.ac.smvec.internpulse.geofence_check`, `in.ac.smvec.internpulse.window_sync`) to `Info.plist` for iOS 13+ background task scheduling.
- **OS Restrictions:** iOS does not guarantee continuous background execution when suspended or force-quit by the user; `MobileLocationService` and `MobileWorkmanagerService` treat OS restrictions, permission denial (`PERMISSION_DENIED`), disabled GPS (`GPS_DISABLED`), reduced accuracy (`LOW_ACCURACY`), and offline state (`NETWORK_UNAVAILABLE`) non-punitively (never `OUTSIDE_GEOFENCE`).

---

## 3. Push Notifications (APNs & FCM)
- `lib/core/network/push_notification_service.dart` requests iOS notification permissions (`alert`, `badge`, `sound`), checks `getAPNSToken()` on `TargetPlatform.iOS` before `getToken()`, listens to `onTokenRefresh`, handles foreground `FirebaseMessaging.onMessage`, and registers `firebaseMessagingBackgroundHandler`.
- **Blocked Runtime Validations:** Real APNs device token registration, foreground/background push delivery on iOS, and token refresh cannot be verified without `GoogleService-Info.plist`, an Apple Developer APNs `.p8` key, and physical iPhone hardware (iOS Simulator does not receive remote APNs pushes from Firebase without physical device / Apple Push environment).

---

## 4. Student Features & Security
- **Student Feature Parity:** Shared Flutter/Riverpod codebase (`lib/features/student/`) provides identical check-in/check-out, attendance history, SMVMCH permanent geofence verification, and consent workflows across Android and iOS.
- **Security & Privacy:** Supabase session persistence uses platform-backed storage via `supabase_flutter`; informed consent is enforced by `AntiSurveillanceGuard`; location purpose strings are explicitly disclosed in `Info.plist`.

---

## 5. Build & TestFlight Validation Status
| Validation Item | Status | Blocker |
| :--- | :--- | :--- |
| iOS Simulator Build (`flutter build ios --simulator`) | **BLOCKED** | Requires macOS + Xcode + CocoaPods |
| Physical-Device Build | **BLOCKED** | Requires macOS + Xcode + Apple `DEVELOPMENT_TEAM` + provisioning profile + iPhone |
| Release Build & Archive (`.xcarchive`) | **BLOCKED** | Requires macOS + Xcode + Distribution signing + `GoogleService-Info.plist` |
| TestFlight Upload | **BLOCKED** | Requires App Store Connect credentials & signed archive |
| CI Workflow (`ios-checks` on `macos-latest`) | **CONFIGURED** | Added to `.github/workflows/flutter-ci.yml` (`flutter build ios --no-codesign --debug`) |
