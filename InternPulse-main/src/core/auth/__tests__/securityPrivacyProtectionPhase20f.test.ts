import { describe, it, expect, beforeEach } from 'vitest';
import { CsvSecurity } from '../../utils/csvSecurity';
import { CsvImportValidator } from '../../utils/csvImportValidator';
import { SecureStorage } from '../../security/secureStorage';
import { consentManager, CURRENT_DPDP_NOTICE } from '../../privacy/consentManager';
import { dataRetentionService } from '../../privacy/dataRetentionService';
import { auditLogService } from '../../audit/auditLogService';
import { GeolocationVerificationEngine } from '../../geolocation/geolocationVerificationEngine';
import { AuthorizationPolicy, ForbiddenException, UnauthorizedException } from '../rbac/authorizationPolicy';
import { AuthUser } from '../authUser';
import { StudentRecord, canonicalizeInstitutionId } from '../../../data/initialData';
import { AttendanceReportingEngine } from '../../attendance/attendanceReportingEngine';
import { institutionalAnalyticsService } from '../../analytics/institutionalAnalyticsService';

describe('Phase 20F: Security, Privacy & Data Protection Comprehensive Test Suite', () => {
  // Test User Identities
  const mockStudentAlice: AuthUser = {
    id: 'user-alice-001',
    studentId: '23CSE101',
    name: 'Alice Raman',
    email: '23cse101@college.edu',
    role: 'student',
    departmentCode: 'CSE',
    institutionId: 'inst-smvec-001',
    institutionCode: 'SMVEC',
    isActive: true,
  };

  const mockStudentBob: AuthUser = {
    id: 'user-bob-002',
    studentId: '23CSE102',
    name: 'Bob Nathan',
    email: '23cse102@college.edu',
    role: 'student',
    departmentCode: 'CSE',
    institutionId: 'inst-smvec-001',
    institutionCode: 'SMVEC',
    isActive: true,
  };

  const mockMentorCse: AuthUser = {
    id: 'user-mentor-001',
    mentorId: 'MENTOR_CSE_01',
    name: 'Dr. Ramesh Kumar',
    email: 'ramesh.cse@smvec.ac.in',
    role: 'mentor',
    departmentCode: 'CSE',
    institutionId: 'inst-smvec-001',
    institutionCode: 'SMVEC',
    isActive: true,
  };

  const mockMentorEce: AuthUser = {
    id: 'user-mentor-002',
    mentorId: 'MENTOR_ECE_01',
    name: 'Prof. Anitha Selvam',
    email: 'anitha.ece@smvec.ac.in',
    role: 'mentor',
    departmentCode: 'ECE',
    institutionId: 'inst-smvec-001',
    institutionCode: 'SMVEC',
    isActive: true,
  };

  const mockHodCse: AuthUser = {
    id: 'user-hod-cse',
    name: 'Dr. K. Vijayakumar',
    email: 'hod.cse@smvec.ac.in',
    role: 'hod',
    departmentCode: 'CSE',
    institutionId: 'inst-smvec-001',
    institutionCode: 'SMVEC',
    isActive: true,
  };

  const mockAdminSmvec: AuthUser = {
    id: 'user-admin-smvec',
    name: 'Dean Academic Affairs',
    email: 'dean.academic@smvec.ac.in',
    role: 'super_admin',
    departmentCode: 'ACADEMICS',
    institutionId: 'inst-smvec-001',
    institutionCode: 'SMVEC',
    isActive: true,
  };

  const mockAdminOtherCollege: AuthUser = {
    id: 'user-admin-pec',
    name: 'Principal PEC',
    email: 'principal@pec.edu',
    role: 'super_admin',
    departmentCode: 'ADMIN',
    institutionId: 'inst-pec-002',
    institutionCode: 'PEC',
    isActive: true,
  };

  beforeEach(() => {
    consentManager.reset();
    auditLogService.reset();
    if (typeof globalThis.localStorage === 'undefined') {
      const store = new Map<string, string>();
      (globalThis as any).localStorage = {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, String(v)),
        removeItem: (k: string) => store.delete(k),
        clear: () => store.clear(),
        key: (i: number) => Array.from(store.keys())[i] ?? null,
        length: store.size,
      };
    } else {
      localStorage.clear();
    }
  });

  // =========================================================================
  // 1. CSV Formula Injection Defense (CWE-1236) Tests
  // =========================================================================
  describe('1. CSV Formula Injection Defense (CWE-1236)', () => {
    it('neutralizes cells beginning with = by prepending single quote', () => {
      const payload = '=cmd|\' /C calc\'!A0';
      const sanitized = CsvSecurity.sanitizeCell(payload);
      expect(sanitized).toBe('\'=cmd|\' /C calc\'!A0');
    });

    it('neutralizes cells beginning with +, -, and @', () => {
      expect(CsvSecurity.sanitizeCell('+12345')).toBe('\'+12345');
      expect(CsvSecurity.sanitizeCell('-5000')).toBe('\'-5000');
      expect(CsvSecurity.sanitizeCell('@SUM(A1:A10)')).toBe('\'@SUM(A1:A10)');
    });

    it('neutralizes malicious cells with leading whitespace before formula symbol', () => {
      expect(CsvSecurity.sanitizeCell('   =1+1')).toBe('\'   =1+1');
      expect(CsvSecurity.sanitizeCell('\t@HYPERLINK("http://evil.com")')).toBe('"\'\t@HYPERLINK(""http://evil.com"")"');
    });

    it('preserves RFC 4180 escaping for commas and quotes', () => {
      const cellWithComma = 'Smith, John';
      expect(CsvSecurity.sanitizeCell(cellWithComma)).toBe('"Smith, John"');

      const formulaWithComma = '=HYPERLINK("http://attacker.com", "Click Here")';
      const result = CsvSecurity.sanitizeCell(formulaWithComma);
      expect(result.startsWith('"\'=HYPERLINK')).toBe(true);
      expect(result).toContain('""http://attacker.com""');
    });

    it('sanitizes entire row of cells accurately', () => {
      const row = ['23CSE101', 'Alice Raman', '=2+2', 'CSE', '@ALERT(1)'];
      const sanitizedRow = CsvSecurity.sanitizeRow(row);
      expect(sanitizedRow).toBe('23CSE101,Alice Raman,\'=2+2,CSE,\'@ALERT(1)');
    });

    it('AttendanceReportingEngine.exportToCsv neutralizes formula injection', () => {
      const headers = ['Register Number', 'Name', 'Status'];
      const rows = [
        ['23CSE101', 'Alice Raman', 'present'],
        ['=cmd|calc!A1', '+91 9999999999', '@MISSED'],
      ];
      const result = AttendanceReportingEngine.exportToCsv('SMVEC Daily Attendance', headers, rows);
      expect(result.content).toContain('\'=cmd|calc!A1');
      expect(result.content).toContain('\'+91 9999999999');
      expect(result.content).toContain('\'@MISSED');
    });

    it('institutionalAnalyticsService.sanitizeCellForCsv protects analytics exports', () => {
      const cell = '@SUM(1,2)';
      expect(institutionalAnalyticsService.sanitizeCellForCsv(cell)).toBe('"\'@SUM(1,2)"');
    });

    it('CsvImportValidator rejects register numbers starting with formula symbols', () => {
      const maliciousCsv = [
        'Register Number,Student Name,Email,Phone,Department,Academic Year',
        '=23CSE101,Malicious Student,mal@college.edu,+91 98401 11223,CSE,3rd Year',
      ].join('\n');

      const result = CsvImportValidator.validate(maliciousCsv, 'CSE', []);
      expect(result.isValid).toBe(false);
      expect(result.errorsSummary.some((e) => e.includes('Formula injection trigger detected in Register Number'))).toBe(true);
    });

    it('CsvImportValidator neutralizes formula injection in student name, company, and role on import', () => {
      const csv = [
        'Register Number,Student Name,Email,Phone,Department,Academic Year,Host Company,Role',
        '23CSE101,=John Doe,john@college.edu,+91 98401 11223,CSE,3rd Year,+Tata Consultancy Services,@Software Intern',
      ].join('\n');

      const result = CsvImportValidator.validate(csv, 'CSE', []);
      expect(result.isValid).toBe(true);
      expect(result.validRows[0].studentName).toBe('\'=John Doe');
      expect(result.validRows[0].company).toBe('\'+Tata Consultancy Services');
      expect(result.validRows[0].role).toBe('\'@Software Intern');
    });
  });

  // =========================================================================
  // 2. Client-Side Storage Minimization & Local Cache Protection Tests
  // =========================================================================
  describe('2. Client-Side Storage Minimization & Local Cache Protection', () => {
    it('masks phone numbers when minimizing student records for cache', () => {
      const student: StudentRecord = {
        id: 'st-01',
        studentId: '23CSE101',
        studentName: 'Alice Raman',
        phone: '+91 98401 12345',
        email: 'alice@college.edu',
        academicYear: '3rd Year',
        year: '3rd Year',
        departmentCode: 'CSE',
        dept: 'CSE',
        company: 'Zoho',
        mentor: 'Dr. Ramesh',
        mentorId: 'MENTOR_01',
        role: 'Intern',
        status: 'onTrack',
        accountStatus: 'active',
        progress: 75,
        hours: 120,
        work: 'Testing APIs',
      };

      const cached = SecureStorage.minimizeStudentForCache(student);
      expect(cached.phone).toContain('****');
      expect(cached.phone).not.toBe('+91 98401 12345');
    });

    it('excludes exact GPS coordinates from cached attendance sessions', () => {
      const session = {
        id: 'sess-001',
        studentId: '23CSE101',
        sessionDate: '2026-11-24',
        status: 'present',
        complianceRate: 100,
        latitude: 12.8284,
        longitude: 80.2198,
        deviceTelemetry: { os: 'Android 14', wifiBssid: '00:11:22:33:44:55' },
      };

      const safeCache = SecureStorage.minimizeAttendanceForCache(session as any);
      expect((safeCache as any).latitude).toBeUndefined();
      expect((safeCache as any).longitude).toBeUndefined();
      expect((safeCache as any).deviceTelemetry).toBeUndefined();
      expect(safeCache.status).toBe('present');
    });

    it('SecureStorage obfuscates and decodes payloads with version prefix', () => {
      const sensitiveData = { token: 'jwt-auth-xyz', user: '23CSE101' };
      SecureStorage.setItem('test_sensitive_key', sensitiveData);

      const rawStored = localStorage.getItem('test_sensitive_key');
      expect(rawStored).toBeTruthy();
      expect(rawStored?.startsWith('ip_sec_v1:')).toBe(true);
      expect(rawStored?.includes('jwt-auth-xyz')).toBe(false); // Obfuscated in base64

      const retrieved = SecureStorage.getItem<typeof sensitiveData>('test_sensitive_key');
      expect(retrieved?.token).toBe('jwt-auth-xyz');
      expect(retrieved?.user).toBe('23CSE101');
    });

    it('SecureStorage.clearSensitiveData purges student records, sessions, and dev tokens', () => {
      SecureStorage.setItem('smvec_students_registry', [{ studentId: '23CSE101' }]);
      SecureStorage.setItem('smvec_attendance_sessions', [{ id: 'sess-1' }]);
      SecureStorage.setItem('internpulse_dev_session', { id: 'alice' });

      SecureStorage.clearSensitiveData();

      expect(localStorage.getItem('smvec_students_registry')).toBeNull();
      expect(localStorage.getItem('smvec_attendance_sessions')).toBeNull();
      expect(localStorage.getItem('internpulse_dev_session')).toBeNull();
    });
  });

  // =========================================================================
  // 3. Minor Student Parental Consent (DPDP Act 2023, Section 9)
  // =========================================================================
  describe('3. Minor Student Parental Consent (DPDP Section 9)', () => {
    it('identifies DPDP Notice version and location tracking disclosures', () => {
      const notice = consentManager.getNoticeMetadata();
      expect(notice.version).toBe('2026.1-DPDP');
      expect(notice.locationTrackingDisclosure.isContinuous).toBe(false);
      expect(notice.locationTrackingDisclosure.verificationWindowsOnly).toBe(true);
      expect(notice.locationTrackingDisclosure.minorProtectionSection9).toContain('Section 9');
    });

    it('allows location processing for adult students with affirmative consent', () => {
      consentManager.recordConsent('adult-student-01', true, CURRENT_DPDP_NOTICE.version, 'inst-smvec-001', false);
      const check = consentManager.canProcessStudentLocation('adult-student-01');
      expect(check.allowed).toBe(true);
      expect(consentManager.isConsentActive('adult-student-01')).toBe(true);
    });

    it('blocks location processing for minor student when parental consent is absent', () => {
      // Student is 17 years old (isMinor = true)
      consentManager.recordConsent(
        'minor-student-01',
        true,
        CURRENT_DPDP_NOTICE.version,
        'inst-smvec-001',
        true,
        '2009-05-15'
      );

      const check = consentManager.canProcessStudentLocation('minor-student-01');
      expect(check.allowed).toBe(false);
      expect(check.requiresParentalConsent).toBe(true);
      expect(check.reason).toContain('Verifiable parental consent required');
      expect(consentManager.isConsentActive('minor-student-01')).toBe(false);
    });

    it('activates location processing for minor student once verifiable parental consent is recorded', () => {
      consentManager.recordConsent(
        'minor-student-02',
        true,
        CURRENT_DPDP_NOTICE.version,
        'inst-smvec-001',
        true,
        '2009-02-10'
      );

      // Record verifiable parental consent
      const parentRecord = consentManager.recordParentalConsent('minor-student-02', {
        parentName: 'R. Selvam',
        parentRelationship: 'father',
        parentContactPhone: '+91 98401 99887',
        parentEmail: 'selvam@gmail.com',
        parentConsentGiven: true,
        verificationMethod: 'signed_undertaking',
        verifiedBy: 'REGISTRAR_SMVEC',
      });

      expect(parentRecord.parentConsentGiven).toBe(true);
      expect(consentManager.isConsentActive('minor-student-02')).toBe(true);

      const check = consentManager.canProcessStudentLocation('minor-student-02');
      expect(check.allowed).toBe(true);
      expect(check.isMinor).toBe(true);
    });

    it('blocks GeolocationVerificationEngine verification when minor student lacks parental consent', () => {
      const engine = new GeolocationVerificationEngine({ enforceScheduleBounds: false });

      const minorConsent = {
        studentId: 'minor-std-03',
        consentGiven: true,
        consentTimestamp: new Date(),
        isMinor: true,
        parentalConsentGiven: false, // Parental consent pending!
      };

      const result = engine.evaluateLocationVerification(
        {
          targetLatitude: 12.8284,
          targetLongitude: 80.2198,
          geofenceRadiusMeters: 200,
        },
        {
          latitude: 12.8284,
          longitude: 80.2198,
          accuracyMeters: 10,
          timestamp: new Date(),
          gpsAvailable: true,
          permissionStatus: 'GRANTED',
          connectivityStatus: 'CELLULAR',
        },
        minorConsent
      );

      expect(result.verificationResult).toBe('PERMISSION_DENIED');
      expect(result.remarks).toContain('Verifiable parental consent required under DPDP Act Section 9');
      expect(result.consentVerified).toBe(false);
    });

    it('allows GeolocationVerificationEngine verification when minor student has valid parental consent', () => {
      const engine = new GeolocationVerificationEngine({ enforceScheduleBounds: false });

      const minorConsentWithParent = {
        studentId: 'minor-std-04',
        consentGiven: true,
        consentTimestamp: new Date(),
        isMinor: true,
        parentalConsentGiven: true,
        parentalConsentTimestamp: new Date(),
        parentName: 'Sundaram',
      };

      const result = engine.evaluateLocationVerification(
        {
          targetLatitude: 12.8284,
          targetLongitude: 80.2198,
          geofenceRadiusMeters: 200,
        },
        {
          latitude: 12.8284,
          longitude: 80.2198,
          accuracyMeters: 10,
          timestamp: new Date(),
          gpsAvailable: true,
          permissionStatus: 'GRANTED',
          connectivityStatus: 'CELLULAR',
        },
        minorConsentWithParent
      );

      expect(result.verificationResult).toBe('WITHIN_GEOFENCE');
      expect(result.consentVerified).toBe(true);
    });

    it('immediately halts tracking upon student or parent consent withdrawal', () => {
      consentManager.recordConsent('student-withdraw-01', true);
      expect(consentManager.isConsentActive('student-withdraw-01')).toBe(true);

      consentManager.withdrawConsent('student-withdraw-01', 'Student requested privacy withdrawal');
      expect(consentManager.isConsentActive('student-withdraw-01')).toBe(false);

      const check = consentManager.canProcessStudentLocation('student-withdraw-01');
      expect(check.allowed).toBe(false);
      expect(check.reason).toContain('Withdrawn');
    });
  });

  // =========================================================================
  // 4. Data Retention & 30-Day GPS Telemetry Purge Tests
  // =========================================================================
  describe('4. Data Retention & 30-Day GPS Telemetry Purge', () => {
    it('returns standard institutional data retention metadata', () => {
      const summary = dataRetentionService.getRetentionPolicySummary();
      expect(summary.rawGpsRetentionDays).toBe(30);
      expect(summary.statutoryBasis).toContain('DPDP Act 2023');
      expect(summary.purgedFields).toContain('latitude');
      expect(summary.retainedFields).toContain('complianceRate');
    });

    it('purges GPS coordinates from sessions older than 30 days while preserving attendance outcomes', () => {
      const oldDate = new Date();
      oldDate.setDate(oldDate.getDate() - 45); // 45 days ago

      const recentDate = new Date();
      recentDate.setDate(recentDate.getDate() - 5); // 5 days ago

      const testSessions = [
        {
          id: 'sess-old-1',
          sessionDate: oldDate.toISOString(),
          status: 'present',
          complianceRate: 100,
          latitude: 12.8284,
          longitude: 80.2198,
          deviceTelemetry: { os: 'iOS 17' },
        },
        {
          id: 'sess-recent-1',
          sessionDate: recentDate.toISOString(),
          status: 'present',
          complianceRate: 98,
          latitude: 12.8284,
          longitude: 80.2198,
        },
      ];

      const { purgedCount, preservedCount } = dataRetentionService.purgeExpiredGpsTelemetry(testSessions, 30);
      expect(purgedCount).toBe(1);
      expect(preservedCount).toBe(1);

      // Verify old session coordinates are nulled but outcome is preserved
      expect(testSessions[0].latitude).toBeNull();
      expect(testSessions[0].longitude).toBeNull();
      expect(testSessions[0].deviceTelemetry).toBeUndefined();
      expect(testSessions[0].status).toBe('present');
      expect(testSessions[0].complianceRate).toBe(100);

      // Verify recent session coordinates are preserved
      expect(testSessions[1].latitude).toBe(12.8284);
      expect(testSessions[1].longitude).toBe(80.2198);
    });

    it('verifies exact 30-day retention boundary across 5-day, 29-day, 30-day, 31-day, and 35-day records', () => {
      const now = Date.now();
      const ONE_DAY_MS = 24 * 60 * 60 * 1000;

      const boundarySessions = [
        { id: 'rec-5d', sessionDate: new Date(now - 5 * ONE_DAY_MS).toISOString(), latitude: 11.9542, longitude: 79.6385 },
        { id: 'rec-29d', sessionDate: new Date(now - 29 * ONE_DAY_MS).toISOString(), latitude: 11.9542, longitude: 79.6385 },
        { id: 'rec-30d', sessionDate: new Date(now - 29.9 * ONE_DAY_MS).toISOString(), latitude: 11.9542, longitude: 79.6385 },
        { id: 'rec-31d', sessionDate: new Date(now - 31 * ONE_DAY_MS).toISOString(), latitude: 11.9542, longitude: 79.6385 },
        { id: 'rec-35d', sessionDate: new Date(now - 35 * ONE_DAY_MS).toISOString(), latitude: 11.9542, longitude: 79.6385 },
      ];

      const { purgedCount, preservedCount } = dataRetentionService.purgeExpiredGpsTelemetry(boundarySessions, 30);

      expect(purgedCount).toBe(2); // 31d and 35d purged
      expect(preservedCount).toBe(3); // 5d, 29d, and 30d preserved

      expect(boundarySessions.find(s => s.id === 'rec-5d')?.latitude).toBe(11.9542);
      expect(boundarySessions.find(s => s.id === 'rec-29d')?.latitude).toBe(11.9542);
      expect(boundarySessions.find(s => s.id === 'rec-30d')?.latitude).toBe(11.9542);
      expect(boundarySessions.find(s => s.id === 'rec-31d')?.latitude).toBeNull();
      expect(boundarySessions.find(s => s.id === 'rec-35d')?.latitude).toBeNull();
    });

    it('executes Right to Erasure under DPDP Act Section 12 with audit logging', async () => {
      consentManager.recordConsent(mockStudentAlice.studentId, true);

      const erasure = await dataRetentionService.executeRightToErasure(
        mockStudentAlice.studentId,
        mockStudentAlice,
        'Exercising statutory DPDP Section 12 erasure'
      );

      expect(erasure.status).toBe('COMPLETED');
      expect(erasure.categoriesPurged).toContain('EXACT_GPS_LATITUDE_LONGITUDE');
      expect(consentManager.isConsentActive(mockStudentAlice.studentId)).toBe(false);

      // Verify audit event was logged
      const logs = auditLogService.getAuditLogs(mockAdminSmvec, { action: 'DATA_ERASURE_REQUEST' });
      expect(logs.length).toBeGreaterThan(0);
      expect(logs[0].entityId).toBe(mockStudentAlice.studentId);
    });
  });

  // =========================================================================
  // 5. Administrative Audit Logging Tests
  // =========================================================================
  describe('5. Administrative Audit Logging', () => {
    it('logs administrative events with actor, action, and entity details', async () => {
      await auditLogService.logEvent(
        mockHodCse,
        'MENTOR_REASSIGNMENT',
        'StudentRecord',
        '23CSE101',
        {
          previousMentorId: 'MENTOR_01',
          newMentorId: 'MENTOR_02',
          departmentCode: 'CSE',
        },
        'SUCCESS'
      );

      const logs = auditLogService.getAuditLogs(mockHodCse);
      expect(logs.length).toBe(1);
      expect(logs[0].action).toBe('MENTOR_REASSIGNMENT');
      expect(logs[0].actorRole).toBe('hod');
      expect(logs[0].actorName).toBe(mockHodCse.name);
      expect(logs[0].details.departmentCode).toBe('CSE');
    });

    it('enforces multi-tenant isolation on audit log retrieval', async () => {
      // Log event for SMVEC
      await auditLogService.logEvent(mockHodCse, 'GEOFENCE_LOCATION_CREATE', 'LocationRecord', 'loc-1', {
        locationName: 'SMVEC Tech Lab',
      });

      // Log event for PEC
      await auditLogService.logEvent(mockAdminOtherCollege, 'GEOFENCE_LOCATION_CREATE', 'LocationRecord', 'loc-2', {
        locationName: 'PEC Innovation Center',
      });

      // SMVEC Admin can only view SMVEC audit logs
      const smvecLogs = auditLogService.getAuditLogs(mockAdminSmvec);
      expect(smvecLogs.every((l) => l.institutionId === canonicalizeInstitutionId('inst-smvec-001'))).toBe(true);

      // PEC Admin can only view PEC audit logs
      const pecLogs = auditLogService.getAuditLogs(mockAdminOtherCollege);
      expect(pecLogs.every((l) => l.institutionId === canonicalizeInstitutionId('inst-pec-002'))).toBe(true);
    });

    it('rejects regular students from inspecting administrative audit logs', () => {
      expect(() => auditLogService.getAuditLogs(mockStudentAlice)).toThrow(ForbiddenException);
    });
  });

  // =========================================================================
  // 6. Authorization & Tenant Isolation Boundaries Tests
  // =========================================================================
  describe('6. Authorization & Tenant Isolation Boundaries', () => {
    it('rejects student attempting to access another student\'s records', () => {
      const studentBobRecord: StudentRecord = {
        id: 'user-bob-002',
        studentId: '23CSE102',
        studentName: 'Bob Nathan',
        email: '23cse102@college.edu',
        phone: '+91 98401 22334',
        academicYear: '3rd Year',
        year: '3rd Year',
        departmentCode: 'CSE',
        dept: 'CSE',
        company: 'Zoho',
        mentor: 'Dr. Ramesh',
        mentorId: 'MENTOR_CSE_01',
        role: 'Intern',
        status: 'onTrack',
        accountStatus: 'active',
        progress: 50,
        hours: 80,
        work: 'Testing',
        institutionId: 'inst-smvec-001',
      };

      // Alice tries to query Bob's records -> ForbiddenException
      expect(() => {
        AuthorizationPolicy.validateStudentResourceAccess(mockStudentAlice, mockStudentBob.studentId, studentBobRecord);
      }).toThrow(ForbiddenException);

      // Alice accessing her own record -> Allowed
      expect(() => {
        AuthorizationPolicy.validateStudentResourceAccess(mockStudentAlice, mockStudentAlice.studentId);
      }).not.toThrow();
    });

    it('rejects mentor attempting to manage students in unauthorized department', () => {
      // Mentor is in ECE, target department is CSE
      expect(() => {
        AuthorizationPolicy.validateMentorScope(mockMentorEce, 'CSE');
      }).toThrow(ForbiddenException);

      // Mentor in CSE managing CSE department -> Allowed
      expect(() => {
        AuthorizationPolicy.validateMentorScope(mockMentorCse, 'CSE');
      }).not.toThrow();
    });

    it('rejects HOD attempting to manage another department', () => {
      // HOD is in CSE, target department is ECE
      expect(() => {
        AuthorizationPolicy.validateHodScope(mockHodCse, 'ECE');
      }).toThrow(ForbiddenException);

      // HOD managing own department -> Allowed
      expect(() => {
        AuthorizationPolicy.validateHodScope(mockHodCse, 'CSE');
      }).not.toThrow();
    });

    it('strictly prohibits cross-tenant access between distinct institutions', () => {
      // SMVEC Admin trying to access PEC institution resource -> ForbiddenException
      expect(() => {
        AuthorizationPolicy.validateInstitutionScope(mockAdminSmvec, 'inst-pec-002');
      }).toThrow(ForbiddenException);

      // SMVEC Admin accessing SMVEC resource -> Allowed
      expect(() => {
        AuthorizationPolicy.validateInstitutionScope(mockAdminSmvec, 'inst-smvec-001');
      }).not.toThrow();
    });
  });
});
