# INTERNPULSE — PHASE 25
# ANDROID MOBILE APPLICATION USER & INSTALLATION GUIDE

**Project:** InternPulse — Real-Time Internship Verification & Geofence Attendance Platform  
**Target Institution:** Sri Manakula Vinayagar Engineering College (SMVEC), Puducherry  
**Date:** November 2026  
**Audience:** SMVEC Student Interns (Android Smartphone Users)  

---

## 1. System Requirements & Compatibility

- **Supported OS:** Android 11.0 (Red Velvet Cake), Android 12/12L (Snow Cone), Android 13 (Tiramisu), and Android 14 (Upside Down Cake).
- **Hardware Prerequisites:** Functional GNSS/GPS sensor, front-facing camera (if photo verification is required), minimum 2 GB RAM, 100 MB free storage.
- **Network Requirements:** Intermittent 4G/5G or Wi-Fi connectivity (Offline mode supported for area dead zones).

---

## 2. Installation & First-Time Setup

```mermaid
flowchart TD
    A[Download APK from College Portal] --> B[Allow Sideloading in Settings]
    B --> C[Install & Launch InternPulse]
    C --> D[Authenticate via Institutional Email & OTP]
    D --> E[Accept DPDP Privacy Notice]
    E --> F[Grant Location & Notification Permissions]
    F --> G[Configure Autostart for Xiaomi/Oppo/Vivo]
```

### Step-by-Step Installation:
1. Open your mobile browser and navigate to the verified internal college staging portal:
   `https://staging.internpulse.smvec.ac.in/downloads`
2. Download the official release package: `internpulse-release.apk`
3. Tap on the downloaded file. If Android prompts **"Install unknown apps"**, select **"Allow from this source"**.
4. Tap **Install** and launch **InternPulse**.

---

## 3. Initial Configuration & Permission Setup

1. **Authentication:**
   - Enter your official college email address (`@college.edu` or `@smvec.ac.in`).
   - Enter the 6-digit OTP received in your inbox.
2. **DPDP Privacy Disclosure:**
   - Read the prominent on-screen privacy disclosure. Tap **"Accept & Continue"**.
3. **Location Permission Dialog:**
   - When Android displays the permission prompt, select **"While using the app"**.
   - **Crucial:** Confirm that the **"Use Precise Location"** toggle is set to **ON**.
4. **Notification Permission Dialog (Android 13+):**
   - Tap **"Allow"** to receive verification window alerts during your shift.

---

## 4. Manufacturer-Specific Battery Optimization (Mandatory for Reliability)

Vendor-specific Android distributions aggressively terminate background apps unless configured:

| Device Brand | Configuration Steps |
| :--- | :--- |
| **Xiaomi / Redmi / POCO (MIUI / HyperOS)** | 1. Go to `Settings > Apps > Manage Apps > InternPulse`.<br>2. Enable **Autostart**.<br>3. Under Battery Saver, select **"No Restrictions"**. |
| **Realme / Oppo (ColorOS / Realme UI)** | 1. Go to `Settings > Battery > App Battery Management > InternPulse`.<br>2. Enable **"Allow background activity"** and **"Allow auto-launch"**. |
| **Vivo / iQOO (FunTouch OS)** | 1. Go to `Settings > Battery > High background power consumption`.<br>2. Toggle **ON** for **InternPulse**. |
| **Samsung (OneUI)** | 1. Go to `Settings > Apps > InternPulse > Battery`.<br>2. Set to **"Unrestricted"**. |

---

## 5. Daily Attendance Logging Procedure

1. **Morning Check-In:**
   - Arrive at your approved internship workplace.
   - Open InternPulse and tap **"Check-In"**.
   - The app verifies your GPS coordinates within the 100m–150m geofence radius and records your status as **Present**.
2. **Randomized Verification Check:**
   - If you receive a notification alert during authorized shift hours, open the app within 15 minutes and tap **"Confirm Presence"**.
3. **Evening Check-Out:**
   - Before leaving your workplace, tap **"Check-Out"**.
   - Enter a brief 1-sentence summary of daily activities and tap **Submit**.
4. **Offline Mode:**
   - If there is no cellular network at your workstation, tap Check-In normally. The app will securely save your attendance on your device and sync automatically once you reach cellular reception.

---
**Guide Prepared By:**  
*Mobile Application Distribution Specialist — Phase 25 Implementation Team*
