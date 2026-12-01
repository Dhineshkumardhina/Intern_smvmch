export interface StudentRecord {
  id: string;
  studentId: string; // Register Number
  studentName: string;
  institutionId?: string;
  institutionCode?: string;
  email?: string;
  phone?: string;
  academicYear?: string; // '1st Year' | '2nd Year' | '3rd Year' | '4th Year' | 'CRRI / Intern'
  year?: string;
  departmentCode?: string; // Dynamically configured by HOD in Neon Postgres
  dept?: string;
  company?: string; // Host Hospital / Clinical Posting Site
  mentorId?: string;
  mentor?: string; // Faculty Mentor Name
  mentorEmail?: string;
  role?: string; // Internship Role / Title
  status?: 'onTrack' | 'inProgress' | 'delayed' | 'blocked' | 'inactive' | 'completed' | 'registered';
  accountStatus?: 'active' | 'inactive' | 'suspended' | 'pending_approval';
  progress?: number; // 0 to 100
  hours?: number;
  work?: string;
  blocker?: string;
  time?: string;
  internshipLocationId?: string;
  internshipStartDate?: string;
  internshipEndDate?: string;
  batchId?: string;
  batchName?: string;
  isFirstLogin?: boolean;
  onboardingStatus?: 'pending_verification' | 'activated' | 'suspended';
  activatedAt?: string;
  importBatchId?: string;
}

export interface MentorRecord {
  id: string;
  name: string;
  email: string;
  institutionId?: string;
  institutionCode?: string;
  departmentCode: string;
  departmentCodes: string[];
  assignedStudentsCount: number;
  capacity: number;
  studentIds?: string[];
  averageProgress?: number;
  atRiskCount?: number;
  designation?: string;
}

export interface HodRecord {
  id: string;
  hodId: string;
  name: string;
  email: string;
  institutionId?: string;
  institutionCode?: string;
  departmentCode: string;
  phone?: string;
  officeLocation?: string;
}

export interface DepartmentRecord {
  id: string;
  institutionId: string;
  code: string;
  name: string;
  hodId?: string;
  hodName?: string;
  status: 'active' | 'inactive';
  isPilotAuthorized?: boolean;
  maxStudentCapacity: number;
  academicHeadName?: string;
  contactEmail?: string;
  contactPhone?: string;
  description?: string;
  defaultMonitoringStartTime?: string;
  defaultMonitoringEndTime?: string;
  createdAt?: string;
  updatedAt?: string;
}

export type InstitutionType = 
  | 'engineering' 
  | 'medical' 
  | 'arts_science' 
  | 'polytechnic' 
  | 'university' 
  | 'standalone_institute';

export type RegistrationRequestStatus = 
  | 'pending' 
  | 'approved' 
  | 'rejected' 
  | 'suspended' 
  | 'cancelled';

export type ProvisioningStatus = 
  | 'unprovisioned' 
  | 'provisioning' 
  | 'provisioned' 
  | 'failed';

