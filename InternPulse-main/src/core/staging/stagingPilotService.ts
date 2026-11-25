/**
 * Staging Pilot Management Service
 * Sri Manakula Vinayagar Engineering College (Autonomous) — SMVEC
 *
 * Implements Phase 21 Controlled Institutional Pilot:
 * 1. 50-Student Synthetic Cohort Provisioning (No real PII)
 * 2. Multi-Department Mentor & HOD Structuring (SMVEC Engineering & SMVMCH Clinical)
 * 3. HOD Geofence Calibration & Approval Workflow
 * 4. Multi-Tenant and Department Isolation Verification
 * 5. Attendance Failure Classification (Distinguishing hardware/network faults from misconduct)
 */

import { StudentRecord, MentorRecord, HodRecord } from '../../data/initialData';
import { LocationRecord, locationRepository } from '../repository/locationRepository';
import { AuthUser } from '../auth/authUser';

export interface GeofenceCalibrationRequest {
  locationName: string;
  companyName: string;
  address: string;
  latitude: number;
  longitude: number;
  geofenceRadiusMeters: number;
  departmentCode: string;
  monitoringStartTime: string;
  monitoringEndTime: string;
  internshipStartDate: string;
  internshipEndDate: string;
}

export type FailureClassification = 
  | 'GPS_HARDWARE_UNAVAILABLE'
  | 'LOCATION_PERMISSION_DENIED'
  | 'NETWORK_UNREACHABLE'
  | 'INSUFFICIENT_GPS_ACCURACY'
  | 'OUT_OF_GEOFENCE_BREACH'
  | 'TIMESTAMP_EXPIRED';

export interface AttendanceValidationResult {
  allowed: boolean;
  isMisconduct: boolean;
  classification?: FailureClassification;
  message: string;
  offlineQueued?: boolean;
}

export class StagingPilotService {
  private static instance: StagingPilotService;

  public readonly PILOT_INSTITUTION_ID = 'inst-smvec-001';
  public readonly PILOT_INSTITUTION_CODE = 'SMVEC';

  private constructor() {}

  public static getInstance(): StagingPilotService {
    if (!StagingPilotService.instance) {
      StagingPilotService.instance = new StagingPilotService();
    }
    return StagingPilotService.instance;
  }

