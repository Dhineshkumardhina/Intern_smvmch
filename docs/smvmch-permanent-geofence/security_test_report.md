# Security & Audit Test Report: SMVMCH Permanent Geofence
**Institution:** Sri Manakula Vinayagar Medical College and Hospital (SMVMCH)  
**Test Suite:** `smvmchPermanentGeofence.test.ts`, `hodLocationManagement.test.ts`  
**Framework:** Vitest 5.1.0 / Node.js 22 / TypeScript 5.8  
**Document Ref:** SEC-AUDIT-GEO-2026-008  
**Status:** ALL TESTS PASSED (100%)  

---

## 1. Test Suite Summary
An automated security and audit test suite was developed to empirically verify the tamper-resistance of the SMVMCH permanent institutional geofence.

```
 RUN  v5.1.0 C:/PROJECTS/bose projects/Intern_smvmch/Intern_smvmch/InternPulse-main

 ✓ src/core/auth/__tests__/smvmchPermanentGeofence.test.ts (17 tests) 136ms
 ✓ src/core/auth/__tests__/hodLocationManagement.test.ts (21 tests) 180ms

 Test Files  2 passed (2)
      Tests  38 passed (38)
   Start at  11:06:20
   Duration  739ms

 Total System Test Suite: 37 test files passed | 737 / 737 tests passed
```

---

## 2. Test Execution Breakdown

### Suite 1: Canonical Geofence Initialization & Identity
| Test Case | Description | Result |
| :--- | :--- | :--- |
| `TC-GEO-001` | Initial state verifies `loc-smvmch-permanent-001` exists with canonical coordinates (`11.9213856, 79.6282350`). | **PASS** |
| `TC-GEO-002` | Canonical Google Maps pin link verified (`https://maps.app.goo.gl/mscJ9XW8PCtCVoFj7`). | **PASS** |
| `TC-GEO-003` | Immutable flags `isPermanentInstitutional: true` and `isLocked: true` confirmed. | **PASS** |

### Suite 2: Absolute Coordinate Immutability
| Test Case | Description | Result |
| :--- | :--- | :--- |
| `TC-GEO-004` | HOD attempt to alter coordinates via `editLocation` throws `CANNOT_MODIFY_PERMANENT_COORDINATES`. | **PASS** |
| `TC-GEO-005` | Mentor attempt to edit location rejected with `ForbiddenException`. | **PASS** |
| `TC-GEO-006` | Student attempt to edit location rejected with `ForbiddenException`. | **PASS** |
| `TC-GEO-007` | Platform Super Admin attempt to alter canonical coordinates throws `CANNOT_MODIFY_PERMANENT_COORDINATES`. | **PASS** |

### Suite 3: Immutability Against Deletion
| Test Case | Description | Result |
| :--- | :--- | :--- |
| `TC-GEO-008` | Direct `deleteLocation` by HOD throws `CANNOT_DELETE_PERMANENT_GEOFENCE`. | **PASS** |
| `TC-GEO-009` | Demo location purge (`removeDummyLocations`) preserves the permanent institutional geofence. | **PASS** |

### Suite 4: Duplicate Prevention
| Test Case | Description | Result |
| :--- | :--- | :--- |
| `TC-GEO-010` | Creating a secondary permanent geofence for SMVMCH throws `DUPLICATE_PERMANENT_GEOFENCE`. | **PASS** |

### Suite 5: Controlled Radius Management & Bounds
| Test Case | Description | Result |
| :--- | :--- | :--- |
| `TC-GEO-011` | Authorized HOD can update radius to 300m with valid justification; coordinates remain untouched. | **PASS** |
| `TC-GEO-012` | Radius update below 50m rejected with `INVALID_GEOFENCE_RADIUS`. | **PASS** |
| `TC-GEO-013` | Radius update above 1000m rejected with `INVALID_GEOFENCE_RADIUS`. | **PASS** |
| `TC-GEO-014` | Radius update with empty or short justification (<5 chars) rejected with `CHANGE_REASON_REQUIRED`. | **PASS** |
| `TC-GEO-015` | Non-HOD users attempting radius updates are blocked with `ForbiddenException`. | **PASS** |

### Suite 6: Geospatial Calculation Correctness
| Test Case | Description | Result |
| :--- | :--- | :--- |
| `TC-GEO-016` | Coordinate at 35m from center evaluates to `WITHIN_GEOFENCE` (radius = 150m). | **PASS** |
| `TC-GEO-017` | Coordinate at 350m from center evaluates to `OUTSIDE_GEOFENCE` (radius = 150m). | **PASS** |
| `TC-GEO-018` | When radius is expanded to 500m, point at 350m transitions from `OUTSIDE` to `WITHIN_GEOFENCE`. | **PASS** |

### Suite 7: Non-Punitive Hardware Failures
| Test Case | Description | Result |
| :--- | :--- | :--- |
| `TC-GEO-019` | GPS disabled, network down, permission denied, and low accuracy evaluate safely without penalties. | **PASS** |

---

## 3. Conclusion
The SMVMCH permanent institutional geofence satisfies all security, privacy, and immutability criteria.
