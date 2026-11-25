# INTERNPULSE — PHASE 25
# DISASTER RECOVERY & BUSINESS CONTINUITY MANUAL

**Project:** InternPulse — Real-Time Internship Verification & Geofence Attendance Platform  
**Target Institution:** Sri Manakula Vinayagar Engineering College (SMVEC), Puducherry  
**Date:** November 2026  
**Audience:** Campus IT Administrators, Disaster Recovery Coordinators & DevOps Team  

---

## 1. Disaster Recovery Objectives (RTO & RPO)

- **Recovery Point Objective (RPO):** Maximum **24 Hours** (guaranteed by daily 02:00 AM automated encrypted backups).
- **Recovery Time Objective (RTO):** Maximum **2 Hours** (complete database and container restoration to operational state).

---

## 2. Emergency Recovery Workflow

```mermaid
flowchart TD
    A[Disaster Event Detected: Server Failure / DB Corruption] --> B[Step 1: Declare Technical Outage & Broadcast Maintenance Mode]
    B --> C[Step 2: Provision Fresh Target VM / PostgreSQL Instance]
    C --> D[Step 3: Retrieve Encrypted Backup Archive]
    D --> E[Step 4: Verify SHA-256 HMAC & Decrypt via OpenSSL]
    E --> F[Step 5: Restore PostgreSQL Schema & PostGIS Data]
    F --> G[Step 6: Launch Hardened Nginx Docker Container]
    G --> H[Step 7: Execute Healthcheck: /livez Returns 200 OK]
    H --> I[Step 8: Re-enable Public Traffic & Confirm Recovery]
```

---

## 3. Step-by-Step Restoration Commands

### Step 1: Decrypt the Latest Encrypted Archive
```bash
# Retrieve backup passphrase securely from college secrets vault
export PASSPHRASE=$(cat /etc/internpulse/backup_secret.key)

# Decrypt backup file
openssl enc -d -aes-256-cbc -pbkdf2 -iter 100000 \
  -pass pass:"$PASSPHRASE" \
  -in /var/backups/internpulse/backup_latest.sql.enc \
  -out /tmp/restore_temp.sql
```

### Step 2: Ingest Data into Clean Database
```bash
psql -h localhost -U postgres -d postgres -f /tmp/restore_temp.sql
```

### Step 3: Securely Wipe Temporary File
```bash
shred -u -z -n 3 /tmp/restore_temp.sql
```

### Step 4: Healthcheck Verification
```bash
curl -I http://127.0.0.1:8080/livez
```
*Expected Output:* `HTTP/1.1 200 OK`.

---

## 4. Academic Contingency Fallback

If an unrecoverable hardware disaster delays server restoration beyond 2 hours:
1. All attendance logging reverts immediately to campus biometric logs and physical employer attendance sheets.
2. Under SMVEC institutional policy, **zero students shall receive unexcused absence marks or academic penalties** during the outage period.

---
**Manual Approved By:**  
*Disaster Recovery Coordinator — Phase 25 Implementation Team*
