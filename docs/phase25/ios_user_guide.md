# INTERNPULSE — PHASE 25
# iOS MOBILE APPLICATION USER & INSTALLATION GUIDE

**Project:** InternPulse — Real-Time Internship Verification & Geofence Attendance Platform  
**Target Institution:** Sri Manakula Vinayagar Engineering College (SMVEC), Puducherry  
**Date:** November 2026  
**Audience:** SMVEC Student Interns (Apple iPhone Users)  

---

## 1. System Requirements & Compatibility

- **Supported Devices:** Apple iPhone 11, 12, 13, 14, 15, and SE (2nd/3rd generation).
- **Supported OS:** iOS 15.0, iOS 16.0, and iOS 17.x.
- **Hardware Prerequisites:** Active GPS/GNSS sensor, Apple ID for TestFlight.
- **Network Requirements:** Intermittent Wi-Fi or 4G/5G cellular data.

---

## 2. Installation via Apple TestFlight

```mermaid
flowchart TD
    A[Receive Email Invite: Apple TestFlight] --> B[Install Apple TestFlight from App Store]
    B --> C[Tap 'Start Testing' in Email]
    C --> D[Install InternPulse in TestFlight]
    D --> E[Launch App & Authenticate]
    E --> F[Accept DPDP Notice]
    F --> G[Grant Location: 'Allow While Using App']
    G --> H[Confirm 'Precise: On']
```

### Step-by-Step Installation:
1. Open the App Store on your iPhone and install **TestFlight** (Free from Apple).
2. Check your college email inbox for the invitation email from **SMVEC App Distribution** (via TestFlight).
3. Open the email on your iPhone and tap **"View in TestFlight"** or **"Start Testing"**.
4. TestFlight will open. Tap **Install** next to **InternPulse**.
5. Once installation finishes, tap **Open**.

---

## 3. Initial Permission Setup & Precise Location

1. **Authentication:**
   - Enter your institutional college email (`@college.edu` or `@smvec.ac.in`).
   - Enter the 6-digit verification code sent to your email.
2. **DPDP Privacy Disclosure:**
   - Review the prominent privacy notice detailing the 30-day location purge policy and tap **"Accept & Continue"**.
3. **Location Permission Prompt:**
   - When iOS presents the location dialog, select **"Allow While Using App"**.
   - **Important:** Verify that the **"Precise: On"** indicator in the top-left corner of the iOS dialog is enabled.
4. **Notification Permission:**
   - When iOS prompts *"InternPulse Would Like to Send You Notifications"*, tap **"Allow"**.

---

## 4. Daily Attendance Logging Procedure

1. **Morning Check-In:**
   - Arrive at your designated corporate or clinical workstation.
   - Open InternPulse, confirm the map shows your location within the blue geofence circle, and tap **"Check-In"**.
   - A green confirmation badge will appear: **"Attendance Verified"**.
2. **Active Shift Indicator:**
   - While InternPulse is active during shift hours, iOS may display a blue location indicator in the top status bar (or Dynamic Island). This confirms transparent, authorized location verification.
3. **Evening Check-Out:**
   - At the conclusion of your shift, open the app, tap **"Check-Out"**, enter your work summary, and submit.
4. **Low Power Mode:**
   - If your iPhone is in Low Power Mode, background updates may be deferred. You can open the app at any time to trigger an immediate check-in without penalty.

---
**Guide Prepared By:**  
*iOS Release Engineer — Phase 25 Implementation Team*
