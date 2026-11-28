# Phase 36: 50-Student Pilot — Hard Gate Halted (`BLOCKED`)

**Pilot Status:** **HALTED / NOT STARTED**  
**Reason:** **Phase 35 Hard Gate Not Met** (Phase 35 Final Decision = **`NO-GO`**).

Per Phase 36 governance:
> *"HARD GATE: Do not proceed without Phase 35 GO approval."*

---

## 1. Pilot Participation & Evidence
- **Authorized Participants Onboarded:** `0` (0 BME, 0 Clinical) — halted prior to onboarding.
- **Fabricated Telemetry / Feedback / Incidents:** None.

---

## 2. Prerequisites Required to Lift the Hard Gate
1. Resolve Phase 30 TypeScript & integration test failures (`tsc --noEmit` -> `EXIT=0`) and `phase31NotificationAndScheduler.test.ts` failure.
2. Complete Flutter CI (`flutter analyze`, `flutter test`, Android debug/release build with production keystore + R8 per REM-01) and macOS/Xcode iOS build & physical-device validation (with `GoogleService-Info.plist` and Apple Release provisioning per REM-03).
3. Provision and verify the authorized staging environment (Phase 34 deployment package + live migrations + health/backup verification).
4. Complete external VAPT assessment (Phase 32 checklist).
5. Obtain signed institutional approvals (HOD, Institutional Dean/Director, Data Privacy/Security Officer) and Phase 35 **`GO`** decision.