  /**
   * Generates a 50-student synthetic cohort for the controlled pilot.
   * Split between SMVEC Engineering (25) and SMVMCH Clinical (25).
   * Strictly uses synthetic names and roll numbers; NO real PII.
   */
  public generateSynthetic50Cohort(): {
    students: StudentRecord[];
    mentors: MentorRecord[];
    hods: HodRecord[];
  } {
    const hods: HodRecord[] = [
      {
        id: 'hod-pilot-smvec-eng',
        hodId: 'HOD_BME_01',
        name: 'Dr. R. Saravanan (Synthetic)',
        email: 'hod.bme.pilot@smvec.ac.in',
        institutionId: this.PILOT_INSTITUTION_ID,
        institutionCode: this.PILOT_INSTITUTION_CODE,
        departmentCode: 'BME',
      },
      {
        id: 'hod-pilot-smvmch-med',
        hodId: 'HOD_CLINICAL_01',
        name: 'Dr. V. Rajesh (Synthetic)',
        email: 'hod.clinical.pilot@smvmch.ac.in',
        institutionId: this.PILOT_INSTITUTION_ID,
        institutionCode: this.PILOT_INSTITUTION_CODE,
        departmentCode: 'CLINICAL_MED',
      },
    ];

    const mentors: MentorRecord[] = [
      {
        id: 'mentor-pilot-01',
        name: 'Prof. Anitha K (Synthetic)',
        email: 'mentor1.pilot@smvec.ac.in',
        institutionId: this.PILOT_INSTITUTION_ID,
        institutionCode: this.PILOT_INSTITUTION_CODE,
        departmentCode: 'BME',
        departmentCodes: ['BME'],
        assignedStudentsCount: 10,
        capacity: 15,
      },
      {
        id: 'mentor-pilot-02',
        name: 'Prof. Senthil Nathan (Synthetic)',
        email: 'mentor2.pilot@smvec.ac.in',
        institutionId: this.PILOT_INSTITUTION_ID,
        institutionCode: this.PILOT_INSTITUTION_CODE,
        departmentCode: 'BME',
        departmentCodes: ['BME'],
        assignedStudentsCount: 15,
        capacity: 20,
      },
      {
        id: 'mentor-pilot-03',
        name: 'Dr. Deepa Priya (Synthetic)',
        email: 'mentor3.pilot@smvmch.ac.in',
        institutionId: this.PILOT_INSTITUTION_ID,
        institutionCode: this.PILOT_INSTITUTION_CODE,
        departmentCode: 'CLINICAL_MED',
        departmentCodes: ['CLINICAL_MED'],
        assignedStudentsCount: 10,
        capacity: 15,
      },
      {
        id: 'mentor-pilot-04',
        name: 'Dr. Karthik Sundaram (Synthetic)',
        email: 'mentor4.pilot@smvmch.ac.in',
        institutionId: this.PILOT_INSTITUTION_ID,
        institutionCode: this.PILOT_INSTITUTION_CODE,
        departmentCode: 'CLINICAL_MED',
        departmentCodes: ['CLINICAL_MED'],
        assignedStudentsCount: 10,
        capacity: 15,
      },
      {
        id: 'mentor-pilot-05',
        name: 'Prof. Meenakshi S (Synthetic)',
        email: 'mentor5.pilot@smvec.ac.in',
        institutionId: this.PILOT_INSTITUTION_ID,
        institutionCode: this.PILOT_INSTITUTION_CODE,
        departmentCode: 'CLINICAL_MED',
        departmentCodes: ['CLINICAL_MED'],
        assignedStudentsCount: 5,
        capacity: 15,
      },
    ];

    const students: StudentRecord[] = [];
    for (let i = 1; i <= 50; i++) {
      const isClinical = i > 25;
      const deptCode = isClinical ? 'CLINICAL_MED' : 'BME';
      const mentorIndex = isClinical
        ? (i <= 35 ? 2 : i <= 45 ? 3 : 4)
        : (i <= 10 ? 0 : 1);
      const mentor = mentors[mentorIndex];
      const rollNum = `23PILOT${String(i).padStart(3, '0')}`;

      students.push({
        id: `st-pilot-${String(i).padStart(3, '0')}`,
        studentId: rollNum,
        studentName: `Synthetic Intern ${i}`,
        email: `student.pilot${i}@smvec.ac.in`,
        institutionId: this.PILOT_INSTITUTION_ID,
        institutionCode: this.PILOT_INSTITUTION_CODE,
        academicYear: '4th Year',
        departmentCode: deptCode,
        dept: deptCode,
        company: isClinical ? 'SMVMCH Hospital Campus' : 'SMVEC Biomedical Tech Park',
        mentorId: mentor.id,
        mentor: mentor.name,
        mentorEmail: mentor.email,
        role: isClinical ? 'Clinical Healthcare Intern' : 'Biomedical Engineering Intern',
        status: 'onTrack',
        accountStatus: 'active',
        progress: 10,
        hours: 40,
        internshipLocationId: isClinical ? 'loc-smvmch-hospital' : 'loc-smvec-biotech',
        internshipStartDate: '2026-12-01',
        internshipEndDate: '2027-02-28',
        batchId: 'batch-pilot-50',
        batchName: 'SMVEC-SMVMCH 50-Student Pilot 2026-27',
        onboardingStatus: 'activated',
      });
    }

    return { students, mentors, hods };
  }

