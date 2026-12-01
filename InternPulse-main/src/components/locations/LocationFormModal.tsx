import React, { useState, useEffect } from 'react';
import { X, Building2, MapPin, Clock, Calendar, ShieldCheck, CheckCircle2, Lock, AlertTriangle, ExternalLink } from 'lucide-react';
import { LocationRecord } from '../../core/repository/locationRepository';
import { InteractiveGeofenceMap } from './InteractiveGeofenceMap';
import { AuthUser } from '../../core/auth/authUser';
import { internshipRepository } from '../../core/repository/internshipRepository';

interface LocationFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (data: any) => Promise<void>;
  initialData?: LocationRecord | null;
  currentUser: AuthUser;
}

const RADIUS_PRESETS = [50, 100, 150, 200, 300, 500, 1000];

export const LocationFormModal: React.FC<LocationFormModalProps> = ({
  isOpen,
  onClose,
  onSave,
  initialData,
  currentUser,
}) => {
  const isEditing = Boolean(initialData);
  const isPermanent = Boolean(initialData?.isPermanentInstitutional || initialData?.id === 'loc-smvmch-permanent-001');
  const isLocked = Boolean(initialData?.isLocked) || isPermanent;
  const isRadiusLocked = isLocked && currentUser.role !== 'hod';

  const [locationName, setLocationName] = useState(initialData?.locationName || '');
  const [companyName, setCompanyName] = useState(initialData?.companyName || '');
  const [address, setAddress] = useState(initialData?.address || '');
  const [latitude, setLatitude] = useState(initialData?.latitude || 11.9416);
  const [longitude, setLongitude] = useState(initialData?.longitude || 79.8083);
  const [geofenceRadiusMeters, setGeofenceRadiusMeters] = useState(initialData?.geofenceRadiusMeters || 150);
  const [internshipStartDate, setInternshipStartDate] = useState(initialData?.internshipStartDate || '2026-01-05');
  const [internshipEndDate, setInternshipEndDate] = useState(initialData?.internshipEndDate || '2026-06-30');
  const [monitoringStartTime, setMonitoringStartTime] = useState(initialData?.monitoringStartTime || '09:00:00');
  const availableDepartments = [
    'ALL',
    ...internshipRepository.getAllDepartments(currentUser).map((d) => d.code),
  ];
  const [monitoringEndTime, setMonitoringEndTime] = useState(initialData?.monitoringEndTime || '17:30:00');
  const [departmentCode, setDepartmentCode] = useState(initialData?.departmentCode || currentUser.departmentCode || 'ALL');
  const [status, setStatus] = useState<LocationRecord['status']>(initialData?.status || 'active');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Synchronize state when initialData changes or modal opens
  useEffect(() => {
    if (isOpen) {
      if (initialData) {
        setLocationName(initialData.locationName);
        setCompanyName(initialData.companyName);
        setAddress(initialData.address);
        setLatitude(initialData.latitude);
        setLongitude(initialData.longitude);
        setGeofenceRadiusMeters(initialData.geofenceRadiusMeters);
        setInternshipStartDate(initialData.internshipStartDate);
        setInternshipEndDate(initialData.internshipEndDate);
        setMonitoringStartTime(initialData.monitoringStartTime);
        setMonitoringEndTime(initialData.monitoringEndTime);
        setDepartmentCode(initialData.departmentCode || currentUser.departmentCode || 'ALL');
        setStatus(initialData.status || 'active');
      } else {
        setLocationName('');
        setCompanyName('');
        setAddress('');
        setLatitude(11.9416);
        setLongitude(79.8083);
        setGeofenceRadiusMeters(150);
        setInternshipStartDate('2026-01-05');
        setInternshipEndDate('2026-06-30');
        setMonitoringStartTime('09:00:00');
        setMonitoringEndTime('17:30:00');
        setDepartmentCode(currentUser.departmentCode || 'ALL');
        setStatus('active');
      }
      setErrorMessage(null);
    }
  }, [initialData, isOpen, currentUser]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    // Form Validations
    if (!locationName.trim()) {
      setErrorMessage('Location / Workplace Name is required.');
      return;
    }
    if (!companyName.trim()) {
      setErrorMessage('Company / Host Organization Name is required.');
      return;
    }
    if (!address.trim()) {
      setErrorMessage('Physical street address is required.');
      return;
    }
    if (monitoringEndTime <= monitoringStartTime) {
      setErrorMessage('Monitoring End Time must be later than Monitoring Start Time.');
      return;
    }
    if (internshipEndDate < internshipStartDate) {
      setErrorMessage('Internship End Date must be on or after Start Date.');
      return;
    }

    // Geofence values: if locked, keep coordinates locked, but allow HOD to adjust radius
    const finalLat = isLocked && initialData ? initialData.latitude : Number(latitude);
    const finalLng = isLocked && initialData ? initialData.longitude : Number(longitude);
    const finalRadius = (isLocked && initialData && currentUser.role !== 'hod')
      ? initialData.geofenceRadiusMeters
      : Number(geofenceRadiusMeters);

    if (isNaN(finalLat) || finalLat < -90 || finalLat > 90) {
      setErrorMessage('Latitude must be between -90 and 90 degrees.');
      return;
    }
    if (isNaN(finalLng) || finalLng < -180 || finalLng > 180) {
      setErrorMessage('Longitude must be between -180 and 180 degrees.');
      return;
    }
    if (isNaN(finalRadius) || finalRadius < 20 || finalRadius > 5000) {
      setErrorMessage('Geofence Radius must be between 20 meters and 5000 meters.');
      return;
    }

    try {
      setIsSubmitting(true);
      await onSave({
        locationName: locationName.trim(),
        companyName: companyName.trim(),
        address: address.trim(),
        latitude: finalLat,
        longitude: finalLng,
        geofenceRadiusMeters: finalRadius,
        internshipStartDate,
        internshipEndDate,
        monitoringStartTime,
        monitoringEndTime,
        departmentCode,
        status,
        isActive: status === 'active',
      });
      onClose();
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to save internship location.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[1000] bg-black/60  flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-3xl w-full border border-neutral-200 shadow-lg overflow-hidden my-8 animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="p-5 border-b border-neutral-200 flex items-center justify-between bg-neutral-50">
          <div className="flex items-center space-x-3">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center text-white shadow-xs ${isLocked ? 'bg-neutral-900' : 'bg-neutral-900'}`}>
              {isLocked ? <Lock className="w-5 h-5" /> : <MapPin className="w-5 h-5" />}
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h3 className="font-bold text-lg text-neutral-900">
                  {isEditing ? (isPermanent ? 'SMVMCH Institutional Geofence' : (isLocked ? 'Edit Facility Details' : 'Edit Geofence Location')) : 'Configure New Geofence Location'}
                </h3>
                {isPermanent ? (
                  <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-neutral-100 text-neutral-800 border border-neutral-300 flex items-center space-x-1">
                    <Lock className="w-3 h-3 text-neutral-900 inline" />
                    <span>Permanent Institutional Geofence</span>
                  </span>
                ) : isLocked ? (
                  <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-neutral-100 text-neutral-800 border border-neutral-300 flex items-center space-x-1">
                    <Lock className="w-3 h-3 text-neutral-900 inline" />
                    <span>Geofence Area Locked</span>
                  </span>
                ) : null}
              </div>
              <p className="text-xs text-neutral-500">
                PostGIS Ellipsoidal Geofencing • Sri Manakula Vinayagar Medical College &amp; Hospital (SMVMCH)
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg border border-neutral-200 bg-white text-neutral-500 hover:bg-neutral-100 flex items-center justify-center transition-all"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-6 max-h-[80vh] overflow-y-auto">
          {isPermanent ? (
            <div className="p-4 bg-neutral-50 border border-neutral-300 rounded-xl text-neutral-950 text-xs flex items-start space-x-2.5">
              <Lock className="w-4 h-4 text-neutral-900 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-bold">Permanent Institutional Location: Sri Manakula Vinayagar Medical College and Hospital (SMVMCH)</p>
                <p className="text-[11px] text-neutral-800">
                  Canonical Coordinates: <code className="bg-neutral-100 px-1 py-0.5 rounded font-mono font-bold text-neutral-900">11.9213856, 79.6282350</code>. These coordinates are permanently locked by institutional governance.
                  <a
                    href="https://maps.app.goo.gl/mscJ9XW8PCtCVoFj7"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ml-2 font-bold underline inline-flex items-center space-x-1 text-neutral-800 hover:text-neutral-900"
                  >
                    <span>View on Google Maps</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </p>
              </div>
            </div>
          ) : isLocked ? (
            <div className="p-4 bg-neutral-50 border border-neutral-300 rounded-xl text-neutral-950 text-xs flex items-start space-x-2.5">
              <Lock className="w-4 h-4 text-neutral-900 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Geofence Area Permanently Locked</p>
                <p className="text-[11px] text-neutral-800 mt-0.5">
                  The circular perimeter coordinates and radius are locked permanently by {initialData?.lockedBy || 'HOD'}{initialData?.lockedAt ? ` on ${new Date(initialData.lockedAt).toLocaleDateString()}` : ''}.
                  All other workplace details (name, company, address, hours, dates, department) are fully editable below.
                </p>
              </div>
            </div>
          ) : null}

          {errorMessage && (
            <div className="p-3.5 bg-neutral-50 border border-neutral-200 text-neutral-800 rounded-xl text-xs font-semibold flex items-center space-x-2">
              <AlertTriangle className="w-4 h-4 text-neutral-900 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Section 1: Basic Identifiers - ALWAYS EDITABLE */}
          <div className="space-y-4">
            <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-600 flex items-center space-x-1.5 border-b border-neutral-200 pb-1.5">
              <Building2 className="w-4 h-4 text-neutral-900" />
              <span>1. Host Facility & Organization</span>
            </h4>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-neutral-800 mb-1">
                  Location / Workplace Name <span className="text-neutral-700">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. SMVMCH Clinical Wing / Rural Health Centre"
                  value={locationName}
                  onChange={(e) => setLocationName(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-neutral-200 bg-white focus:outline-none focus:border-[#3A4482]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-800 mb-1">
                  Company / Host Organization <span className="text-neutral-700">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Sri Manakula Vinayagar Medical College & Hospital"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-neutral-200 bg-white focus:outline-none focus:border-[#3A4482]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-800 mb-1">
                Full Physical Workplace Address <span className="text-neutral-700">*</span>
              </label>
              <textarea
                required
                rows={2}
                placeholder="Street address, Hospital / Health Centre name, City, State, Postal Code"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-neutral-200 bg-white focus:outline-none focus:border-[#3A4482]"
              />
            </div>
          </div>

          {/* Section 2: Interactive Geofence Map & Boundary Configuration */}
          <div className="space-y-3">
            <div className="flex items-center justify-between border-b border-neutral-200 pb-1.5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-600 flex items-center space-x-1.5">
                <MapPin className="w-4 h-4 text-neutral-900" />
                <span>2. Geofence Perimeter & GPS Coordinates</span>
              </h4>
              {isLocked && (
                <span className="text-[10px] font-bold text-neutral-800 bg-neutral-100 border border-neutral-300 px-2 py-0.5 rounded-full flex items-center space-x-1">
                  <Lock className="w-3 h-3 text-neutral-900" />
                  <span>Area Locked</span>
                </span>
              )}
            </div>

            <p className="text-xs text-neutral-500">
              {isLocked
                ? 'This circular geofence boundary is permanently locked. The GPS centerpoint and perimeter radius cannot be altered.'
                : 'Click anywhere on the map or drag the blue pin to position the geofence centerpoint. Use the radius controls below to define the allowed perimeter area.'}
            </p>

            <InteractiveGeofenceMap
              latitude={latitude}
              longitude={longitude}
              radiusMeters={geofenceRadiusMeters}
              onCoordinatesChange={(lat, lng) => {
                if (!isLocked) {
                  setLatitude(lat);
                  setLongitude(lng);
                }
              }}
              onRadiusChange={(r) => {
                if (!isRadiusLocked) {
                  setGeofenceRadiusMeters(r);
                }
              }}
              isInteractive={!isLocked}
              locationName={locationName || companyName}
            />

            {/* Geofence Radius Slider & Presets */}
            <div className={`p-3.5 rounded-xl border space-y-2.5 ${isRadiusLocked ? 'bg-neutral-50/40 border-neutral-200' : 'bg-neutral-50 border-neutral-200'}`}>
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-neutral-800 flex items-center space-x-1.5">
                  {isRadiusLocked && <Lock className="w-3.5 h-3.5 text-neutral-900" />}
                  <span>Geofence Radius Perimeter: <span className="font-mono text-[#3A4482]">{geofenceRadiusMeters} meters</span></span>
                </label>
                <div className="flex items-center space-x-1">
                  <input
                    type="number"
                    min="20"
                    max="5000"
                    step="10"
                    disabled={isRadiusLocked}
                    value={geofenceRadiusMeters}
                    onChange={(e) => setGeofenceRadiusMeters(Math.max(20, Math.min(5000, Number(e.target.value))))}
                    className="w-20 px-2 py-1 text-xs text-right font-mono font-bold rounded-lg border border-neutral-200 bg-white focus:outline-none focus:border-[#3A4482] disabled:bg-neutral-100 disabled:text-neutral-500"
                  />
                  <span className="text-xs text-neutral-500 font-semibold">m</span>
                </div>
              </div>

              {/* Slider */}
              <input
                type="range"
                min="50"
                max="1000"
                step="25"
                disabled={isRadiusLocked}
                value={geofenceRadiusMeters}
                onChange={(e) => setGeofenceRadiusMeters(Number(e.target.value))}
                className="w-full h-2 bg-neutral-200 rounded-lg appearance-none cursor-pointer accent-[#3A4482] disabled:cursor-not-allowed"
              />

              {/* Presets */}
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[11px] text-neutral-500 font-medium">Quick Presets:</span>
                {RADIUS_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    disabled={isRadiusLocked}
                    onClick={() => setGeofenceRadiusMeters(preset)}
                    className={`px-2 py-0.5 text-[11px] rounded font-medium border transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                      geofenceRadiusMeters === preset
                        ? 'bg-[#3A4482] text-white border-[#3A4482] font-bold'
                        : 'bg-white text-neutral-700 border-neutral-200 hover:bg-neutral-100'
                    }`}
                  >
                    {preset}m
                  </button>
                ))}
              </div>
            </div>

            {/* Manual Lat/Lng Inputs */}
            <div className="grid grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-[11px] font-semibold text-neutral-600 mb-1 flex items-center space-x-1">
                  {isLocked && <Lock className="w-3 h-3 text-neutral-900" />}
                  <span>Latitude (-90° to +90°)</span>
                </label>
                <input
                  type="number"
                  step="0.000001"
                  required
                  disabled={isLocked}
                  value={latitude}
                  onChange={(e) => setLatitude(Number(e.target.value))}
                  className="w-full px-3 py-1.5 text-xs font-mono font-bold rounded-lg border border-neutral-200 bg-white focus:outline-none focus:border-[#3A4482] disabled:bg-neutral-100 disabled:text-neutral-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-neutral-600 mb-1 flex items-center space-x-1">
                  {isLocked && <Lock className="w-3 h-3 text-neutral-900" />}
                  <span>Longitude (-180° to +180°)</span>
                </label>
                <input
                  type="number"
                  step="0.000001"
                  required
                  disabled={isLocked}
                  value={longitude}
                  onChange={(e) => setLongitude(Number(e.target.value))}
                  className="w-full px-3 py-1.5 text-xs font-mono font-bold rounded-lg border border-neutral-200 bg-white focus:outline-none focus:border-[#3A4482] disabled:bg-neutral-100 disabled:text-neutral-500"
                />
              </div>
            </div>
          </div>

          {/* Section 3: Monitoring Hours & Internship Duration - ALWAYS EDITABLE */}
          <div className="space-y-4">
            <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-600 flex items-center space-x-1.5 border-b border-neutral-200 pb-1.5">
              <Clock className="w-4 h-4 text-neutral-900" />
              <span>3. Monitoring Schedule & Working Hours</span>
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-neutral-800 mb-1 flex items-center space-x-1">
                  <Clock className="w-3.5 h-3.5 text-neutral-500" />
                  <span>Monitoring Start Time (Daily)</span>
                </label>
                <input
                  type="time"
                  required
                  value={monitoringStartTime}
                  onChange={(e) => setMonitoringStartTime(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-neutral-200 bg-white font-mono font-semibold focus:outline-none focus:border-[#3A4482]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-800 mb-1 flex items-center space-x-1">
                  <Clock className="w-3.5 h-3.5 text-neutral-500" />
                  <span>Monitoring End Time (Daily)</span>
                </label>
                <input
                  type="time"
                  required
                  value={monitoringEndTime}
                  onChange={(e) => setMonitoringEndTime(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-neutral-200 bg-white font-mono font-semibold focus:outline-none focus:border-[#3A4482]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-neutral-800 mb-1 flex items-center space-x-1">
                  <Calendar className="w-3.5 h-3.5 text-neutral-500" />
                  <span>Internship Term Start</span>
                </label>
                <input
                  type="date"
                  required
                  value={internshipStartDate}
                  onChange={(e) => setInternshipStartDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-neutral-200 bg-white font-medium focus:outline-none focus:border-[#3A4482]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-800 mb-1 flex items-center space-x-1">
                  <Calendar className="w-3.5 h-3.5 text-neutral-500" />
                  <span>Internship Term Concludes</span>
                </label>
                <input
                  type="date"
                  required
                  value={internshipEndDate}
                  onChange={(e) => setInternshipEndDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-neutral-200 bg-white font-medium focus:outline-none focus:border-[#3A4482]"
                />
              </div>
            </div>
          </div>

          {/* Section 4: Department & Status Governance - ALWAYS EDITABLE */}
          <div className="space-y-4">
            <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-600 flex items-center space-x-1.5 border-b border-neutral-200 pb-1.5">
              <ShieldCheck className="w-4 h-4 text-neutral-900" />
              <span>4. Department Assignment & Status</span>
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-neutral-800 mb-1">
                  Department Allocation
                </label>
                <select
                  value={departmentCode}
                  onChange={(e) => setDepartmentCode(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-neutral-200 bg-white font-semibold focus:outline-none focus:border-[#3A4482]"
                >
                  {availableDepartments.map((dept) => (
                    <option key={dept} value={dept}>
                      {dept === 'ALL' ? 'All Departments (Institution-Wide)' : `${dept} Department`}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-800 mb-1">
                  Location Operational Status
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as any)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-neutral-200 bg-white font-semibold focus:outline-none focus:border-[#3A4482]"
                >
                  <option value="active">Active (Permits Check-Ins)</option>
                  <option value="pending_approval">Pending HOD Approval</option>
                  <option value="inactive">Inactive (Temporarily Paused)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Modal Footer */}
          <div className="pt-4 border-t border-neutral-200 flex items-center justify-end space-x-3">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-semibold rounded-xl border border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-100 transition-all"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 text-xs font-bold rounded-xl bg-neutral-900 text-white hover:bg-neutral-800 disabled:opacity-50 transition-all flex items-center space-x-1.5 shadow-xs"
            >
              {isSubmitting ? (
                <span>Saving Location...</span>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{isLocked ? 'Save Workplace Details' : (isEditing ? 'Save Changes' : 'Create & Activate Location')}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
