# SMVMCH Geofence Radius Management Policy
**Institution:** Sri Manakula Vinayagar Medical College and Hospital (SMVMCH)  
**System:** InternPulse — HOD Administrative Governance  
**Document Ref:** POL-SMVMCH-RAD-2026-003  
**Status:** OPERATIONAL  

---

## 1. Principles of Radius Management
While the geographical centerpoint coordinates of SMVMCH (`11.9213856, 79.6282350`) are permanently immutable, hospital infrastructure undergoes continuous expansion:
- Addition of new super-specialty surgical blocks
- Expansion of outpatient triage clinics
- Opening of auxiliary diagnostic laboratories and telemedicine hubs
- Construction of residential clinical intern quarters

To accommodate legitimate campus infrastructural growth without compromising geofencing security, authorized HOD administrators are empowered to adjust the **geofence radius** under strict governance controls.

---

## 2. Parameter Constraints & Thresholds
| Parameter | Permitted Value | Enforcement Layer | Violation Handling |
| :--- | :--- | :--- | :--- |
| **Minimum Radius** | `50 meters` | Database Check + Repository + UI Slider | Rejection with `INVALID_GEOFENCE_RADIUS` |
| **Maximum Radius** | `1000 meters` | Database Check + Repository + UI Slider | Rejection with `INVALID_GEOFENCE_RADIUS` |
| **Default Radius** | `150 meters` | System Initial Seed | Initialized on provisioning |
| **Step Interval** | `10 meters` | UI Slider & Numeric Input | Normalized before persistence |
| **Change Justification** | $\ge 5 \text{ characters}$ | Form Validation + Repository Gate | Rejection with `CHANGE_REASON_REQUIRED` |
| **Caller Role** | `HOD`, `Institutional Admin` | RBAC Policy Gate | Fatal `ForbiddenException` |

---

## 3. Mandatory Audit Logging Architecture
Whenever a radius adjustment is performed via `locationRepository.updateGeofenceRadius()` or the database API, the system records an immutable audit record:

```json
{
  "id": "lch-1732420000000-a1b2c",
  "location_id": "loc-smvmch-permanent-001",
  "location_name": "Sri Manakula Vinayagar Medical College and Hospital (SMVMCH)",
  "changed_by_id": "user-hod-smvmch",
  "changed_by_name": "Dr. M. Auxilia (HOD)",
  "change_type": "geofence_updated",
  "previous_state": {
    "status": "active",
    "latitude": 11.9213856,
    "longitude": 79.6282350,
    "geofence_radius_meters": 150
  },
  "new_state": {
    "status": "active",
    "latitude": 11.9213856,
    "longitude": 79.6282350,
    "geofence_radius_meters": 300
  },
  "remarks": "Geofence radius updated from 150m to 300m: Expanded perimeter to cover newly inaugurated super-specialty wing.",
  "changed_at": "2026-11-24T05:30:00.000Z"
}
```

Simultaneously, `auditLogService.logEvent()` writes an audit entry under the event action `GEOFENCE_RADIUS_UPDATE`.

---

## 4. UI Administrative Experience
1. **Interactive Slider & Input:** HODs can adjust the radius using an interactive range slider or precise numeric input field.
2. **One-Click Presets:** Standard presets are provided for rapid configuration: `50m`, `100m`, `150m`, `200m`, `300m`, `500m`, and `1000m`.
3. **Visual Perimeter Feedback:** Leaflet geofence circle resizes in real-time to preview ground coverage before saving.
4. **Mandatory Reason Field:** The "Save Radius & Log Audit" button remains disabled until a justification of at least 5 characters is entered.
5. **Audit History Log:** An embedded audit log displays the last 10 radius adjustments, including timestamps and reasons.
