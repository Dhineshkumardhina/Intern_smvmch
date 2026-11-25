# Web Administration Validation: HOD Locked Geofence Interface
**Institution:** Sri Manakula Vinayagar Medical College and Hospital (SMVMCH)  
**System:** InternPulse Web Portal — React / Vite / TypeScript  
**Component:** `HodLocationManagementView.tsx`, `LocationFormModal.tsx`, `LocationDetailsModal.tsx`  
**Document Ref:** QA-WEB-GEO-2026-007  
**Status:** VALIDATED & ACCEPTED  

---

## 1. Executive Summary
This document records the user interface, interaction design, and security enforcement validation for the SMVMCH Permanent Institutional Geofence within the HOD administrative portal.

The web management interface was audited against the following core requirements:
1. Prominent visual display of SMVMCH as the **PERMANENTLY LOCKED INSTITUTIONAL GEOFENCE**.
2. Read-only presentation of canonical coordinates (`11.9213856, 79.6282350`) with an explicit link to Google Maps (`https://maps.app.goo.gl/mscJ9XW8PCtCVoFj7`).
3. Non-draggable map marker for SMVMCH campus center.
4. Dedicated **Geofence Radius Adjustment Modal** with range slider ($50\text{m} - 1000\text{m}$), numeric input, quick presets, and mandatory change reason validation.
5. Inability to delete, duplicate, or rename the permanent campus record.
6. Complete audit history log viewer displaying previous radius, new radius, administrator ID, timestamp, and justification.

---

## 2. Component Audits & Visual Layout

### A. Permanent Institutional Geofence Hero Card (`HodLocationManagementView.tsx`)
At the top of the location management dashboard, a dedicated hero banner features:
- **Gradient Background:** Emerald-900 to Teal-950 with an emerald border.
- **Status Badge:** `PERMANENTLY LOCKED INSTITUTIONAL GEOFENCE` with a lock icon.
- **Canonical Coordinates Display:** `11.9213856, 79.6282350` (read-only, monospace).
- **Direct External Link:** "Google Maps" linking to `https://maps.app.goo.gl/mscJ9XW8PCtCVoFj7`.
- **Active Metrics:** Current radius (e.g. `150 meters`) and monitoring hours (`08:00 - 18:00`).
- **Primary Action Button:** "Adjust Geofence Radius" triggering the dedicated radius control modal.
- **Secondary Action Button:** "Inspect Campus Map & Log" opening full details.

### B. Interactive Geofence Map (`InteractiveGeofenceMap.tsx`)
- When viewing or editing the permanent geofence, `isInteractive={!isLocked}` passes `false`.
- The Leaflet marker is set to `draggable: false`.
- Clicking or dragging on the map cannot move the marker away from `11.9213856, 79.6282350`.
- The circular buffer dynamically resizes to reflect the currently selected radius ($50\text{m} - 1000\text{m}$).

### C. Dedicated Radius Adjustment Modal
- **Bounds Enforcement:** Sliders and numeric inputs are clamped between $50\text{m}$ and $1000\text{m}$.
- **Quick Presets:** Instant selection pills for `50m`, `100m`, `150m`, `200m`, `300m`, `500m`, and `1000m`.
- **Mandatory Justification:** Textarea requires a descriptive reason (minimum 5 characters). Submit button is disabled if empty.
- **Immediate State Synchronization:** Calls `locationRepository.updateGeofenceRadius()` and notifies all subscribed components.

### D. Deletion Prevention
- The "Delete Location" button is suppressed on the card and details modal for the permanent record.
- Any direct call to `locationRepository.deleteLocation()` throws `CANNOT_DELETE_PERMANENT_GEOFENCE`.

---

## 3. UI Automated Verification Summary
- **Vite Production Build:** Transformed 1,770 modules in 7.76s cleanly (`npm run build`).
- **TypeScript Static Type Check:** Zero errors (`npx tsc --noEmit`).
- **Component Unit & Integration Tests:** 38 / 38 location-related tests passing.
