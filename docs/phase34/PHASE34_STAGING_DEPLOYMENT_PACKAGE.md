# Phase 34: Staging Environment Preparation & Deployment Package

**Provisioning Status:** **STOPPED BEFORE PROVISIONING** (No approved staging server, hosting account, or live staging Supabase credentials were supplied; per policy, no server or paid service was purchased or subscribed to).

---

## 1. Environment Separation
| Layer | Development | Staging | Production |
| :--- | :--- | :--- | :--- |
| **Web Env** | `.env` (`VITE_APP_ENV=development`) | `.env.staging.example` (`VITE_APP_ENV=staging`) | `.env.production.example` (`VITE_APP_ENV=production`) |
| **Container** | `vite --port=3000` | `docker-compose.staging.yml` (`internpulse_web_staging`) | `docker-compose.prod.yml` (`internpulse_web`) |
| **Mobile (Flutter)** | `--dart-define=APP_ENV=development` | `--dart-define=APP_ENV=staging` | `--dart-define=APP_ENV=production` |
| **Database** | Local / Dev Supabase | Isolated Staging Supabase (`postgres_staging`) | Production Supabase (never shared with staging) |

---

## 2. Deployment Package Ready for Approved Host
- **Web Staging Compose:** `docker-compose.staging.yml` (builds `InternPulse-main/Dockerfile` with `nginx.conf`).
- **Security Headers & HTTPS:** `InternPulse-main/nginx.conf` enforces `Strict-Transport-Security`, `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, and hidden-file denial.
- **Health Endpoints:** `/healthz` (JSON) and `/livez` (`200 OK`) configured in `nginx.conf` + Docker `HEALTHCHECK`.
- **Mobile Staging Config:** `InternPulse-main/lib/core/config/app_environment.dart` separates `development`, `staging`, and `production` via `--dart-define`.
- **Database Migrations:** 29 sequential SQL migrations in `supabase/migrations/` (`20261105000001` through `20261128000029`) ready to apply against the authorized staging Supabase instance.

---

## 3. Backup, Restore & Monitoring Verification
- **Backup & Restore Scripts:** `scripts/backup_database.sh`, `scripts/backup_database.ps1`, `scripts/restore_database.sh`, `scripts/restore_database.ps1` (AES-256-CBC encrypted backups; shell syntax verified in CI).
- **Automated Verification Evidence:** Executed `backupRestoreDrill.test.ts` and `monitoringHealthCheckPhase20g.test.ts`.
