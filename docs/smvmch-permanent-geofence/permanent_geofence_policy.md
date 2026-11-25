# SMVMCH Permanent Geofence Governance Policy
**Institution:** Sri Manakula Vinayagar Medical College and Hospital (SMVMCH)  
**System:** InternPulse — Real-Time Internship Verification & Geofence Attendance Platform  
**Document Ref:** POL-SMVMCH-GEO-2026-001  
**Classification:** Institutional Standard & Statutory Governance  
**Status:** APPROVED & LOCKED  

---

## 1. Executive Mandate & Purpose
This policy formally defines the establishment, cryptographic protection, and governance rules for the **Permanent, Immutable Institutional Geofence** of Sri Manakula Vinayagar Medical College and Hospital (SMVMCH).

InternPulse serves as the institutional platform for attendance verification and clinical internship governance for SMVMCH medical, nursing, allied health, and biomedical engineering students. To guarantee uncompromised institutional integrity, student privacy, and prevention of location spoofing or administrative tampering, the geographical coordinates of the hospital campus are permanently frozen in the system architecture.

---

## 2. Institutional Free-Use Policy (₹0 Cost Commitment)
In accordance with institutional resolutions:
1. **Permanent Free Access:** InternPulse is, and shall permanently remain, **100% free of software licensing, subscription, maintenance, and seat fees** for SMVMCH and Sri Manakula Vinayagar Educational Trust (SMVET).
2. **No Commercial Gating:** No feature, geofence radius adjustment, report export, or mobile verification capability shall ever be gated behind a paid tier or commercial paywall.
3. **Open Educational Governance:** All infrastructure configurations and application enhancements are provisioned for institutional public benefit.

---

## 3. Scope & Absolute Location Lock
1. **Canonical Geographic Anchor:**
   The physical location of Sri Manakula Vinayagar Medical College and Hospital is defined by the canonical Google Maps reference pin (`https://maps.app.goo.gl/mscJ9XW8PCtCVoFj7`), with exact ellipsoidal coordinates:
   - **Latitude:** `11.9213856`
   - **Longitude:** `79.6282350`
   - **Address:** Kalitheerthalkuppam, Madagadipet, Puducherry - 605 107
2. **Immutable Attributes:**
   The following attributes of the institutional geofence record are permanently frozen across all application layers (Web, Android, iOS, REST APIs, and Supabase / PostgreSQL database):
   - Canonical Geofence ID: `loc-smvmch-permanent-001`
   - Institution ID: `a0000000-0000-0000-0000-000000000002` (alias `inst-smvmch-001` / `inst-smvmch-002`)
   - Geodetic Latitude: `11.9213856`
   - Geodetic Longitude: `79.6282350`
   - Permanent Lock Flag: `is_permanent_institutional = TRUE`
3. **Prohibition of Coordinate Changes:**
   Under no circumstances may any user role (including Head of Department, Institutional Dean, Medical Superintendent, Platform Super Administrator, or Database Operator) modify the latitude or longitude of this record.
4. **Prohibition of Record Deletion:**
   The record `loc-smvmch-permanent-001` cannot be deleted through UI controls, repository methods, API routes, or direct SQL `DELETE` queries. Database triggers raise fatal exceptions on delete attempts.
5. **Prohibition of Duplicate Institutional Geofences:**
   The system prevents the creation of any secondary or duplicate permanent geofence for SMVMCH.

---

## 4. Controlled Radius Management Authorization
1. **Sole Editable Parameter:**
   The **circular geofence radius (in meters)** is the **ONLY** parameter subject to modification by authorized personnel.
2. **Authorized Role:**
   Only verified **Head of Department (HOD)** administrators and appointed Institutional Authorities possess cryptographic and RBAC authorization to adjust the radius perimeter.
3. **Strict Boundary Limits:**
   - **Minimum Geofence Radius:** `50 meters` (prevents false negatives due to normal GPS multipath attenuation in hospital buildings).
   - **Maximum Geofence Radius:** `1000 meters` (prevents excessive perimeters that could permit off-campus check-ins).
4. **Mandatory Audit Logging:**
   Every radius modification strictly requires:
   - Authenticated Admin ID and role confirmation.
   - Server-side bounds verification ($50\text{m} \le r \le 1000\text{m}$).
   - Mandatory justification text (minimum 5 characters) explaining the institutional reason for the adjustment (e.g., expansion to new hospital wing).
   - Immutable audit logging to `location_change_history` and `audit_logs`.

---

## 5. DPDP Act (2023) Compliance & Privacy Protections
1. **Zero Continuous Tracking:**
   InternPulse operates strictly on **Point-in-Time Verification**. No background tracking breadcrumbs, routes, or historical coordinates are stored.
2. **Non-Surveillance Guarantee:**
   Coordinates received from mobile devices are ephemeral. They are evaluated against the canonical anchor (`11.9213856, 79.6282350`) and discarded immediately after classification into one of the 8 canonical result states.
3. **Non-Punitive Technical Failures:**
   Hardware and network dropouts (GPS unavailable, low accuracy, airplane mode, device battery optimization) are classified as technical states (`GPS_DISABLED`, `NETWORK_UNAVAILABLE`, `LOCATION_UNAVAILABLE`) and **NEVER** penalized as out-of-bounds violations.

---

## 6. Document Approvals
- **Governing Council Chairman:** Approved
- **Dean, Medical Operations (SMVMCH):** Approved
- **Head of Department, Medical Education Unit:** Approved
- **Institutional Data Protection Officer (DPO):** Approved
