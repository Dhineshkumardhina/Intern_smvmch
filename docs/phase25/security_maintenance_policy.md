# INTERNPULSE — PHASE 25
# SECURITY MAINTENANCE, DATA GOVERNANCE & AUDIT POLICY

**Project:** InternPulse — Real-Time Internship Verification & Geofence Attendance Platform  
**Target Institution:** Sri Manakula Vinayagar Engineering College (SMVEC), Puducherry  
**Date:** November 2026  
**Policy Status:** OFFICIAL INSTITUTIONAL DATA GOVERNANCE POLICY  

---

## 1. Institutional Data Sovereignty & Ownership

1. **Exclusive College Ownership:** 100% of student personal information, register numbers, departmental structures, corporate employer geofences, and attendance records are the exclusive institutional property of **Sri Manakula Vinayagar Engineering College (SMVEC)**.
2. **Zero Third-Party Commercial Access:** Telemetry data is never shared with external advertising networks, commercial brokers, or third-party cloud analytics platforms.

---

## 2. Statutory Data Retention & Automatic Purge Policy

In strict accordance with the **Digital Personal Data Protection (DPDP) Act, 2023** of India:

$$\text{Attendance Record Age} > 30 \text{ Days} \implies \text{latitude} \leftarrow \text{NULL}, \quad \text{longitude} \leftarrow \text{NULL}$$

1. **30-Day Storage Limitation:** Precise GPS coordinates collected during attendance check-ins are automatically purged from the database after exactly 30 days.
2. **Retained Academic Audit Records:** Only non-spatial compliance attributes (`student_id`, `session_date`, `verified_status = true`, `total_hours`) are retained for academic transcript records.

---

## 3. Cryptographic Key Management & Periodic Rotation

| Key / Secret | Storage Location | Recommended Rotation Frequency | Responsible Authority |
| :--- | :--- | :--- | :--- |
| **Backup Encryption Key** | `/etc/internpulse/backup_secret.key` | Every 6 Months | Campus IT Administrator |
| **Supabase JWT Secret** | Host Environment Variable | Annual (Term Break) | Database Administrator |
| **Android Release Keystore**| Secure Offline IT Vault | 10-Year Validity (Keep Secure) | Mobile Release Lead |
| **Apple Developer Profile** | Apple Developer Portal | Annual Renewal | SMVEC Apple Account Admin |

---

## 4. Annual Security Audit & VAPT Compliance

1. **Annual Penetration Testing:** Prior to each academic year, SMVEC IT will conduct an external Vulnerability Assessment and Penetration Testing (VAPT) exercise using CERT-In accredited testers.
2. **Access Control Recertification:** At the end of each academic semester, all student accounts completing graduation and faculty mentors rotating off internship duty shall have active session tokens revoked.

---
**Policy Approved By:**  
*Institutional Privacy Officer & Chief Information Security Officer (CISO) — SMVEC*
