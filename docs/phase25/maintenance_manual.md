# INTERNPULSE — PHASE 25
# PRODUCTION INFRASTRUCTURE & DATABASE MAINTENANCE MANUAL

**Project:** InternPulse — Real-Time Internship Verification & Geofence Attendance Platform  
**Target Institution:** Sri Manakula Vinayagar Engineering College (SMVEC), Puducherry  
**Date:** November 2026  
**Audience:** Campus IT Administrators, Database Administrators (DBAs) & DevOps Engineers  

---

## 1. Executive Summary

This manual defines routine preventive maintenance, database optimization, security patching, and health monitoring procedures for the InternPulse production infrastructure.

---

## 2. Automated Encrypted Backup Schedule

In accordance with institutional business continuity standards, backups execute on a daily automated schedule:

```mermaid
flowchart LR
    A[Daily Cron at 02:00 AM IST] --> B[pg_dump Ingests PostgreSQL Database]
    B --> C[OpenSSL Encrypts via AES-256-CBC with PBKDF2 Salt]
    C --> D[Store in /var/backups/internpulse/backup_DATE.sql.enc]
    D --> E[Purge Archives Older than 30 Days]
```

### Crontab Entry on Production Host:
```cron
# Daily Automated Encrypted Backup (02:00 AM IST)
0 2 * * * /opt/internpulse/scripts/daily_backup.sh >> /var/log/internpulse_backup.log 2>&1
```

---

## 3. Database Maintenance & PostGIS Optimization

Execute the following maintenance commands monthly or during academic term breaks:

### 3.1 PostgreSQL Vacuum & Statistics Update
```bash
# Connect to PostgreSQL host
psql -U postgres -d postgres -c "VACUUM (VERBOSE, ANALYZE);"
```

### 3.2 Reindexing Spatial GiST Indices
```bash
psql -U postgres -d postgres -c "REINDEX TABLE locations;"
psql -U postgres -d postgres -c "REINDEX TABLE attendance_records;"
```

### 3.3 Verifying 30-Day Automated GPS Purge Job
Ensure that the daily retention worker has executed and cleaned coordinates older than 30 days:
```bash
psql -U postgres -d postgres -c "
SELECT COUNT(*) AS unpurged_stale_records 
FROM attendance_records 
WHERE session_date < (CURRENT_DATE - INTERVAL '30 days') 
  AND latitude IS NOT NULL;
"
```
*Expected Output:* `unpurged_stale_records = 0`.

---

## 4. Container & Operating System Patching Process

1. **Host OS Updates:**
   ```bash
   sudo apt update && sudo apt upgrade -y
   ```
2. **Container Image Refresh (Nginx & Node Alpine):**
   ```bash
   cd /opt/internpulse
   docker compose -f docker-compose.prod.yml pull
   docker compose -f docker-compose.prod.yml build --no-cache
   docker compose -f docker-compose.prod.yml up -d
   ```
3. **Verify Container Health:**
   ```bash
   curl -I http://127.0.0.1:8080/livez
   ```
   *Expected Response:* `HTTP/1.1 200 OK`.

---
**Manual Approved By:**  
*Chief Systems Administrator — Phase 25 Implementation Team*
