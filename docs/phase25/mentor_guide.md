# INTERNPULSE — PHASE 25
# FACULTY MENTOR OPERATIONAL GUIDE & REVIEW PROCEDURES

**Project:** InternPulse — Real-Time Internship Verification & Geofence Attendance Platform  
**Target Institution:** Sri Manakula Vinayagar Engineering College (SMVEC), Puducherry  
**Date:** November 2026  
**Audience:** SMVEC Faculty Internship Mentors  

---

## 1. Executive Responsibilities

As a Faculty Mentor, you serve as the direct academic supervisor for an assigned cohort of 20–25 student interns. Your role is to ensure academic accountability, monitor daily attendance compliance, and resolve flagged attendance exceptions with empathy and technical diligence.

### Key Mentor Duties:
1. **Daily Morning Attendance Review:** Inspect student check-ins across your cohort by 10:30 AM IST.
2. **Exception Verification:** Review flagged sessions (`LOW_ACCURACY`, `NETWORK_UNAVAILABLE`, `OUTSIDE_GEOFENCE`).
3. **Industry Supervisor Coordination:** Validate ambiguous check-ins via brief phone confirmation with corporate managers.
4. **Approval with Remarks:** Sign off on verified sessions, adding explanatory audit notes.

---

## 2. Daily Mentor Workflow

```mermaid
flowchart TD
    A[Mentor Logs In via Web Portal] --> B[Navigate to 'My Cohort' View]
    B --> C{Filter: 'Needs Review'}
    C -- No Exceptions --> D[Cohort Status: All Verified Present]
    C -- Has Exceptions --> E[Inspect Exception Details]
    E --> F[Check Reason: GPS Drift / Offline Sync / Real Breach]
    F --> G[Contact Employer Supervisor via Phone / Email]
    G --> H[Click 'Verify Session' & Enter Justification Note]
    H --> I[Attendance Status Updated to Verified Present]
```

---

## 3. Resolving Specific Exception Scenarios

### Scenario A: Low Accuracy Reading (`LOW_ACCURACY`)
- **Root Cause:** Student is working inside a lead-shielded lab, basement, or large corporate steel building causing satellite multipath reflection ($>65\text{m}$ error radius).
- **Procedure:** Verify the student's assigned seating location with the employer. Click **"Verify Session"**, check **"Approve"**, and enter note: *"Confirmed student present at workstation; indoor multipath verified."*

### Scenario B: Offline Store-and-Forward (`NETWORK_UNAVAILABLE`)
- **Root Cause:** Cellular network downtime or dead zone at the workplace facility.
- **Procedure:** The client app enqueued the check-in locally and flushed it when the student reached Wi-Fi. Verify that the recorded local timestamp matches their scheduled shift start. Click **"Approve"**.

### Scenario C: Unexplained Out-of-Bounds (`OUTSIDE_GEOFENCE`)
- **Root Cause:** Student logged in from home or an unauthorized location during working hours.
- **Procedure:** Call the student and corporate mentor immediately. If unexcused, click **"Flag Discrepancy"** to notify the HOD for formal academic review.

---

## 4. Student Protection & Ethical Mentorship Policy

> [!IMPORTANT]
> **THE GOLDEN MENTOR RULE:**
> Under college policy, technical glitches, battery exhaustion, and cellular network outages must **never** result in disciplinary action against a student. Always investigate technical factors before assuming student misconduct.

---
**Guide Approved By:**  
*Faculty Mentorship Coordinator — Phase 25 Implementation Team*