  /**
   * Geofence Calibration Workflow:
   * 1. HOD or Coordinator submits proposed geofence boundary coordinates.
   * 2. Marked as 'pending_approval'.
   * 3. Requires explicit authorized HOD approval before activation.
   */
  public async submitGeofenceCalibration(
    request: GeofenceCalibrationRequest,
    submittedBy: AuthUser
  ): Promise<LocationRecord> {
    const id = `loc-calib-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const location: LocationRecord = {
      id,
      institutionId: this.PILOT_INSTITUTION_ID,
      locationName: request.locationName,
      companyName: request.companyName,
      address: request.address,
      latitude: request.latitude,
      longitude: request.longitude,
      geofenceRadiusMeters: request.geofenceRadiusMeters,
      departmentCode: request.departmentCode,
      monitoringStartTime: request.monitoringStartTime,
      monitoringEndTime: request.monitoringEndTime,
      internshipStartDate: request.internshipStartDate,
      internshipEndDate: request.internshipEndDate,
      status: 'pending_approval',
      isActive: false,
      createdBy: submittedBy.id,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    return locationRepository.createLocation(location, submittedBy);
  }

  /**
   * Approves a calibrated geofence. Strictly requires HOD role of the matching department.
   */
  public async approveGeofenceCalibration(
    locationId: string,
    approver: AuthUser
  ): Promise<LocationRecord> {
    if (approver.role !== 'hod' && approver.role !== 'admin') {
      throw new Error('Unauthorized: Geofence calibration approval requires authorized HOD or Admin credentials.');
    }

    const existing = await locationRepository.getLocationById(locationId, approver);
    if (!existing) {
      throw new Error(`Location ${locationId} not found.`);
    }

    if (approver.role === 'hod' && approver.departmentCode && approver.departmentCode !== existing.departmentCode) {
      throw new Error('Cross-department violation: HOD cannot approve geofences for other departments.');
    }

    return locationRepository.editLocation(
      locationId,
      {
        status: 'active',
        isActive: true,
        approvedBy: approver.id,
        approvedAt: new Date().toISOString(),
      },
      approver,
      'Approved calibrated geofence'
    );
  }

  /**
   * Evaluates check-in failure reasons.
   * STRICT POLICY: Hardware unavailability, permission denial, or network failure
   * must NEVER be classified as student misconduct.
   */
  public classifyAttendanceFailure(params: {
    gpsHardwareAvailable: boolean;
    locationPermissionGranted: boolean;
    networkAvailable: boolean;
    gpsAccuracyMeters: number;
    distanceFromCenterMeters: number;
    geofenceRadiusMeters: number;
    timestampFreshnessSeconds: number;
  }): AttendanceValidationResult {
    // 1. Hardware unavailable
    if (!params.gpsHardwareAvailable) {
      return {
        allowed: false,
        isMisconduct: false,
        classification: 'GPS_HARDWARE_UNAVAILABLE',
        message: 'Device GPS hardware is disabled or unavailable. No penalty applied.',
      };
    }

    // 2. Permission denied
    if (!params.locationPermissionGranted) {
      return {
        allowed: false,
        isMisconduct: false,
        classification: 'LOCATION_PERMISSION_DENIED',
        message: 'Location permission was denied. Please enable location permissions. No penalty applied.',
      };
    }

    // 3. Network unavailable (triggers offline queue)
    if (!params.networkAvailable) {
      return {
        allowed: true,
        isMisconduct: false,
        offlineQueued: true,
        classification: 'NETWORK_UNREACHABLE',
        message: 'Network connection unavailable. Check-in queued offline with tamper-resistant timestamp.',
      };
    }

    // 4. Inaccurate GPS (e.g. indoor multipath > 50m)
    if (params.gpsAccuracyMeters > 50) {
      return {
        allowed: false,
        isMisconduct: false,
        classification: 'INSUFFICIENT_GPS_ACCURACY',
        message: `GPS accuracy (${params.gpsAccuracyMeters}m) exceeds 50m threshold. Please move closer to a window. No penalty applied.`,
      };
    }

    // 5. Stale timestamp (replay defense > 30s)
    if (params.timestampFreshnessSeconds > 30) {
      return {
        allowed: false,
        isMisconduct: true,
        classification: 'TIMESTAMP_EXPIRED',
        message: 'Location measurement timestamp is stale or manipulated (>30s old). Replay attempt blocked.',
      };
    }

    // 6. Outside geofence
    if (params.distanceFromCenterMeters > params.geofenceRadiusMeters) {
      return {
        allowed: false,
        isMisconduct: true,
        classification: 'OUT_OF_GEOFENCE_BREACH',
        message: `Device is ${Math.round(params.distanceFromCenterMeters)}m away from authorized boundary (limit ${params.geofenceRadiusMeters}m).`,
      };
    }

    // 7. Successful check-in inside geofence
    return {
      allowed: true,
      isMisconduct: false,
      message: 'Check-in validated successfully within authorized geofence.',
    };
  }
}

export const stagingPilotService = StagingPilotService.getInstance();
