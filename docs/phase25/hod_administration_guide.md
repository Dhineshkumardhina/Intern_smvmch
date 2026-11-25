# INTERNPULSE — PHASE 25
# HEAD OF DEPARTMENT (HOD) ADMINISTRATION & OVERSIGHT GUIDE

**Project:** InternPulse — Real-Time Internship Verification & Geofence Attendance Platform  
**Target Institution:** Sri Manakula Vinayagar Engineering College (SMVEC), Puducherry  
**Date:** November 2026  
**Audience:** Heads of Academic Departments (HODs) & Department Coordinators  

---

## 1. Executive Responsibilities

As Head of Department (HOD), you hold administrative authority over internship compliance, faculty mentor assignments, workplace geofence perimeters, and departmental attendance credit certification.

### Key Administrative Duties:
1. **Corporate Geofence Management:** Add and maintain approved physical internship locations for employer partners.
2. **Mentor Cohort Allocation:** Assign faculty mentors to student intern cohorts (recommended ratio: 1 mentor per 20–25 students).
3. **Attendance Discrepancy Oversight:** Review flagged attendance anomalies and approve verified exceptions.
4. **Academic Attendance Certification:** Export verified attendance reports to CSV/Excel for final semester grade submission.

---

## 2. Dashboard Navigation & Core Workflows

Access the web portal via Google Chrome or Safari at `https://staging.internpulse.smvec.ac.in`.

```mermaid
flowchart TD
    A[HOD Login via College Email & 2FA] --> B[Department Overview Dashboard]
    B --> C[Location Management View]
    B --> D[Mentor Assignment View]
    B --> E[Department Attendance Analytics]
    B --> F[Alerts & Exceptions Queue]
    B --> G[Export Certified CSV Reports]
```

---

## 3. Configuring Approved Workplace Geofences

1. From the navigation sidebar, click **"Location Management"**.
2. Click **"+ Add New Location"**.
3. Complete the required facility details:
   - **Company / Facility Name:** e.g., *Tata Consultancy Services (TCS), Siruseri*
   - **Physical Address:** Street, City, State, PIN Code.
   - **Latitude & Longitude:** Exact decimal coordinates (e.g., `12.8284`, `80.2198`). Use Google Maps or site GPS coordinates.
   - **Geofence Radius (Meters):** Standard default is **100m–150m** for single buildings; up to **200m** for large technology parks.
   - **Operating Hours:** Monitoring start time (e.g., `09:00`) and end time (e.g., `18:00`).
4. Click **"Save Location"**. The PostGIS engine automatically generates the spatial polygon.

---

## 4. Managing Student Cohorts & Mentor Allocations

1. Navigate to **"Mentor Allocations"**.
2. Select an active faculty mentor (e.g., *Prof. S. Anand*).
3. Check the checkboxes next to the students assigned to their supervision (e.g., `23CSEBS001` through `23CSEBS025`).
4. Click **"Assign Cohort"**.
5. Once assigned, the faculty mentor gains exclusive review access to their cohort's attendance records.

---

## 5. Reviewing Alerts & Attendance Exceptions

1. On the main dashboard, inspect the **"Pending Exceptions"** widget.
2. Flagged categories include:
   - `LOW_ACCURACY`: Student checked in with GPS accuracy error $>65\text{m}$ (usually indoor concrete attenuation).
   - `NETWORK_UNAVAILABLE`: Offline check-in queued on device and flushed upon reconnection.
   - `OUTSIDE_GEOFENCE`: Check-in coordinates recorded outside the approved radius.
3. Review the student's explanation and mentor verification notes.
4. If the shift is legitimate, click **"Approve Exception"**; if unexcused, click **"Confirm Discrepancy"**.

---

## 6. Exporting Certified Academic Attendance Records

1. Click **"Attendance Reports"**.
2. Select the academic semester date range and student cohort.
3. Click **"Export CSV"**.
4. The system automatically sanitizes all fields against formula injection (`=, +, -, @` sanitized) and generates the certified spreadsheet for University credit submission.

---
**Guide Approved By:**  
*Academic Operations Lead — Phase 25 Implementation Team*
