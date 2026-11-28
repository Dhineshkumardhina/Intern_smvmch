# Phase 39: College-Wide Rollout Plan & Readiness Status

**Rollout Execution Status:** **`HALTED / NOT EXECUTED`**  
**Reason:** Institutional authorization and **`PRODUCTION GO`** (Phase 35 & Phase 38) have **not** been granted.

> **Governance Notice:** Zero HOD, mentor, or student accounts have been onboarded; no Android/iOS store or enterprise distribution has been published; no production web instance has been activated; and **complete rollout is NOT claimed**.

---

## 1. Actual Adoption & Rollout Metrics
| Metric | Actual Value |
| :--- | :--- |
| **HOD Accounts Onboarded** | `0` (Pending Institutional Authorization) |
| **Mentor Accounts Onboarded** | `0` (Pending Institutional Authorization) |
| **Student Accounts Onboarded** | `0` (Pending Institutional Authorization) |
| **Android Distribution Published** | `No` (Blocked on REM-01 release signing & CI) |
| **iOS Distribution Published** | `No` (Blocked on Phase 29 macOS/Xcode/Apple signing) |
| **Production Web Activated** | `No` (Blocked on Phase 38 `NO-GO`) |
| **Permanent Free-Use Policy** | **Maintained** (₹0 student/institutional usage; `UNIV_ENTERPRISE` grandfathered) |

---

## 2. Staged Rollout Runbook (Ready Once `PRODUCTION GO` Is Issued)
1. **Wave 1 — Institutional & HOD Provisioning:** Activate production web (`docker-compose.prod.yml`), verify `loc-smvmch-permanent-001` (`11.9213856, 79.6282350`), and provision authorized HOD accounts.
2. **Wave 2 — Mentor Onboarding:** Onboard department mentors via HOD-approved roster and verify notification channels.
3. **Wave 3 — Student Onboarding & Mobile Distribution:** Publish signed Android `.aab`/`.apk` and signed iOS TestFlight/App Store build; onboard authorized student cohorts with informed/parental consent.
4. **Live Monitoring & Support:** Monitor attendance verification, push delivery (`SENT`/`DELIVERED`/`FAILED`/`RETRIED`/`EXPIRED`), `/healthz`/`/livez`, and `structuredLogger` error rates; maintain non-punitive GPS/network policy.
5. **Rollback Capability:** Revert web container to prior image tag, disable rollout wave via tenant/feature controls, and execute `scripts/restore_database.sh` / `.ps1` if database rollback is required.