export interface InstitutionRegistrationRequestRecord {
  id: string;
  institutionName: string;
  institutionCode: string;
  institutionType: InstitutionType;
  domain: string;
  address: string;
  city: string;
  state: string;
  country: string;
  postalCode?: string;
  contactEmail: string;
  contactPhone: string;
  website?: string;
  adminName: string;
  adminEmail: string;
  adminPhone?: string;
  adminDesignation: string;
  status: RegistrationRequestStatus;
  rejectionReason?: string;
  reviewedById?: string;
  reviewedByName?: string;
  reviewedAt?: string;
  provisioningStatus: ProvisioningStatus;
  provisioningError?: string;
  provisionedInstitutionId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PlatformAuditLogRecord {
  id: string;
  action: string;
  performedById: string;
  performedByName: string;
  performedByRole: string;
  targetInstitutionId?: string;
  targetInstitutionCode?: string;
  details?: Record<string, any>;
  ipAddress?: string;
  userAgent?: string;
  createdAt: string;
}

export interface PlatformOperationalMetrics {
  totalInstitutions: number;
  activeInstitutions: number;
  suspendedInstitutions: number;
  pendingRegistrationRequests: number;
  approvedRegistrationRequests: number;
  rejectedRegistrationRequests: number;
  totalDepartments: number;
  totalMentors: number;
  totalStudents: number;
  totalActiveAssignments: number;
  totalAttendanceSessions: number;
  totalVerificationsEvaluated: number;
  systemHealth: 'HEALTHY' | 'DEGRADED' | 'MAINTENANCE';
  calculatedAt: string;
}

export interface InternshipBatchRecord {
  id: string;
  institutionId?: string;
  institutionCode?: string;
  departmentCode: string;
  batchName: string;
  academicYear: string;
  termCode?: 'ODD' | 'EVEN' | 'SUMMER';
  semester?: number;
  startDate?: string;
  endDate?: string;
  status: 'draft' | 'active' | 'completed' | 'archived';
  maxCapacity: number;
  enrolledStudentCount: number;
  createdById?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface InstitutionRecord {
  id: string;
  code: string;
  name: string;
  shortName?: string;
  domain: string;
  subdomain?: string;
  address?: string;
  city?: string;
  state?: string;
  country?: string;
  contactEmail?: string;
  contactPhone?: string;
  website?: string;
  status: 'provisioning' | 'pilot' | 'active' | 'suspended' | 'inactive' | 'archived';
  brandingConfig?: {
    primaryColor: string;
    secondaryColor: string;
    logoUrl: string;
    portalTitle: string;
  };
  institutionalSettings?: {
    defaultShiftStart: string;
    defaultShiftEnd: string;
    requiredDailyHours: number;
    verificationWindowsPerDay: number;
    windowDurationMinutes: number;
    complianceThresholdPercentage: number;
    geofenceDefaultRadiusMeters: number;
  };
  dpdpComplianceConfig?: {
    dpoName: string;
    dpoDesignation: string;
    dpoEmail: string;
    dpoAddress: string;
    noticeVersion: string;
  };
  createdAt?: string;
  updatedAt?: string;
}

export interface StudentTransferRecord {
  id: string;
  studentId: string;
  studentName: string;
  fromDepartmentCode: string;
  toDepartmentCode: string;
  authorizedById: string;
  authorizedByName: string;
  reason: string;
  previousBatchId?: string;
  newBatchId?: string;
  academicYear: string;
  transferredAt: string;
}

export interface LocationChangeHistoryRecord {
  id: string;
  locationId: string;
  locationName: string;
  changedById: string;
  changedByName: string;
  changeType: 'created' | 'status_changed' | 'geofence_updated' | 'coordinates_updated' | 'schedule_updated' | 'approved' | 'metadata_updated';
  previousState?: Record<string, any>;
  newState?: Record<string, any>;
  remarks?: string;
  changedAt: string;
}

export interface InternshipProviderRecord {
  companyName: string;
  totalLocations: number;
  departmentCount: number;
  participatingDepartments: string[];
  providerStatus: 'active' | 'pending_approval' | 'inactive';
  earliestStartDate: string;
  latestEndDate: string;
  activeInternsCount: number;
  contactEmail?: string;
  contactPhone?: string;
}

export interface StudentImportBatchRecord {
  id: string;
  institutionId?: string;
  fileName: string;
  fileFormat: 'csv' | 'xlsx' | 'json';
  fileHash: string;
  uploadedById: string;
  uploadedByName: string;
  targetDepartmentCode: string;
  totalRows: number;
  validRows: number;
  importedCount: number;
  skippedCount: number;
  failedCount: number;
  isDryRun: boolean;
  status: 'pending' | 'dry_run' | 'completed' | 'failed' | 'rolled_back';
  importedStudentIds: string[];
  errorLogJson: Array<{
    rowNumber: number;
    registerNumber?: string;
    columnName?: string;
    invalidValue?: any;
    errorMessage: string;
  }>;
  createdAt: string;
  completedAt?: string;
}

export interface StudentOnboardingTokenRecord {
  id: string;
  studentId: string;
  registerNumber: string;
  email: string;
  tokenHash: string;
  isUsed: boolean;
  expiresAt: string;
  createdAt: string;
  usedAt?: string;
}

export interface ImportValidationError {
  rowNumber: number;
  registerNumber?: string;
  columnName?: string;
  invalidValue?: any;
  errorMessage: string;
}

export interface ImportPreviewResult {
  fileName: string;
  fileFormat: 'csv' | 'xlsx' | 'json';
  totalRows: number;
  validRowsCount: number;
  invalidRowsCount: number;
  duplicateRowsCount: number;
  departmentBreakdown: Record<string, number>;
  validSampleRows: Array<{
    registerNumber: string;
    name: string;
    email: string;
    departmentCode: string;
    academicYear: string;
    phone?: string;
    mentorId?: string;
    batchId?: string;
  }>;
  validationErrors: ImportValidationError[];
}

export interface ImportExecutionResult {
  batchId: string;
  status: 'completed' | 'dry_run' | 'failed';
  totalRows: number;
  importedCount: number;
  skippedCount: number;
  failedCount: number;
  isDryRun: boolean;
  generatedTokensCount: number;
  importedStudents: StudentRecord[];
  errors: ImportValidationError[];
  executionTimeMs: number;
}

export interface BulkStudentImportOptions {
  fileName: string;
  fileFormat: 'csv' | 'xlsx' | 'json';
  targetDepartmentCode?: string; // Optional default / override
  dryRun?: boolean;
  duplicateStrategy?: 'skip' | 'update' | 'reject';
  defaultAcademicYear?: string;
  autoAssignMentor?: boolean;
  autoAssignBatch?: boolean;
  generateActivationTokens?: boolean;
  uploadedBy?: string;
  uploadedByName?: string;
}

export interface ReportExportLogRecord {
  id: string;
  institutionId?: string;
  institutionCode?: string;
  reportType: 'institution_summary' | 'department_performance' | 'attendance_master' | 'verification_audit' | 'mentor_workload' | 'student_dossier';
  format: 'pdf' | 'csv' | 'xlsx';
  requestedById: string;
  requestedByName: string;
  requestedByRole: string;
  departmentFilter?: string;
  batchFilter?: string;
  startDate?: string;
  endDate?: string;
  recordCount: number;
  fileName: string;
  fileHash?: string;
  createdAt: string;
}

export interface InstitutionAnalyticsSummary {
  totalDepartments: number;
  activeDepartments: number;
  totalStudents: number;
  activeInternships: number;
  completedInternships: number;
  delayedInternships: number;
  atRiskInternships: number;
  completionRate: number;
  totalMentors: number;
  averageMentorRatio: number;
  totalAttendanceSessions: number;
  overallAttendanceRate: number;
  presentCount: number;
  absentCount: number;
  lateCount: number;
  halfDayCount: number;
  verificationOutcomes: {
    withinGeofence: number;
    outsideGeofence: number; // Confirmed outside geofence
    missed: number;          // Missed scheduled window
    gpsUnavailable: number;  // Location / GPS sensor disabled
    networkUnavailable: number; // Cellular / Wifi lost
    permissionDenied: number;   // Location permission revoked
    lowAccuracy: number;        // Rejected due to poor satellite lock
    pending: number;            // Awaiting verification submission
    complianceRate: number;
  };
  notificationDelivery: {
    totalDispatched: number;
    deliveredCount: number;
    failedCount: number;
    deliveryRate: number;
    urgentCount: number;
    violationCount: number;
  };
  departmentBreakdown: Array<{
    code: string;
    name: string;
    studentCount: number;
    mentorCount: number;
    activeBatches: number;
    completionRate: number;
    attendanceRate: number;
  }>;
}

export interface DepartmentAnalyticsSummary {
  departmentCode: string;
  departmentName: string;
  totalStudents: number;
  activeBatchesCount: number;
  batches: Array<{
    id: string;
    name: string;
    term: string;
    capacity: number;
    enrolled: number;
    completionRate: number;
  }>;
  mentorWorkload: Array<{
    mentorId: string;
    mentorName: string;
    assignedCount: number;
    capacityStatus: 'optimal' | 'high' | 'available';
  }>;
  attendanceRate: number;
  presentCount: number;
  absentCount: number;
  lateCount: number;
  pendingApprovals: {
    locationsPending: number;
    studentsPendingVerification: number;
    totalPending: number;
  };
  completionRate: number;
  verificationOutcomes: {
    withinGeofence: number;
    outsideGeofence: number;
    missed: number;
    gpsUnavailable: number;
    networkUnavailable: number;
    permissionDenied: number;
    pending: number;
  };
}

export interface MentorAnalyticsSummary {
  mentorId: string;
  mentorName: string;
  assignedStudentsCount: number;
  assignedStudents: StudentRecord[];
  averageProgress: number;
  attendanceRate: number;
  pendingReviewsCount: number;
  verificationAlerts: Array<{
    id: string;
    studentId: string;
    studentName: string;
    type: string;
    timestamp: string;
    message: string;
  }>;
}

export interface StudentAnalyticsSummary {
  studentId: string;
  studentName: string;
  departmentCode: string;
  company: string;
  mentorName: string;
  progress: number;
  loggedHours: number;
  attendanceRate: number;
  attendanceSessions: Array<any>;
  verificationHistory: Array<any>;
  consentStatus: {
    consentGiven: boolean;
    consentedAt?: string;
    canWithdraw: boolean;
  };
}

export interface AnalyticsExportOptions {
  reportType: 'institution_summary' | 'department_performance' | 'attendance_master' | 'verification_audit' | 'mentor_workload' | 'student_dossier';
  format: 'pdf' | 'csv' | 'xlsx';
  startDate?: string;
  endDate?: string;
  departmentCode?: string;
  batchId?: string;
  studentId?: string;
}

export interface AnalyticsExportResult {
  fileName: string;
  format: 'pdf' | 'csv' | 'xlsx';
  mimeType: string;
  content: string | Uint8Array;
  recordCount: number;
  generatedAt: string;
  fileHash?: string;
}

export interface CompanyRecord {
  id: string;
  name: string;
  domain: string;
  internCount: number;
  location?: string;
}

export interface AttendanceSessionRecord {
  id: string;
  institutionId?: string;
  institutionCode?: string;
  studentId: string; // Register number
  studentName: string;
  departmentCode: string;
  sessionDate: string;
  checkInAt?: string;
  checkOutAt?: string;
  totalHours: number;
  status: 'present' | 'absent' | 'half_day' | 'late' | 'flagged' | 'holiday' | 'leave';
  isVerified: boolean;
  locationName?: string;
  locationId?: string;
  geofenceStatus?: 'verified' | 'out_of_bounds' | 'spoof_detected' | 'pending';
  accuracyMeters?: number;
  notes?: string;
}

export const MENTOR_ACCOUNTS_MAP: Record<string, string> = {
  // Populated dynamically from Neon Postgres when mentors are added by HOD
};

export const DEFAULT_HODS: HodRecord[] = [
  // Authorized HOD accounts are provisioned securely via scripts/provision_hod.mjs
];

export const DEFAULT_INSTITUTIONS: InstitutionRecord[] = [
  {
    id: 'a0000000-0000-0000-0000-000000000001',
    code: 'SMVMCH',
    name: 'Sri Manakula Vinayagar Medical College & Hospital',
    shortName: 'SMVMCH',
    domain: 'smvmch.ac.in',
    subdomain: 'smvmch',
    address: 'Kalitheerthalkuppam, Madagadipet, Puducherry - 605 107',
    city: 'Puducherry',
    state: 'Puducherry',
    country: 'India',
    contactEmail: 'info@smvmch.ac.in',
    contactPhone: '+91 413 264 3000',
    website: 'https://smvmch.ac.in',
    status: 'active',
    brandingConfig: {
      primaryColor: '#3A4482',
      secondaryColor: '#DBA328',
      logoUrl: '/logo.png',
      portalTitle: 'InternPulse SMVMCH',
    },
    institutionalSettings: {
      defaultShiftStart: '08:00:00',
      defaultShiftEnd: '16:00:00',
      requiredDailyHours: 8.0,
      verificationWindowsPerDay: 5,
      windowDurationMinutes: 15,
      complianceThresholdPercentage: 85.0,
      geofenceDefaultRadiusMeters: 200.0,
    },
    dpdpComplianceConfig: {
      dpoName: 'Institutional Data Protection Officer',
      dpoDesignation: 'Medical Superintendent & Institutional DPO',
      dpoEmail: 'dpo@smvmch.ac.in',
      dpoAddress: 'SMVMCH Campus, Kalitheerthalkuppam, Madagadipet, Puducherry - 605 107',
      noticeVersion: '2026.1-MED-DPDP',
    },
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-11-30T00:00:00Z',
  },
];

export const INITIAL_REGISTRATION_REQUESTS: InstitutionRegistrationRequestRecord[] = [];

export const INITIAL_PLATFORM_AUDIT_LOGS: PlatformAuditLogRecord[] = [];

export function canonicalizeInstitutionId(id?: string): string {
  if (!id) return 'a0000000-0000-0000-0000-000000000001';
  const clean = id.trim().toLowerCase();
  if (
    clean === 'inst-smvec-001' ||
    clean === 'smvec' ||
    clean === 'a0000000-0000-0000-0000-000000000001' ||
    clean === 'a0000000-0000-0000-0000-000000000002' ||
    clean === 'inst-smvmch-001' ||
    clean === 'inst-smvmch-002' ||
    clean === 'smvmch' ||
    clean === 'sri manakula vinayagar engineering college' ||
    clean === 'sri manakula vinayagar engineering college (smvec)' ||
    clean === 'sri manakula vinayagar medical college & hospital' ||
    clean === 'sri manakula vinayagar medical college & hospital (smvmch)' ||
    clean === 'sri manakula vinayagar medical college' ||
    clean === 'sri manakula vinayagar medical college and hospital' ||
    clean === 'sri manakula vinayagar medical college and hospital (smvmch)'
  ) {
    return 'a0000000-0000-0000-0000-000000000001';
  }
  return clean;
}

// Departments are dynamically configured by the HOD inside the application.
export const DEFAULT_DEPARTMENTS: DepartmentRecord[] = [];

// Mentors are added by HOD through the application — no hardcoded dummy data
export const DEFAULT_MENTORS: MentorRecord[] = [];

// Students are onboarded by HOD/Mentor through the application — no hardcoded dummy data
export const DEFAULT_STUDENTS: StudentRecord[] = [];

// Attendance sessions come from live Neon Postgres data — no hardcoded dummy records
export const DEFAULT_ATTENDANCE_SESSIONS: AttendanceSessionRecord[] = [];

export interface InternshipAssignmentRecord {
  id: string;
  institutionId?: string;
  institutionCode?: string;
  studentId: string; // Register Number or UUID
  studentName: string;
  departmentCode: string;
  mentorId: string;
  mentorName: string;
  mentorEmail?: string;
  locationId: string;
  locationName: string;
  companyName: string;
  locationAddress: string;
  geofenceRadiusMeters: number;
  latitude: number;
  longitude: number;
  roleTitle: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  monitoringSchedule: {
    startTime: string; // e.g. "09:00:00"
    endTime: string;   // e.g. "17:00:00"
    requiredDailyHours: number; // e.g. 8.0
  };
  assignmentStatus: 'active' | 'completed' | 'terminated' | 'cancelled' | 'on_hold';
  assignedTimestamp: string; // ISO 8601
  assignedBy: string; // Mentor / HOD ID
  notes?: string;
  batchId?: string;
  batchName?: string;
}

// Internship batches are created by HOD through the application
export const DEFAULT_INTERNSHIP_BATCHES: InternshipBatchRecord[] = [];

// Assignments are created when HOD/Mentor assigns students — no hardcoded dummy data
export const DEFAULT_ASSIGNMENTS: InternshipAssignmentRecord[] = [];
