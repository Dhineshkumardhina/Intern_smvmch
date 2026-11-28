import { AuthUser } from '../auth/authUser';
import { AuthorizationPolicy, ForbiddenException } from '../auth/rbac/authorizationPolicy';
import { getSupabaseClient } from '../../lib/supabase';
import { StudentRecord, LocationChangeHistoryRecord, canonicalizeInstitutionId } from '../../data/initialData';
import { auditLogService } from '../audit/auditLogService';

export interface LocationRecord {
  id: string;
  institutionId?: string;
  locationName: string;
  companyName: string;
  address: string;
  latitude: number;
  longitude: number;
  geofenceRadiusMeters: number;
  internshipStartDate: string;
  internshipEndDate: string;
  monitoringStartTime: string;
  monitoringEndTime: string;
  departmentCode: string;
  status: 'active' | 'inactive' | 'pending_approval';
  isActive: boolean;
  createdBy?: string;
  createdAt?: string;
  updatedAt?: string;
  approvedBy?: string;
  approvedAt?: string;
  updatedBy?: string;
  isLocked?: boolean;
  lockedBy?: string;
  lockedAt?: string;
  isPermanentInstitutional?: boolean;
  mapsUrl?: string;
}

export const SMVMCH_CANONICAL_COORDINATES = {
  latitude: 11.9213856,
  longitude: 79.6282350,
  googleMapsUrl: 'https://maps.app.goo.gl/mscJ9XW8PCtCVoFj7',
  defaultRadiusMeters: 150.0,
  minRadiusMeters: 50.0,
  maxRadiusMeters: 1000.0,
} as const;

export const SMVMCH_PERMANENT_GEOFENCE_ID = 'loc-smvmch-permanent-001';

export const SMVMCH_PERMANENT_LOCATION: LocationRecord = {
  id: SMVMCH_PERMANENT_GEOFENCE_ID,
  institutionId: 'a0000000-0000-0000-0000-000000000002',
  locationName: 'Sri Manakula Vinayagar Medical College and Hospital (SMVMCH)',
  companyName: 'Sri Manakula Vinayagar Medical College and Hospital',
  address: 'Kalitheerthalkuppam, Madagadipet, Puducherry - 605 107',
  latitude: 11.9213856,
  longitude: 79.6282350,
  geofenceRadiusMeters: 150.0,
  internshipStartDate: '2026-01-01',
  internshipEndDate: '2026-12-31',
  monitoringStartTime: '08:00:00',
  monitoringEndTime: '18:00:00',
  departmentCode: 'ALL',
  status: 'active',
  isActive: true,
  createdBy: 'SMVMCH_INSTITUTIONAL_ADMIN',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-11-24T00:00:00Z',
  approvedBy: 'SMVMCH Governing Council & Dean',
  approvedAt: '2026-01-01T00:00:00Z',
  isLocked: true,
  isPermanentInstitutional: true,
  mapsUrl: 'https://maps.app.goo.gl/mscJ9XW8PCtCVoFj7',
  lockedBy: 'Institutional Governance Authority (SMVMCH)',
  lockedAt: '2026-11-24T00:00:00Z',
};

export const DUMMY_LOCATION_IDS = new Set([
  'c0000000-0000-0000-0000-000000000001',
  'c0000000-0000-0000-0000-000000000002',
  'c0000000-0000-0000-0000-000000000003',
  'c0000000-0000-0000-0000-000000000004',
]);

