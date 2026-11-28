# Phase 32: External VAPT Readiness Checklist & Remediation Register

> **Disclaimer:** This register prepares InternPulse for an independent third-party Vulnerability Assessment and Penetration Testing (VAPT) engagement. External VAPT certification has **not** been performed or claimed.

---

## 1. Remediation Register (Internal Findings)
| ID | Severity | Component | Finding | Status | Target / Action |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **REM-01** | **High** | `InternPulse-main/android/app/build.gradle` | `buildTypes.release` uses `signingConfig signingConfigs.debug` and `minifyEnabled false` | **Open (Pre-Release)** | Configure production keystore via `key.properties` and enable R8 (`minifyEnabled true`, `shrinkResources true`). |
| **REM-02** | **Medium** | `InternPulse-main/android/app/src/main/AndroidManifest.xml` | `android:allowBackup` was not explicitly disabled | **Fixed (Phase 32)** | Set `android:allowBackup="false"` on `<application>`. |
| **REM-03** | **Medium** | `InternPulse-main/ios/Runner/` | Missing `GoogleService-Info.plist` & Apple Release provisioning | **Open (Blocked on Apple Env)** | Add `GoogleService-Info.plist`, set `aps-environment=production` for Release, and archive on macOS/Xcode. |
| **REM-04** | **Low** | `InternPulse-main/lib/core/config/supabase_config.dart` | Public anon key `defaultValue` compiled into Dart config | **Accepted / Mitigated** | Public anon key is RLS-scoped; pass `--dart-define` in CI/CD release builds. |

---

## 2. External VAPT Checklist
- [ ] **Web & API Penetration Test:** OWASP ASVS L2 verification against staging deployment (auth, JWT, CORS, CSP headers in `nginx.conf`, rate limiting).
- [ ] **Supabase RLS & PostgREST Direct-API Fuzzing:** Attempt direct REST/RPC calls as `anon`, `student`, `mentor`, and cross-tenant `hod` against `internship_locations`, `attendance_sessions`, `location_change_history`, and `profiles`.
- [ ] **Mobile Binary Analysis (MobSF):** Static & dynamic analysis of release-signed Android `.aab`/`.apk` and iOS `.ipa` (certificate pinning, local storage, exported components, debuggable flags).
- [ ] **Push & Background Telemetry Privacy Review:** Intercept FCM/APNs payloads to confirm zero raw GPS coordinates or PII leakage.
- [ ] **Third-Party VAPT Sign-Off:** Obtain signed attestation report from an accredited external security assessor before production launch.
