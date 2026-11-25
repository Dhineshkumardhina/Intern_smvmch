# SMVMCH Canonical Location & Geodetic Configuration
**Institution:** Sri Manakula Vinayagar Medical College and Hospital (SMVMCH)  
**System:** InternPulse Verification Engine  
**Document Ref:** CFG-SMVMCH-GEO-2026-002  
**Status:** VERIFIED & ACTIVE  

---

## 1. Canonical Coordinate Specification
The primary physical campus boundary of Sri Manakula Vinayagar Medical College and Hospital is geodetically anchored using the WGS-84 coordinate reference system.

```json
{
  "location_id": "loc-smvmch-permanent-001",
  "institution_id": "a0000000-0000-0000-0000-000000000002",
  "institution_name": "Sri Manakula Vinayagar Medical College and Hospital (SMVMCH)",
  "canonical_coordinates": {
    "latitude": 11.9213856,
    "longitude": 79.6282350,
    "datum": "WGS-84 (EPSG:4326)",
    "projected_crs": "WGS 84 / UTM zone 44N (EPSG:32644)",
    "precision": "7 decimal places (~1.1 cm theoretical resolution)"
  },
  "physical_address": {
    "premise": "Sri Manakula Vinayagar Medical College & Hospital Campus",
    "street": "Kalitheerthalkuppam, Madagadipet",
    "city": "Puducherry",
    "state": "Puducherry",
    "postal_code": "605107",
    "country": "India"
  },
  "canonical_maps_reference": "https://maps.app.goo.gl/mscJ9XW8PCtCVoFj7",
  "geofence_perimeter": {
    "default_radius_meters": 150.0,
    "minimum_allowed_radius_meters": 50.0,
    "maximum_allowed_radius_meters": 1000.0,
    "geometry_type": "Circular Ellipsoidal Buffer"
  },
  "governance_locks": {
    "is_locked": true,
    "is_permanent_institutional": true,
    "locked_by": "Institutional Governance Authority (SMVMCH)",
    "locked_at": "2026-11-24T00:00:00.000Z"
  }
}
```

---

## 2. Geodetic Spheroid & Mathematical Modeling
InternPulse implements geodesic distance calculations using the Great-Circle Haversine formulation and PostGIS spheroidal calculation:

$$d = 2R \arcsin \left( \sqrt{\sin^2\left(\frac{\Delta \phi}{2}\right) + \cos(\phi_1)\cos(\phi_2)\sin^2\left(\frac{\Delta \lambda}{2}\right)} \right)$$

Where:
- $R = 6,371,000 \text{ meters}$ (WGS-84 Mean Earth Radius)
- $\phi_1, \phi_2$ are the geodetic latitudes of the canonical center and the device measurement in radians.
- $\Delta \phi = \phi_2 - \phi_1$
- $\Delta \lambda = \lambda_2 - \lambda_1$ (longitude difference in radians)

### PostGIS Database Implementation
In PostgreSQL / Supabase, the boundary evaluation utilizes PostGIS `ST_DWithin` on the `geography` type, ensuring spheroidal accuracy without flat-earth projection distortions:

```sql
SELECT ST_DWithin(
  ST_SetSRID(ST_MakePoint(79.6282350, 11.9213856), 4326)::geography,
  ST_SetSRID(ST_MakePoint(device_lon, device_lat), 4326)::geography,
  authorized_radius_meters
) AS is_within_geofence;
```

---

## 3. Operational Timing & Schedule Configuration
- **Monitoring Shift Start:** `08:00:00 IST`
- **Monitoring Shift End:** `18:00:00 IST`
- **Daily Operating Windows:** 4 to 5 randomized 15-minute verification windows
- **Timezone:** `Asia/Kolkata (UTC+05:30)`
- **Grace Window:** 15 minutes before and after scheduled shift window

---

## 4. Multi-Platform Consistency Audit
The canonical configuration is embedded across all tiers:
1. **PostgreSQL / PostGIS Migration:** `supabase/migrations/20261106000028_smvmch_permanent_immutable_geofence.sql`
2. **TypeScript Geolocation Model:** `InternPulse-main/src/core/geolocation/geolocationTypes.ts`
3. **Web Repository Core:** `InternPulse-main/src/core/repository/locationRepository.ts`
4. **Flutter Mobile Dart Service:** `InternPulse-main/lib/core/geolocation/geolocation_types.dart` and `mobile_location_service.dart`
5. **Interactive UI Leaflet Hubs:** `InternPulse-main/src/components/locations/InteractiveGeofenceMap.tsx`