export const DEFAULT_LOCATIONS: LocationRecord[] = [
  SMVMCH_PERMANENT_LOCATION,
  {
    id: 'c0000000-0000-0000-0000-000000000001',
    institutionId: 'a0000000-0000-0000-0000-000000000001',
    locationName: 'TCS Siruseri Innovation Hub',
    companyName: 'Tata Consultancy Services',
    address: 'SIPCOT IT Park, Siruseri, Chennai, Tamil Nadu 603103',
    latitude: 12.8284,
    longitude: 80.2198,
    geofenceRadiusMeters: 200.0,
    internshipStartDate: '2026-01-05',
    internshipEndDate: '2026-06-30',
    monitoringStartTime: '09:00:00',
    monitoringEndTime: '18:00:00',
    departmentCode: 'CSEBS',
    status: 'active',
    isActive: true,
    createdBy: 'HOD_CSEBS',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    approvedBy: 'Dr. R. Senthamilselvan',
    approvedAt: '2026-01-02T10:00:00Z',
  },
  {
    id: 'c0000000-0000-0000-0000-000000000002',
    institutionId: 'a0000000-0000-0000-0000-000000000001',
    locationName: 'Zoho Estancia Global Technology Center',
    companyName: 'Zoho Corporation',
    address: 'Plot A1, Estancia IT Park, Vallancheri, GST Road, Chengalpattu, Tamil Nadu 603202',
    latitude: 12.8338,
    longitude: 80.0435,
    geofenceRadiusMeters: 250.0,
    internshipStartDate: '2026-01-05',
    internshipEndDate: '2026-06-30',
    monitoringStartTime: '09:00:00',
    monitoringEndTime: '17:30:00',
    departmentCode: 'IT',
    status: 'active',
    isActive: true,
    createdBy: 'HOD_IT',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    approvedBy: 'Dr. M. Sangeetha',
    approvedAt: '2026-01-02T10:00:00Z',
  },
  {
    id: 'c0000000-0000-0000-0000-000000000003',
    institutionId: 'a0000000-0000-0000-0000-000000000001',
    locationName: 'L&T Technology Services Engineering Hub',
    companyName: 'L&T Technology Services',
    address: 'DLF Cybercity, Mount Poonamallee Road, Manapakkam, Chennai, Tamil Nadu 600089',
    latitude: 13.0163,
    longitude: 80.1772,
    geofenceRadiusMeters: 150.0,
    internshipStartDate: '2026-01-10',
    internshipEndDate: '2026-06-30',
    monitoringStartTime: '08:30:00',
    monitoringEndTime: '17:00:00',
    departmentCode: 'ECE',
    status: 'active',
    isActive: true,
    createdBy: 'HOD_ECE',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    approvedBy: 'Dr. S. Jayakumar',
    approvedAt: '2026-01-03T11:00:00Z',
  },
  {
    id: 'c0000000-0000-0000-0000-000000000004',
    institutionId: 'a0000000-0000-0000-0000-000000000001',
    locationName: 'Renault Nissan Technology R&D Campus',
    companyName: 'Renault Nissan Technology Business Centre',
    address: 'Mahindra World City, Chengalpattu, Tamil Nadu 603004',
    latitude: 12.7215,
    longitude: 79.9926,
    geofenceRadiusMeters: 300.0,
    internshipStartDate: '2026-01-15',
    internshipEndDate: '2026-07-15',
    monitoringStartTime: '08:00:00',
    monitoringEndTime: '16:30:00',
    departmentCode: 'CSEBS',
    status: 'pending_approval',
    isActive: false,
    createdBy: 'HOD_CSEBS',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
];

const LOCATIONS_STORAGE_KEY = 'internpulse_locations_v1';
const LOCATIONS_HISTORY_STORAGE_KEY = 'internpulse_location_history_v1';

export const DEFAULT_LOCATION_HISTORY: LocationChangeHistoryRecord[] = [
  {
    id: 'lch-init-smvmch-001',
    locationId: SMVMCH_PERMANENT_GEOFENCE_ID,
    locationName: 'Sri Manakula Vinayagar Medical College and Hospital (SMVMCH)',
    changedById: 'SMVMCH_INSTITUTIONAL_ADMIN',
    changedByName: 'Institutional Governance Authority (SMVMCH)',
    changeType: 'approved',
    previousState: { status: 'pending_approval' },
    newState: { status: 'active', geofenceRadiusMeters: 150 },
    remarks: 'Canonical permanent institutional geofence provisioned at 11.9213856, 79.6282350 with 150m boundary.',
    changedAt: '2026-01-01T00:00:00Z',
  },
  {
    id: 'lch-init-001',
    locationId: 'c0000000-0000-0000-0000-000000000001',
    locationName: 'TCS Siruseri Innovation Hub',
    changedById: 'HOD_CSEBS',
    changedByName: 'Dr. V. Gomathi',
    changeType: 'approved',
    previousState: { status: 'pending_approval' },
    newState: { status: 'active', geofenceRadiusMeters: 200 },
    remarks: 'Approved institutional geofence boundary after site audit.',
    changedAt: '2026-01-02T10:00:00Z',
  },
  {
    id: 'lch-init-002',
    locationId: 'c0000000-0000-0000-0000-000000000002',
    locationName: 'Zoho Estancia Global Technology Center',
    changedById: 'HOD_IT',
    changedByName: 'Dr. M. Auxilia',
    changeType: 'approved',
    previousState: { status: 'pending_approval' },
    newState: { status: 'active', geofenceRadiusMeters: 250 },
    remarks: 'Zoho technology center approved for IT cohort.',
    changedAt: '2026-01-02T10:00:00Z',
  },
];

class LocationRepository {
  private locations: LocationRecord[] = [];
  private changeHistory: LocationChangeHistoryRecord[] = [];
  private listeners: Set<() => void> = new Set();

  constructor() {
    this.loadFromStorage();
  }

  private loadFromStorage(): void {
    try {
      if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
        this.locations = [...DEFAULT_LOCATIONS];
        this.changeHistory = [...DEFAULT_LOCATION_HISTORY];
        return;
      }
      const raw = localStorage.getItem(LOCATIONS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          // Remove dummy pre-seeded areas to give institutional users a clean slate
          this.locations = parsed.filter(l => !DUMMY_LOCATION_IDS.has(l.id));
        } else {
          this.locations = [];
        }
      } else {
        // Start clean in browser without dummy mock locations
        this.locations = [];
      }

      const rawHistory = localStorage.getItem(LOCATIONS_HISTORY_STORAGE_KEY);
      if (rawHistory) {
        const parsedHistory = JSON.parse(rawHistory);
        if (Array.isArray(parsedHistory)) {
          this.changeHistory = parsedHistory.filter(h => !DUMMY_LOCATION_IDS.has(h.locationId));
        } else {
          this.changeHistory = [];
        }
      } else {
        this.changeHistory = [];
      }

      // Ensure SMVMCH permanent institutional geofence is ALWAYS initialized and protected
      const permIdx = this.locations.findIndex(l => l.id === SMVMCH_PERMANENT_GEOFENCE_ID || l.isPermanentInstitutional);
      if (permIdx === -1) {
        this.locations.unshift({ ...SMVMCH_PERMANENT_LOCATION });
      } else {
        this.locations[permIdx] = {
          ...this.locations[permIdx],
          latitude: SMVMCH_CANONICAL_COORDINATES.latitude,
          longitude: SMVMCH_CANONICAL_COORDINATES.longitude,
          isLocked: true,
          isPermanentInstitutional: true,
          mapsUrl: SMVMCH_CANONICAL_COORDINATES.googleMapsUrl,
        };
      }
    } catch {
      this.locations = [{ ...SMVMCH_PERMANENT_LOCATION }];
      this.changeHistory = [...DEFAULT_LOCATION_HISTORY];
    }
  }

  private persistToStorage(): void {
    try {
      if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
      localStorage.setItem(LOCATIONS_STORAGE_KEY, JSON.stringify(this.locations));
      localStorage.setItem(LOCATIONS_HISTORY_STORAGE_KEY, JSON.stringify(this.changeHistory));
    } catch (err) {
      console.warn('Failed to persist locations to localStorage', err);
    }
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    this.listeners.forEach((l) => {
      try {
        l();
      } catch (err) {
        console.error('Error in location repository listener:', err);
      }
    });
  }

  public getLocations(departmentCode?: string, caller?: AuthUser): LocationRecord[] {
    let list = this.locations;
    if (caller && caller.role !== 'platform_super_admin') {
      const callerInst = canonicalizeInstitutionId(caller.institutionId || caller.college);
      list = list.filter(l => !l.institutionId || canonicalizeInstitutionId(l.institutionId) === callerInst);
    }

    if (!departmentCode || departmentCode === 'ALL') {
      return [...list];
    }
    const cleanDept = departmentCode.trim().toUpperCase();
    return list.filter((l) => (l.departmentCode || '').toUpperCase() === cleanDept);
  }

  public getApprovedLocations(departmentCode?: string, caller?: AuthUser): LocationRecord[] {
    return this.getLocations(departmentCode, caller).filter(
      (l) => l.status === 'active' && l.isActive
    );
  }

  public getLocationById(id: string, caller?: AuthUser): LocationRecord | null {
    const loc = this.locations.find((l) => l.id === id) || null;
    if (loc && caller && caller.role !== 'platform_super_admin') {
      const callerInst = canonicalizeInstitutionId(caller.institutionId || caller.college);
      const locInst = canonicalizeInstitutionId(loc.institutionId);
      if (locInst && callerInst && locInst !== callerInst) {
        throw new ForbiddenException(`Tenant Isolation Violation: Access denied to location '${loc.locationName}' belonging to another institution.`);
      }
    }
    return loc;
  }

  /**
   * Helper: Validate HOD authority for location governance
   */
  private assertHodAuthority(caller: AuthUser, departmentCode?: string): void {
    AuthorizationPolicy.validateIdentity(caller);
    if (caller.role !== 'hod' && caller.role !== 'admin' && caller.role !== 'super_admin' && caller.role !== 'platform_super_admin') {
      throw new ForbiddenException(
        `Security Violation: Only authorized HOD users can manage internship locations. Current role: '${caller.role}'`
      );
    }
    if (departmentCode && caller.role === 'hod') {
      const callerDept = (caller.departmentCode || caller.dept?.split(' ')[0] || '').trim().toUpperCase();
      const targetDept = departmentCode.trim().toUpperCase();
      if (targetDept !== 'ALL' && callerDept && targetDept) {
        if (callerDept !== targetDept && !callerDept.includes(targetDept) && !targetDept.includes(callerDept)) {
          throw new ForbiddenException(
            `Access denied. HOD of '${callerDept}' cannot manage internship locations for department '${targetDept}'.`
          );
        }
      }
    }
  }

  /**
   * Helper: Enforce tenant isolation on location mutations
   */
  private assertTenantAccess(loc: LocationRecord, caller: AuthUser): void {
    if (caller.role === 'platform_super_admin') return;
    const callerInst = canonicalizeInstitutionId(caller.institutionId || caller.college);
    const locInst = canonicalizeInstitutionId(loc.institutionId);
    if (locInst && callerInst && locInst !== callerInst) {
      throw new ForbiddenException(
        `Tenant Isolation Violation: Access denied to location '${loc.locationName}' belonging to another institution.`
      );
    }
  }

  /**
   * Helper: Throw on Supabase persistence errors so local state never diverges from DB
   */
  private throwIfSupabaseError(result: { error?: { message?: string } | null } | null | undefined, context: string): void {
    if (result && result.error) {
      throw new Error(`PERSISTENCE_FAILED (${context}): ${result.error.message || 'Unknown database error'}`);
    }
  }

  /**
   * 1. Create a new internship location
   */
  public async createLocation(
    locationData: Omit<LocationRecord, 'id' | 'createdAt' | 'updatedAt' | 'isActive' | 'status' | 'departmentCode'> & { 
      isActive?: boolean; 
      status?: LocationRecord['status']; 
      departmentCode?: string;
    },
    caller: AuthUser
  ): Promise<LocationRecord> {
    const dept = (locationData.departmentCode || caller.departmentCode || 'CSEBS').trim().toUpperCase();
    this.assertHodAuthority(caller, dept);

    // Validate coordinate ranges
    if (locationData.latitude < -90 || locationData.latitude > 90) {
      throw new Error('Latitude must be between -90 and 90 degrees.');
    }
    if (locationData.longitude < -180 || locationData.longitude > 180) {
      throw new Error('Longitude must be between -180 and 180 degrees.');
    }
    if (locationData.geofenceRadiusMeters < 20 || locationData.geofenceRadiusMeters > 5000) {
      throw new Error('Geofence radius must be between 20 meters and 5000 meters.');
    }
    if (locationData.monitoringEndTime <= locationData.monitoringStartTime) {
      throw new Error('Monitoring end time must be after monitoring start time.');
    }

    // Prevent duplicate permanent institutional geofences & enforce SMVMCH Single Location Policy
    const existingPermanent = this.locations.find(l => l.isPermanentInstitutional || l.id === SMVMCH_PERMANENT_GEOFENCE_ID);
    if (locationData.isPermanentInstitutional && existingPermanent) {
      throw new Error('DUPLICATE_PERMANENT_GEOFENCE: An immutable institutional geofence already exists for SMVMCH.');
    }
    const isSmvmchCaller =
      caller.college?.toUpperCase() === 'SMVMCH' ||
      caller.institutionCode?.toUpperCase() === 'SMVMCH';
    if (isSmvmchCaller && existingPermanent) {
      throw new Error('SINGLE_LOCATION_POLICY_VIOLATION: Exactly one permanent institutional geofence is permitted for SMVMCH. Alternate campus geofences are prohibited.');
    }

    const newId = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `loc_${Date.now()}`;
    const now = new Date().toISOString();
    const status: LocationRecord['status'] = locationData.status || 'pending_approval';
    const isActive = status === 'active';
    // Server-side authoritative institution resolution: Non-platform admins cannot spoof institutionId in payload
    const callerInst = canonicalizeInstitutionId(caller.institutionId || caller.college || 'inst-smvec-001');
    const instId = caller.role === 'platform_super_admin'
      ? canonicalizeInstitutionId(locationData.institutionId || callerInst)
      : callerInst;

    const newRecord: LocationRecord = {
      ...locationData,
      id: newId,
      institutionId: instId,
      departmentCode: dept,
      status: status,
      isActive: isActive,
      createdBy: caller.id,
      createdAt: now,
      updatedAt: now,
    };

    // Record creation history
    const historyEntry: LocationChangeHistoryRecord = {
      id: `lch-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      locationId: newId,
      locationName: newRecord.locationName,
      changedById: caller.id,
      changedByName: caller.name,
      changeType: 'created',
      previousState: undefined,
      newState: {
        status: newRecord.status,
        latitude: newRecord.latitude,
        longitude: newRecord.longitude,
        geofenceRadiusMeters: newRecord.geofenceRadiusMeters,
        departmentCode: newRecord.departmentCode,
      },
      remarks: `Location created for department ${dept} by ${caller.name}`,
      changedAt: now,
    };

    // Supabase persistence MUST succeed before mutating local state
    const client = getSupabaseClient();
    if (client) {
      const insertRes = await client.from('internship_locations').insert({
        id: newId,
        institution_id: instId,
        location_name: newRecord.locationName,
        company_name: newRecord.companyName,
        address: newRecord.address,
        latitude: newRecord.latitude,
        longitude: newRecord.longitude,
        geofence_radius_meters: newRecord.geofenceRadiusMeters,
        internship_start_date: newRecord.internshipStartDate,
        internship_end_date: newRecord.internshipEndDate,
        monitoring_start_time: newRecord.monitoringStartTime,
        monitoring_end_time: newRecord.monitoringEndTime,
        department_code: newRecord.departmentCode,
        status: newRecord.status,
        is_active: newRecord.isActive,
        created_by: caller.id,
      });
      this.throwIfSupabaseError(insertRes, 'createLocation.internship_locations');

      const historyRes = await client.from('location_change_history').insert({
        id: historyEntry.id,
        location_id: newId,
        changed_by: caller.id,
        change_type: historyEntry.changeType,
        new_state: historyEntry.newState,
        remarks: historyEntry.remarks,
      });
      this.throwIfSupabaseError(historyRes, 'createLocation.location_change_history');
    }

    this.locations.unshift(newRecord);
    this.changeHistory.unshift(historyEntry);
    this.persistToStorage();
    this.notify();

    auditLogService.logEvent(
      caller,
      'GEOFENCE_LOCATION_CREATE',
      'LocationRecord',
      newId,
      {
        locationName: newRecord.locationName,
        companyName: newRecord.companyName,
        geofenceRadiusMeters: newRecord.geofenceRadiusMeters,
        departmentCode: newRecord.departmentCode,
      },
      'SUCCESS'
    ).catch(() => {});

    return newRecord;
  }

  /**
   * 2. Edit an existing internship location
   */
  public async editLocation(
    id: string,
    updates: Partial<Omit<LocationRecord, 'id' | 'createdAt'>>,
    caller: AuthUser,
    changeRemarks?: string
  ): Promise<LocationRecord> {
    const index = this.locations.findIndex((l) => l.id === id);
    if (index === -1) {
      throw new Error(`Location with id ${id} not found.`);
    }

    const current = this.locations[index];
    this.assertHodAuthority(caller, current.departmentCode);
    this.assertTenantAccess(current, caller);

    if (current.isPermanentInstitutional || current.id === SMVMCH_PERMANENT_GEOFENCE_ID) {
      // The canonical SMVMCH institutional geofence: coordinates, identity, mapsUrl, and active status are strictly immutable
      const latChanged = updates.latitude !== undefined && Math.abs(updates.latitude - current.latitude) > 0.000001;
      const lngChanged = updates.longitude !== undefined && Math.abs(updates.longitude - current.longitude) > 0.000001;
      const idChanged = (updates as any).id !== undefined && (updates as any).id !== current.id;
      const instChanged = updates.institutionId !== undefined && updates.institutionId !== current.institutionId;
      const permChanged = updates.isPermanentInstitutional !== undefined && updates.isPermanentInstitutional !== true;
      const lockChanged = updates.isLocked !== undefined && updates.isLocked !== true;
      const mapsChanged = updates.mapsUrl !== undefined && updates.mapsUrl !== SMVMCH_CANONICAL_COORDINATES.googleMapsUrl;
      const nameChanged = updates.locationName !== undefined && updates.locationName !== current.locationName;
      const statusChanged = updates.status !== undefined && updates.status !== 'active';
      const activeChanged = updates.isActive !== undefined && updates.isActive !== true;

      if (latChanged || lngChanged || idChanged || instChanged || permChanged || lockChanged || mapsChanged || nameChanged || statusChanged || activeChanged) {
        throw new Error(
          `CANNOT_MODIFY_PERMANENT_COORDINATES: Canonical coordinates (${current.latitude.toFixed(7)}, ${current.longitude.toFixed(7)}), institutional identity, and active status of SMVMCH permanent institutional geofence are immutable.`
        );
      }

      if (updates.geofenceRadiusMeters !== undefined && updates.geofenceRadiusMeters !== current.geofenceRadiusMeters) {
        return this.updateGeofenceRadius(id, updates.geofenceRadiusMeters, changeRemarks || '', caller);
      }

      // Preserve exact canonical coordinates and permanent properties
      updates.latitude = SMVMCH_CANONICAL_COORDINATES.latitude;
      updates.longitude = SMVMCH_CANONICAL_COORDINATES.longitude;
      updates.isLocked = true;
      updates.isPermanentInstitutional = true;
      updates.mapsUrl = SMVMCH_CANONICAL_COORDINATES.googleMapsUrl;
      updates.status = 'active';
      updates.isActive = true;
    } else if (current.isLocked) {
      // The area geofence (coordinates & radius) is permanently locked; other fields remain editable
      const latChanged = updates.latitude !== undefined && Math.abs(updates.latitude - current.latitude) > 0.000001;
      const lngChanged = updates.longitude !== undefined && Math.abs(updates.longitude - current.longitude) > 0.000001;
      const radiusChanged = updates.geofenceRadiusMeters !== undefined && updates.geofenceRadiusMeters !== current.geofenceRadiusMeters;

      if (latChanged || lngChanged || radiusChanged) {
        throw new Error(
          `Geofence perimeter is permanently locked for '${current.locationName}'. Coordinates (${current.latitude.toFixed(6)}, ${current.longitude.toFixed(6)}) and radius (${current.geofenceRadiusMeters}m) cannot be changed. Other details are fully editable.`
        );
      }

      // Preserve exact locked geofence perimeter
      updates.latitude = current.latitude;
      updates.longitude = current.longitude;
      updates.geofenceRadiusMeters = current.geofenceRadiusMeters;
    }

    if (updates.latitude !== undefined && (updates.latitude < -90 || updates.latitude > 90)) {
      throw new Error('Latitude must be between -90 and 90 degrees.');
    }
    if (updates.longitude !== undefined && (updates.longitude < -180 || updates.longitude > 180)) {
      throw new Error('Longitude must be between -180 and 180 degrees.');
    }
    if (updates.geofenceRadiusMeters !== undefined && (updates.geofenceRadiusMeters < 20 || updates.geofenceRadiusMeters > 5000)) {
      throw new Error('Geofence radius must be between 20 meters and 5000 meters.');
    }

    const now = new Date().toISOString();
    const newStatus = updates.status || current.status;
    const newIsActive = updates.isActive !== undefined ? updates.isActive : (updates.status ? updates.status === 'active' : current.isActive);

    const updatedRecord: LocationRecord = {
      ...current,
      ...updates,
      status: newStatus,
      isActive: newIsActive,
      updatedBy: caller.id,
      updatedAt: now,
    };

    let cType: LocationChangeHistoryRecord['changeType'] = 'metadata_updated';
    if (updates.status === 'active' && current.status !== 'active') {
      cType = 'approved';
    } else if (updates.status && updates.status !== current.status) {
      cType = 'status_changed';
    } else if (updates.geofenceRadiusMeters && updates.geofenceRadiusMeters !== current.geofenceRadiusMeters) {
      cType = 'geofence_updated';
    } else if ((updates.latitude && updates.latitude !== current.latitude) || (updates.longitude && updates.longitude !== current.longitude)) {
      cType = 'coordinates_updated';
    }

    const historyEntry: LocationChangeHistoryRecord = {
      id: `lch-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      locationId: id,
      locationName: updatedRecord.locationName,
      changedById: caller.id,
      changedByName: caller.name,
      changeType: cType,
      previousState: {
        status: current.status,
        latitude: current.latitude,
        longitude: current.longitude,
        geofenceRadiusMeters: current.geofenceRadiusMeters,
      },
      newState: {
        status: updatedRecord.status,
        latitude: updatedRecord.latitude,
        longitude: updatedRecord.longitude,
        geofenceRadiusMeters: updatedRecord.geofenceRadiusMeters,
      },
      remarks: changeRemarks || `Location updated by ${caller.name}`,
      changedAt: now,
    };

    // Supabase persistence MUST succeed before mutating local state
    const client = getSupabaseClient();
    if (client) {
      const updateRes = await client
        .from('internship_locations')
        .update({
          location_name: updatedRecord.locationName,
          company_name: updatedRecord.companyName,
          address: updatedRecord.address,
          latitude: updatedRecord.latitude,
          longitude: updatedRecord.longitude,
          geofence_radius_meters: updatedRecord.geofenceRadiusMeters,
          internship_start_date: updatedRecord.internshipStartDate,
          internship_end_date: updatedRecord.internshipEndDate,
          monitoring_start_time: updatedRecord.monitoringStartTime,
          monitoring_end_time: updatedRecord.monitoringEndTime,
          department_code: updatedRecord.departmentCode,
          status: updatedRecord.status,
          is_active: updatedRecord.isActive,
          approved_by: updatedRecord.approvedBy,
          approved_at: updatedRecord.approvedAt,
          updated_at: now,
        })
        .eq('id', id);
      this.throwIfSupabaseError(updateRes, 'editLocation.internship_locations');

      const historyRes = await client.from('location_change_history').insert({
        id: historyEntry.id,
        location_id: id,
        changed_by: caller.id,
        change_type: historyEntry.changeType,
        previous_state: historyEntry.previousState,
        new_state: historyEntry.newState,
        remarks: historyEntry.remarks,
      });
      this.throwIfSupabaseError(historyRes, 'editLocation.location_change_history');
    }

    this.locations[index] = updatedRecord;
    this.changeHistory.unshift(historyEntry);
    this.persistToStorage();
    this.notify();

    auditLogService.logEvent(
      caller,
      'GEOFENCE_LOCATION_UPDATE',
      'LocationRecord',
      id,
      {
        locationName: updatedRecord.locationName,
        geofenceRadiusMeters: updatedRecord.geofenceRadiusMeters,
        status: updatedRecord.status,
        departmentCode: updatedRecord.departmentCode,
        changeRemarks,
      },
      'SUCCESS'
    ).catch(() => {});

    return updatedRecord;
  }

  /**
   * 3. Activate and deactivate locations
   */
  public async toggleLocationStatus(id: string, caller: AuthUser): Promise<LocationRecord> {
    const loc = this.getLocationById(id);
    if (!loc) throw new Error(`Location with id ${id} not found.`);
    this.assertHodAuthority(caller, loc.departmentCode);

    const nextStatus = loc.status === 'active' ? 'inactive' : 'active';
    return this.editLocation(id, { status: nextStatus, isActive: nextStatus === 'active' }, caller, `Status toggled to ${nextStatus}`);
  }

  /**
   * 4. Approve internship location
   */
  public async approveLocation(id: string, caller: AuthUser): Promise<LocationRecord> {
    const loc = this.getLocationById(id);
    if (!loc) throw new Error(`Location with id ${id} not found.`);
    this.assertHodAuthority(caller, loc.departmentCode);

    const now = new Date().toISOString();
    return this.editLocation(
      id,
      {
        status: 'active',
        isActive: true,
        approvedBy: caller.name || caller.id,
        approvedAt: now,
      },
      caller,
      `Location approved and activated by ${caller.name}`
    );
  }

  /**
   * 5. View assigned students for a location
   */
  public getAssignedStudents(location: LocationRecord, allStudents: StudentRecord[]): StudentRecord[] {
    const locName = (location.locationName || '').toLowerCase();
    const compName = (location.companyName || '').toLowerCase();

    return allStudents.filter((s) => {
      const studentComp = (s.company || '').toLowerCase();
      return (
        studentComp === compName ||
        studentComp === locName ||
        (locName && studentComp.includes(locName)) ||
        (compName && studentComp.includes(compName))
      );
    });
  }

  /**
   * 6. Query location change history audit log
   */
  public getLocationChangeHistory(locationId?: string, caller?: AuthUser): LocationChangeHistoryRecord[] {
    if (caller !== undefined) {
      AuthorizationPolicy.validateIdentity(caller);
      if (caller.role === 'student') {
        throw new ForbiddenException('Access denied. Students cannot inspect location change audit history.');
      }
    }

    if (locationId) {
      const loc = this.getLocationById(locationId);
      if (loc && caller && caller.role === 'hod') {
        const callerDept = (caller.departmentCode || caller.dept?.split(' ')[0] || '').trim().toUpperCase();
        if (callerDept && callerDept !== loc.departmentCode.toUpperCase()) {
          throw new ForbiddenException(`Access denied. HOD of '${callerDept}' cannot view history for location in '${loc.departmentCode}'.`);
        }
      }
      return this.changeHistory.filter((h) => h.locationId === locationId);
    }

    if (caller && caller.role === 'hod') {
      const callerDept = (caller.departmentCode || caller.dept?.split(' ')[0] || '').trim().toUpperCase();
      const deptLocIds = new Set(this.locations.filter((l) => l.departmentCode.toUpperCase() === callerDept).map((l) => l.id));
      return this.changeHistory.filter((h) => deptLocIds.has(h.locationId));
    }

    return [...this.changeHistory];
  }

  /**
   * 7. Delete an internship location
   */
  public async deleteLocation(id: string, caller: AuthUser): Promise<void> {
    const index = this.locations.findIndex((l) => l.id === id);
    if (index === -1) {
      throw new Error(`Location with id ${id} not found.`);
    }

    const loc = this.locations[index];
    if (loc.isPermanentInstitutional || loc.id === SMVMCH_PERMANENT_GEOFENCE_ID) {
      throw new Error(`CANNOT_DELETE_PERMANENT_GEOFENCE: Permanent institutional geofence for Sri Manakula Vinayagar Medical College and Hospital (SMVMCH) cannot be deleted under any circumstances.`);
    }
    if (loc.isLocked) {
      throw new Error(`Cannot delete: Location '${loc.locationName}' is permanently locked by institutional governance (${loc.lockedBy || 'HOD'}).`);
    }

    this.assertHodAuthority(caller, loc.departmentCode);
    this.assertTenantAccess(loc, caller);

    const now = new Date().toISOString();
    const historyEntry: LocationChangeHistoryRecord = {
      id: `lch-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      locationId: id,
      locationName: loc.locationName,
      changedById: caller.id,
      changedByName: caller.name,
      changeType: 'status_changed',
      previousState: { status: loc.status },
      newState: { status: 'deleted' as any },
      remarks: `Location deleted by ${caller.name}`,
      changedAt: now,
    };

    const client = getSupabaseClient();
    if (client) {
      const delRes = await client.from('internship_locations').delete().eq('id', id);
      this.throwIfSupabaseError(delRes, 'deleteLocation.internship_locations');

      const historyRes = await client.from('location_change_history').insert({
        id: historyEntry.id,
        location_id: id,
        changed_by: caller.id,
        change_type: historyEntry.changeType,
        previous_state: historyEntry.previousState,
        new_state: historyEntry.newState,
        remarks: historyEntry.remarks,
      });
      this.throwIfSupabaseError(historyRes, 'deleteLocation.location_change_history');
    }

    this.changeHistory.unshift(historyEntry);
    this.locations.splice(index, 1);
    this.persistToStorage();
    this.notify();

    auditLogService.logEvent(
      caller,
      'GEOFENCE_LOCATION_DELETE',
      'LocationRecord',
      id,
      {
        locationName: loc.locationName,
        departmentCode: loc.departmentCode,
      },
      'SUCCESS'
    ).catch(() => {});
  }

  /**
   * 8. Permanently lock a geofence location
   * Once locked, coordinates, radius, and settings cannot be edited or deleted by anyone.
   */
  public async lockLocationPermanently(id: string, caller: AuthUser): Promise<LocationRecord> {
    const index = this.locations.findIndex((l) => l.id === id);
    if (index === -1) {
      throw new Error(`Location with id ${id} not found.`);
    }

    const current = this.locations[index];
    if (current.isPermanentInstitutional || current.id === SMVMCH_PERMANENT_GEOFENCE_ID) {
      throw new Error(`Location '${current.locationName}' is already the permanent institutional geofence and is inherently locked.`);
    }
    if (current.isLocked) {
      throw new Error(`Location '${current.locationName}' is already permanently locked.`);
    }

    this.assertHodAuthority(caller, current.departmentCode);

    const now = new Date().toISOString();
    const updatedRecord: LocationRecord = {
      ...current,
      isLocked: true,
      lockedBy: caller.name || caller.id,
      lockedAt: now,
      updatedBy: caller.id,
      updatedAt: now,
    };

    this.locations[index] = updatedRecord;

    const historyEntry: LocationChangeHistoryRecord = {
      id: `lch-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      locationId: id,
      locationName: updatedRecord.locationName,
      changedById: caller.id,
      changedByName: caller.name,
      changeType: 'metadata_updated',
      previousState: { isLocked: false },
      newState: { isLocked: true, lockedBy: caller.name, lockedAt: now },
      remarks: `Geofence perimeter permanently locked by ${caller.name}`,
      changedAt: now,
    };

    const client = getSupabaseClient();
    if (client) {
      const lockRes = await client
        .from('internship_locations')
        .update({
          is_locked: true,
          locked_by: caller.id,
          locked_at: now,
          updated_at: now,
        })
        .eq('id', id);
      this.throwIfSupabaseError(lockRes, 'lockLocationPermanently.internship_locations');

      const historyRes = await client.from('location_change_history').insert({
        id: historyEntry.id,
        location_id: id,
        changed_by: caller.id,
        change_type: historyEntry.changeType,
        previous_state: historyEntry.previousState,
        new_state: historyEntry.newState,
        remarks: historyEntry.remarks,
      });
      this.throwIfSupabaseError(historyRes, 'lockLocationPermanently.location_change_history');
    }

    this.locations[index] = updatedRecord;
    this.changeHistory.unshift(historyEntry);
    this.persistToStorage();
    this.notify();

    return updatedRecord;
  }

  /**
   * Dedicated method for authorized HOD administrators to adjust the geofence radius.
   * Coordinates remain strictly immutable. Every change requires an audit trail with mandatory reason.
   */
  public async updateGeofenceRadius(
    locationId: string,
    newRadiusMeters: number,
    changeReason: string,
    caller: AuthUser
  ): Promise<LocationRecord> {
    const index = this.locations.findIndex((l) => l.id === locationId);
    if (index === -1) {
      throw new Error(`Location with id ${locationId} not found.`);
    }

    const current = this.locations[index];
    const isPermanent = Boolean(current.isPermanentInstitutional || locationId === SMVMCH_PERMANENT_GEOFENCE_ID);

    // Authorization:
    // - Permanent SMVMCH geofence: strictly SMVMCH HOD administrators only
    // - Other locations: HOD, admin, super_admin, or platform_super_admin with tenant/dept authority
    AuthorizationPolicy.validateIdentity(caller);
    this.assertTenantAccess(current, caller);
    if (isPermanent) {
      if (caller.role !== 'hod') {
        throw new ForbiddenException(
          `Access denied. Only authorized SMVMCH HOD administrators can modify the permanent geofence radius. Current role: '${caller.role}'`
        );
      }
    } else {
      this.assertHodAuthority(caller, current.departmentCode);
    }

    // Bounds validation: Permanent institutional geofence strictly enforced between 50m and 1000m
    const minRadius = isPermanent ? 50 : 20;
    const maxRadius = isPermanent ? 1000 : 5000;
    if (isNaN(newRadiusMeters) || newRadiusMeters < minRadius || newRadiusMeters > maxRadius) {
      throw new Error(`INVALID_GEOFENCE_RADIUS: Geofence radius must be between ${minRadius}m and ${maxRadius}m. Supplied: ${newRadiusMeters}m`);
    }

    // Change justification validation
    if (!changeReason || changeReason.trim().length < 5) {
      throw new Error('CHANGE_REASON_REQUIRED: A descriptive justification (minimum 5 characters) is required for radius adjustment.');
    }

    const previousRadius = current.geofenceRadiusMeters;
    const now = new Date().toISOString();

    const updatedRecord: LocationRecord = {
      ...current,
      geofenceRadiusMeters: Number(newRadiusMeters),
      updatedBy: caller.id,
      updatedAt: now,
    };

    // If permanent institutional geofence, strictly ensure canonical coordinates are intact
    if (isPermanent) {
      updatedRecord.latitude = SMVMCH_CANONICAL_COORDINATES.latitude;
      updatedRecord.longitude = SMVMCH_CANONICAL_COORDINATES.longitude;
      updatedRecord.isLocked = true;
      updatedRecord.isPermanentInstitutional = true;
      updatedRecord.mapsUrl = SMVMCH_CANONICAL_COORDINATES.googleMapsUrl;
    }

    const historyEntry: LocationChangeHistoryRecord = {
      id: `lch-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      locationId,
      locationName: current.locationName,
      changedById: caller.id,
      changedByName: caller.name,
      changeType: 'geofence_updated',
      previousState: {
        status: current.status,
        latitude: current.latitude,
        longitude: current.longitude,
        geofenceRadiusMeters: previousRadius,
      },
      newState: {
        status: current.status,
        latitude: updatedRecord.latitude,
        longitude: updatedRecord.longitude,
        geofenceRadiusMeters: updatedRecord.geofenceRadiusMeters,
      },
      remarks: `Geofence radius updated from ${previousRadius}m to ${newRadiusMeters}m: ${changeReason.trim()}`,
      changedAt: now,
    };

    // Supabase persistence MUST succeed before mutating local state
    const client = getSupabaseClient();
    if (client) {
      const updateRes = await client
        .from('internship_locations')
        .update({
          geofence_radius_meters: Number(newRadiusMeters),
          updated_at: now,
          updated_by: caller.id,
        })
        .eq('id', locationId);
      this.throwIfSupabaseError(updateRes, 'updateGeofenceRadius.internship_locations');

      const historyRes = await client.from('location_change_history').insert({
        id: historyEntry.id,
        location_id: locationId,
        changed_by: caller.id,
        change_type: historyEntry.changeType,
        previous_state: historyEntry.previousState,
        new_state: historyEntry.newState,
        remarks: historyEntry.remarks,
      });
      this.throwIfSupabaseError(historyRes, 'updateGeofenceRadius.location_change_history');
    }

    this.locations[index] = updatedRecord;
    this.changeHistory.unshift(historyEntry);
    this.persistToStorage();
    this.notify();

    auditLogService.logEvent(
      caller,
      'GEOFENCE_RADIUS_UPDATE',
      'LocationRecord',
      locationId,
      {
        locationName: current.locationName,
        previousRadiusMeters: previousRadius,
        newRadiusMeters: Number(newRadiusMeters),
        changeReason: changeReason.trim(),
        isPermanentInstitutional: Boolean(current.isPermanentInstitutional),
      },
      'SUCCESS'
    ).catch(() => {});

    return updatedRecord;
  }

  /**
   * Helper to retrieve the permanent institutional geofence record for SMVMCH
   */
  public getPermanentInstitutionalGeofence(): LocationRecord {
    const permanent = this.locations.find((l) => l.isPermanentInstitutional || l.id === SMVMCH_PERMANENT_GEOFENCE_ID);
    return permanent || { ...SMVMCH_PERMANENT_LOCATION };
  }

  /**
   * 9. Remove dummy/mock locations (e.g. TCS Siruseri, Zoho Estancia, L&T, Renault)
   */
  public removeDummyLocations(caller?: AuthUser): void {
    this.locations = this.locations.filter((l) => !DUMMY_LOCATION_IDS.has(l.id));
    this.changeHistory = this.changeHistory.filter((h) => !DUMMY_LOCATION_IDS.has(h.locationId));
    this.persistToStorage();
    this.notify();
  }

  public resetToDefaults(): void {
    this.locations = DEFAULT_LOCATIONS.map(l => ({ ...l }));
    this.changeHistory = DEFAULT_LOCATION_HISTORY.map(h => ({ ...h }));
    this.persistToStorage();
    this.notify();
  }
}

export const locationRepository = new LocationRepository();
