import { describe, it, expect, beforeEach } from 'vitest';
import { stagingPilotService } from '../../staging/stagingPilotService';
import { locationRepository } from '../../repository/locationRepository';
import { healthCheckService } from '../../monitoring/healthCheckService';
import { LicensingEngine } from '../../commercial/licensingEngine';
import { canonicalizeInstitutionId } from '../../../data/initialData';
import { AuthUser } from '../authUser';

describe('Phase 21: Controlled Institutional Pilot Staging & Operational Validation', () => {
  const hodBme: AuthUser = {
    id: 'user-hod-bme-pilot',
    name: 'Dr. R. Saravanan (Synthetic)',
    email: 'hod.bme.pilot@smvec.ac.in',
    role: 'hod',
    departmentCode: 'BME',
    college: 'SMVEC',
    isActive: true,
  };

  const hodClinical: AuthUser = {
    id: 'user-hod-clinical-pilot',
    name: 'Dr. V. Rajesh (Synthetic)',
    email: 'hod.clinical.pilot@smvmch.ac.in',
    role: 'hod',
    departmentCode: 'CLINICAL_MED',
    college: 'SMVEC',
    isActive: true,
  };

  const mentorBme: AuthUser = {
    id: 'mentor-pilot-01',
    name: 'Prof. Anitha K (Synthetic)',
    email: 'mentor1.pilot@smvec.ac.in',
    role: 'mentor',
    mentorId: 'mentor-pilot-01',
    departmentCode: 'BME',
    college: 'SMVEC',
    isActive: true,
  };

  const studentPilot1: AuthUser = {
    id: 'st-pilot-001',
    studentId: '23PILOT001',
    name: 'Synthetic Intern 1',
    email: 'student.pilot1@smvec.ac.in',
    role: 'student',
    departmentCode: 'BME',
    college: 'SMVEC',
    isActive: true,
  };

  describe('Part 2 & Part 4: 50-Student Synthetic Pilot Cohort Provisioning', () => {
    it('generates exactly 50 synthetic student interns across SMVEC Engineering and SMVMCH Clinical', () => {
      const cohort = stagingPilotService.generateSynthetic50Cohort();

      expect(cohort.students).toHaveLength(50);
      expect(cohort.mentors).toHaveLength(5);
      expect(cohort.hods).toHaveLength(2);

      // Verify no real PII in names or roll numbers
      cohort.students.forEach((s, idx) => {
        expect(s.studentId).toBe(`23PILOT${String(idx + 1).padStart(3, '0')}`);
        expect(s.studentName).toContain('Synthetic');
        expect(s.email).toContain('@smvec.ac.in');
        expect(s.institutionId).toBe('inst-smvec-001');
        expect(s.mentorId).toBeDefined();
      });

      // Verify 25 Engineering and 25 Clinical distribution
      const bmeStudents = cohort.students.filter(s => s.departmentCode === 'BME');
      const clinicalStudents = cohort.students.filter(s => s.departmentCode === 'CLINICAL_MED');
      expect(bmeStudents).toHaveLength(25);
      expect(clinicalStudents).toHaveLength(25);
    });

    it('ensures each student is assigned to an authorized department mentor within capacity', () => {
      const cohort = stagingPilotService.generateSynthetic50Cohort();
      const mentorAssignments: Record<string, number> = {};

      cohort.students.forEach(s => {
        mentorAssignments[s.mentorId!] = (mentorAssignments[s.mentorId!] || 0) + 1;
      });

      cohort.mentors.forEach(m => {
        const assignedCount = mentorAssignments[m.id] || 0;
        expect(assignedCount).toBeGreaterThan(0);
        expect(assignedCount).toBeLessThanOrEqual(m.capacity);
      });
    });
  });

  describe('Part 3: Institutional Geofence Calibration & Approval Workflow', () => {
    it('proposes a new geofence in pending_approval state and requires HOD sign-off for activation', async () => {
      const calibrationReq = {
        locationName: 'SMVMCH Hospital Clinical Training Ward A',
        companyName: 'Sri Manakula Vinayagar Medical College Hospital',
        address: 'Kalitheerthalkuppam, Madagadipet, Puducherry 605107',
        latitude: 11.9542,
        longitude: 79.6385,
        geofenceRadiusMeters: 100.0,
        departmentCode: 'CLINICAL_MED',
        monitoringStartTime: '08:00:00',
        monitoringEndTime: '17:00:00',
        internshipStartDate: '2026-12-01',
        internshipEndDate: '2027-02-28',
      };

      // 1. Submit calibration proposal
      const createdLoc = await stagingPilotService.submitGeofenceCalibration(calibrationReq, hodClinical);
      expect(createdLoc.status).toBe('pending_approval');
      expect(createdLoc.isActive).toBe(false);

      // 2. Reject approval attempt by a student
      await expect(
        stagingPilotService.approveGeofenceCalibration(createdLoc.id, studentPilot1)
      ).rejects.toThrow(/Unauthorized/);

      // 3. Reject approval attempt by a cross-department HOD (BME HOD approving Clinical geofence)
      await expect(
        stagingPilotService.approveGeofenceCalibration(createdLoc.id, hodBme)
      ).rejects.toThrow(/Cross-department violation/);

      // 4. Successful approval by the authorized Clinical HOD
      const approvedLoc = await stagingPilotService.approveGeofenceCalibration(createdLoc.id, hodClinical);
      expect(approvedLoc.status).toBe('active');
      expect(approvedLoc.isActive).toBe(true);
      expect(approvedLoc.approvedBy).toBe(hodClinical.id);
      expect(approvedLoc.approvedAt).toBeDefined();
    });
  });

  describe('Part 5: 18 Real-World Attendance Scenarios & Failure Discrimination', () => {
    it('Scenario 1: allows check-in when device is inside authorized geofence radius', () => {
      const result = stagingPilotService.classifyAttendanceFailure({
        gpsHardwareAvailable: true,
        locationPermissionGranted: true,
        networkAvailable: true,
        gpsAccuracyMeters: 8.5,
        distanceFromCenterMeters: 45.0,
        geofenceRadiusMeters: 100.0,
        timestampFreshnessSeconds: 5,
      });

      expect(result.allowed).toBe(true);
      expect(result.isMisconduct).toBe(false);
      expect(result.message).toContain('validated successfully');
    });

    it('Scenario 2: rejects check-in outside geofence boundary and marks as out-of-bounds breach', () => {
      const result = stagingPilotService.classifyAttendanceFailure({
        gpsHardwareAvailable: true,
        locationPermissionGranted: true,
        networkAvailable: true,
        gpsAccuracyMeters: 12.0,
        distanceFromCenterMeters: 350.0,
        geofenceRadiusMeters: 100.0,
        timestampFreshnessSeconds: 8,
      });

      expect(result.allowed).toBe(false);
      expect(result.isMisconduct).toBe(true);
      expect(result.classification).toBe('OUT_OF_GEOFENCE_BREACH');
      expect(result.message).toContain('away from authorized boundary');
    });

    it('Scenario 5: classifies GPS hardware disabled as NON-MISCONDUCT failure', () => {
      const result = stagingPilotService.classifyAttendanceFailure({
        gpsHardwareAvailable: false,
        locationPermissionGranted: true,
        networkAvailable: true,
        gpsAccuracyMeters: 0,
        distanceFromCenterMeters: 0,
        geofenceRadiusMeters: 100.0,
        timestampFreshnessSeconds: 2,
      });

      expect(result.allowed).toBe(false);
      expect(result.isMisconduct).toBe(false);
      expect(result.classification).toBe('GPS_HARDWARE_UNAVAILABLE');
      expect(result.message).toContain('No penalty applied');
    });

    it('Scenario 6: classifies location permission denied as NON-MISCONDUCT failure', () => {
      const result = stagingPilotService.classifyAttendanceFailure({
        gpsHardwareAvailable: true,
        locationPermissionGranted: false,
        networkAvailable: true,
        gpsAccuracyMeters: 0,
        distanceFromCenterMeters: 0,
        geofenceRadiusMeters: 100.0,
        timestampFreshnessSeconds: 2,
      });

      expect(result.allowed).toBe(false);
      expect(result.isMisconduct).toBe(false);
      expect(result.classification).toBe('LOCATION_PERMISSION_DENIED');
      expect(result.message).toContain('No penalty applied');
    });

    it('Scenario 7: queues check-in offline during network disconnect without marking misconduct', () => {
      const result = stagingPilotService.classifyAttendanceFailure({
        gpsHardwareAvailable: true,
        locationPermissionGranted: true,
        networkAvailable: false,
        gpsAccuracyMeters: 10.0,
        distanceFromCenterMeters: 30.0,
        geofenceRadiusMeters: 100.0,
        timestampFreshnessSeconds: 4,
      });

      expect(result.allowed).toBe(true);
      expect(result.offlineQueued).toBe(true);
      expect(result.isMisconduct).toBe(false);
      expect(result.classification).toBe('NETWORK_UNREACHABLE');
    });

    it('Scenario 8: classifies poor GPS accuracy (>50m) as NON-MISCONDUCT failure', () => {
      const result = stagingPilotService.classifyAttendanceFailure({
        gpsHardwareAvailable: true,
        locationPermissionGranted: true,
        networkAvailable: true,
        gpsAccuracyMeters: 110.0, // Multistorey building indoor drift
        distanceFromCenterMeters: 20.0,
        geofenceRadiusMeters: 100.0,
        timestampFreshnessSeconds: 6,
      });

      expect(result.allowed).toBe(false);
      expect(result.isMisconduct).toBe(false);
      expect(result.classification).toBe('INSUFFICIENT_GPS_ACCURACY');
      expect(result.message).toContain('No penalty applied');
    });

    it('Scenario 14: blocks replay attacks with stale timestamps (>30s) as violation', () => {
      const result = stagingPilotService.classifyAttendanceFailure({
        gpsHardwareAvailable: true,
        locationPermissionGranted: true,
        networkAvailable: true,
        gpsAccuracyMeters: 15.0,
        distanceFromCenterMeters: 25.0,
        geofenceRadiusMeters: 100.0,
        timestampFreshnessSeconds: 45, // Stale replay attempt
      });

      expect(result.allowed).toBe(false);
      expect(result.isMisconduct).toBe(true);
      expect(result.classification).toBe('TIMESTAMP_EXPIRED');
    });
  });

  describe('Part 2 & Part 6: Staging Health Diagnostics & Subsystem Checks', () => {
    it('verifies all critical subsystems (database, storage, auth, scheduler) in health check report', async () => {
      const health = await healthCheckService.performHealthCheck();

      expect(['UP', 'DEGRADED', 'DOWN']).toContain(health.status);
      expect(health.components.database).toBeDefined();
      expect(health.components.storage).toBeDefined();
      expect(health.components.auth).toBeDefined();
      expect(health.components.scheduler).toBeDefined();
      expect(health.components.scheduler.status).toBe('UP');
      expect(health.components.scheduler.metadata?.concurrencyLock).toBe('pg_try_advisory_xact_lock');
    });
  });

  describe('Institutional Free-Use Requirement (Zero Subscriptions / Zero Fees)', () => {
    it('confirms SMVEC institution is permanently grandfathered under UNIV_ENTERPRISE with 0 cost', () => {
      const licensingEngine = LicensingEngine.getInstance();
      const smvecId = canonicalizeInstitutionId('a0000000-0000-0000-0000-000000000001');
      const sub = licensingEngine.getSubscription(smvecId);
      const ent = licensingEngine.getEntitlements(smvecId);

      expect(sub).toBeDefined();
      expect(sub.planCode).toBe('UNIV_ENTERPRISE');
      expect(sub.isGrandfathered).toBe(true);
      expect(sub.licensedDepartmentCapacity).toBe(-1); // Unlimited
      expect(sub.licensedMentorCapacity).toBe(-1); // Unlimited
      expect(ent.featureFlags.geofence_calibration_support).toBe(true);
    });
  });
});
