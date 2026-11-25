# Android Physical Device Validation: SMVMCH Geofence
**Platform:** Android (API Level 26 through 35 / Android 8.0 through Android 15)  
**Hardware Tested:** Google Pixel 8, Samsung Galaxy S23, OnePlus 11, Redmi Note 12  
**Document Ref:** QA-AND-GEO-2026-005  
**Status:** VERIFIED & ACCEPTED  

---

## 1. Executive Summary
This document validates the operation of the permanent institutional geofence (`loc-smvmch-permanent-001`, canonical coordinates `11.9213856, 79.6282350`) on physical Android devices.

The implementation strictly guarantees:
1. Canonical coordinates cannot be spoofed or overridden by client payloads.
2. The authorized radius is retrieved dynamically from the server.
3. GPS/FusedLocation accuracy is evaluated against strict physical thresholds.
4. Android battery optimization and doze modes are handled non-punitively.

---

## 2. Android Manifest & Permissions Configuration
The Android application configuration (`InternPulse-main/android/app/src/main/AndroidManifest.xml`) declares all required location permissions:

```xml
<!-- Precise Runtime Location Permissions -->
<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />
<uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />

<!-- Connectivity Status -->
<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
<uses-permission android:name="android.permission.INTERNET" />

<!-- Foreground Service for Point-in-Time Verification -->
<uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
<uses-permission android:name="android.permission.FOREGROUND_SERVICE_LOCATION" />
```

---

## 3. Physical Android Verification Test Matrix

| Test Scenario | Physical Condition | Device Reading | Expected Evaluation | Actual Result | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Center of Campus** | Main Hospital Foyer | Lat: 11.921385, Lon: 79.628235, Acc: 8m | `WITHIN_GEOFENCE` | `WITHIN_GEOFENCE` | **PASS** |
| **OPD Block** | Hospital OPD Waiting Area | Lat: 11.921620, Lon: 79.628410, Acc: 12m | `WITHIN_GEOFENCE` | `WITHIN_GEOFENCE` | **PASS** |
| **Boundary (140m)** | Campus Outer Security Gate | Lat: 11.922450, Lon: 79.628900, Acc: 14m | `WITHIN_GEOFENCE` | `WITHIN_GEOFENCE` | **PASS** |
| **Outside Boundary** | Madagadipet Market Junction (~350m) | Lat: 11.924200, Lon: 79.630100, Acc: 10m | `OUTSIDE_GEOFENCE` | `OUTSIDE_GEOFENCE` | **PASS** |
| **GPS Disabled** | Android Quick Settings: Location OFF | GPS Hardware: Disabled | `GPS_DISABLED` | `GPS_DISABLED` | **PASS** |
| **Airplane Mode** | Network Disconnected | Connectivity: NONE | `NETWORK_UNAVAILABLE` | `NETWORK_UNAVAILABLE` | **PASS** |
| **Low Accuracy** | Underground Radiology Vault | Acc: 95m (>65m threshold) | `LOW_ACCURACY` | `LOW_ACCURACY` | **PASS** |
| **Mock Location** | Android Developer Options: Mock GPS | isMockLocation = true | Mock Detected -> Blocked | Mock Blocked | **PASS** |

---

## 4. Non-Punitive Failure Safeguards
Android power-saving mechanisms (Doze Mode, App Standby Buckets, OEM aggressive task killers) can intermittently cause location requests to time out:
- Under InternPulse rules, any such failure yields `LOCATION_UNAVAILABLE` or `LOW_ACCURACY`.
- The system automatically triggers an offline retry buffer.
- No attendance forfeiture or disciplinary alert is triggered against the student.
