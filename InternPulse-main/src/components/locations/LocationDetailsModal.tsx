import React from 'react';
import { 
  X, 
  Building2, 
  MapPin, 
  Clock, 
  Calendar, 
  ShieldCheck, 
  Users, 
  CheckCircle2, 
  AlertCircle, 
  Edit3, 
  Power, 
  ExternalLink,
  Lock,
  Trash2
} from 'lucide-react';
import { LocationRecord, locationRepository } from '../../core/repository/locationRepository';
import { StudentRecord } from '../../data/initialData';
import { InteractiveGeofenceMap } from './InteractiveGeofenceMap';
import { internshipRepository } from '../../core/repository/internshipRepository';

interface LocationDetailsModalProps {
  isOpen: boolean;
  onClose: () => void;
  location: LocationRecord | null;
  assignedStudents: StudentRecord[];
  onEdit: (loc: LocationRecord) => void;
  onApprove: (id: string) => Promise<void>;
  onToggleStatus: (id: string) => Promise<void>;
  onDelete?: (id: string, name: string) => Promise<void>;
  onLockPermanently?: (id: string, name: string) => Promise<void>;
}

export const LocationDetailsModal: React.FC<LocationDetailsModalProps> = ({
  isOpen,
  onClose,
  location,
  assignedStudents,
  onEdit,
  onApprove,
  onToggleStatus,
  onDelete,
  onLockPermanently,
}) => {
  if (!isOpen || !location) return null;

  const isPending = location.status === 'pending_approval';
  const isActive = location.status === 'active';
  const isPermanent = Boolean(location.isPermanentInstitutional || location.id === 'loc-smvmch-permanent-001');
  const isLocked = Boolean(location.isLocked) || isPermanent;

  return (
    <div className="fixed inset-0 z-[1000] bg-black/60  flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-3xl w-full border border-neutral-200 shadow-lg overflow-hidden my-8 animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="p-5 border-b border-neutral-200 flex items-center justify-between bg-[#FBF8FF]">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-[#24389C] text-white flex items-center justify-center shadow-xs">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h3 className="font-bold text-lg text-[#1A1B22]">{location.locationName}</h3>
                <span
                  className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded-full border ${
                    location.status === 'active'
                      ? 'bg-neutral-50 text-neutral-800 border-neutral-200'
                      : location.status === 'pending_approval'
                      ? 'bg-neutral-50 text-neutral-800 border-neutral-200'
                      : 'bg-neutral-100 text-neutral-700 border-neutral-300'
                  }`}
                >
                  {location.status.replace('_', ' ')}
                </span>
                {isPermanent ? (
                  <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-full border bg-neutral-100 text-neutral-900 border-neutral-300 flex items-center space-x-1">
                    <Lock className="w-3 h-3 text-neutral-800" />
                    <span>Permanent Institutional Geofence</span>
                  </span>
                ) : isLocked ? (
                  <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-full border bg-neutral-100 text-neutral-900 border-neutral-300 flex items-center space-x-1">
                    <Lock className="w-3 h-3 text-neutral-800" />
                    <span>Geofence Locked</span>
                  </span>
                ) : null}
              </div>
              <p className="text-xs text-[#57657A]">{location.companyName} • {location.departmentCode} Department</p>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            <button
              onClick={() => {
                onClose();
                onEdit(location);
              }}
              className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-neutral-200 bg-white text-[#24389C] hover:bg-[#DEE0FF] transition-all flex items-center space-x-1"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Edit Details</span>
            </button>
            <button
              onClick={onClose}
              className="w-8 h-8 rounded-lg border border-neutral-200 bg-white text-[#57657A] hover:bg-[#EFEDF6] flex items-center justify-center transition-all"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Content Body */}
        <div className="p-6 space-y-6 max-h-[80vh] overflow-y-auto text-xs">
          {/* Permanent Lock Banner if Locked */}
          {isPermanent ? (
            <div className="p-4 rounded-xl bg-neutral-50 border border-neutral-300 flex items-start space-x-3 text-neutral-950">
              <Lock className="w-5 h-5 text-neutral-800 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h5 className="font-bold text-xs">Permanent Institutional Geofence (SMVMCH)</h5>
                <p className="text-[11px] leading-relaxed text-neutral-900">
                  This location represents the immutable institutional campus perimeter for Sri Manakula Vinayagar Medical College and Hospital.
                  Canonical coordinates (<strong>11.9213856, 79.6282350</strong>) are permanently locked and cannot be altered or deleted.
                  HOD administrators may adjust the active geofence radius between 50m and 1000m with logged justification.
                  <a
                    href={location.mapsUrl || 'https://maps.app.goo.gl/mscJ9XW8PCtCVoFj7'}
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
            <div className="p-4 rounded-xl bg-neutral-50 border border-neutral-200 flex items-start space-x-3 text-neutral-950">
              <Lock className="w-5 h-5 text-neutral-800 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h5 className="font-bold text-xs">Geofence Area Permanently Locked</h5>
                <p className="text-[11px] leading-relaxed text-neutral-900">
                  This location&apos;s circular geofence boundary, coordinates, and monitoring radius ({location.geofenceRadiusMeters}m) are <strong>permanently locked</strong> by {location.lockedBy || 'institutional authority'}{location.lockedAt ? ` on ${new Date(location.lockedAt).toLocaleString()}` : ''}.
                  All other facility details (workplace name, company, address, monitoring hours, dates) remain fully editable.
                </p>
              </div>
            </div>
          ) : null}

          {/* Quick HOD Actions Bar */}
          <div className="p-4 rounded-xl bg-[#FBF8FF] border border-neutral-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center space-x-2">
              <ShieldCheck className="w-4 h-4 text-[#24389C]" />
              <span className="font-semibold text-[#1A1B22]">HOD Governance Actions:</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isPending && (
                <button
                  onClick={() => onApprove(location.id)}
                  className="px-3 py-1.5 font-bold text-xs bg-neutral-800 text-white rounded-lg hover:bg-neutral-800 transition-all flex items-center space-x-1 shadow-xs"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Approve & Activate Location</span>
                </button>
              )}

              <button
                onClick={() => onToggleStatus(location.id)}
                className={`px-3 py-1.5 font-semibold text-xs rounded-lg border transition-all flex items-center space-x-1 ${
                  isActive
                    ? 'border-neutral-300 text-neutral-800 bg-neutral-50 hover:bg-neutral-100'
                    : 'border-neutral-300 text-neutral-800 bg-neutral-50 hover:bg-neutral-100'
                }`}
              >
                <Power className="w-3.5 h-3.5" />
                <span>{isActive ? 'Deactivate Location' : 'Activate Location'}</span>
              </button>

              {!isLocked && onLockPermanently && (
                <button
                  onClick={() => onLockPermanently(location.id, location.locationName)}
                  className="px-3 py-1.5 font-bold text-xs bg-neutral-900 text-white rounded-lg hover:bg-black transition-all flex items-center space-x-1.5 shadow-xs"
                  title="Lock this geofence permanently to prevent all future modifications or deletion"
                >
                  <Lock className="w-3.5 h-3.5 text-neutral-500" />
                  <span>Lock Permanently</span>
                </button>
              )}

              {!isLocked && onDelete && (
                <button
                  onClick={() => onDelete(location.id, location.locationName)}
                  className="px-3 py-1.5 font-semibold text-xs rounded-lg border border-neutral-300 text-neutral-800 bg-neutral-50 hover:bg-neutral-100 transition-all flex items-center space-x-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Location</span>
                </button>
              )}
            </div>
          </div>

          {/* Interactive Map Display */}
          <div className="space-y-2">
            <h4 className="font-bold text-[#1A1B22] flex items-center space-x-1.5">
              <MapPin className="w-4 h-4 text-[#24389C]" />
              <span>Geofence Boundary Map</span>
            </h4>
            <InteractiveGeofenceMap
              latitude={location.latitude}
              longitude={location.longitude}
              radiusMeters={location.geofenceRadiusMeters}
              onCoordinatesChange={() => {}}
              isInteractive={false}
              locationName={location.locationName}
            />
          </div>

          {/* Location Attributes Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-[#FBF8FF] p-4 rounded-xl border border-neutral-200">
            <div>
              <span className="text-[#57657A] block font-semibold mb-0.5">Physical Address</span>
              <p className="font-medium text-[#1A1B22]">{location.address}</p>
            </div>

            <div>
              <span className="text-[#57657A] block font-semibold mb-0.5">Geofence Radius & Area</span>
              <p className="font-medium text-[#24389C] font-mono">
                {location.geofenceRadiusMeters} meters circular perimeter
              </p>
            </div>

            <div>
              <span className="text-[#57657A] block font-semibold mb-0.5">Monitoring Active Window</span>
              <p className="font-mono font-medium text-[#1A1B22]">
                {location.monitoringStartTime} – {location.monitoringEndTime}
              </p>
            </div>

            <div>
              <span className="text-[#57657A] block font-semibold mb-0.5">Internship Term Period</span>
              <p className="font-medium text-[#1A1B22]">
                {location.internshipStartDate} to {location.internshipEndDate}
              </p>
            </div>

            <div>
              <span className="text-[#57657A] block font-semibold mb-0.5">Department Assignment</span>
              <p className="font-bold text-[#1A1B22]">{location.departmentCode}</p>
            </div>

            <div>
              <span className="text-[#57657A] block font-semibold mb-0.5">Approval Audit</span>
              <p className="font-medium text-[#57657A]">
                {location.approvedBy ? `Approved by ${location.approvedBy}` : 'Pending HOD sign-off'}
              </p>
            </div>

            <div>
              <span className="text-[#57657A] block font-semibold mb-0.5">Lock Security Status</span>
              <p className="font-semibold text-[#1A1B22] flex items-center space-x-1">
                {isLocked ? (
                  <span className="text-neutral-800 font-bold flex items-center space-x-1">
                    <Lock className="w-3.5 h-3.5 text-neutral-900 inline" />
                    <span>Locked Permanently ({location.lockedBy || 'HOD'})</span>
                  </span>
                ) : (
                  <span className="text-neutral-800">Editable (Unlocked)</span>
                )}
              </p>
            </div>

            <div>
              <span className="text-[#57657A] block font-semibold mb-0.5">GPS Geocoordinates</span>
              <p className="font-mono font-medium text-[#1A1B22] flex items-center space-x-1.5">
                <span>{location.latitude.toFixed(7)}, {location.longitude.toFixed(7)}</span>
                <a
                  href={location.mapsUrl || `https://maps.google.com/?q=${location.latitude},${location.longitude}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-neutral-900 hover:underline flex items-center space-x-0.5 text-[11px]"
                  title="View on Google Maps"
                >
                  <span>Maps</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </p>
            </div>
          </div>

          {/* Section 6: Assigned Students */}
          <div className="space-y-3">
            <div className="flex items-center justify-between border-b border-neutral-200 pb-2">
              <h4 className="font-bold text-sm text-[#1A1B22] flex items-center space-x-1.5">
                <Users className="w-4 h-4 text-[#24389C]" />
                <span>Students Assigned to this Host Facility</span>
              </h4>
              <span className="px-2 py-0.5 font-bold text-[#24389C] bg-[#EFEDF6] rounded-md">
                {assignedStudents.length} Assigned Interns
              </span>
            </div>

            {assignedStudents.length === 0 ? (
              <div className="p-6 text-center text-[#57657A] bg-[#FBF8FF] rounded-xl border border-dashed border-neutral-200">
                No students currently allocated to this location. Use the Assignment Hub to allocate interns.
              </div>
            ) : (
              <div className="divide-y divide-[#E3E1EA] border border-neutral-200 rounded-xl overflow-hidden bg-white">
                {assignedStudents.map((s) => {
                  const att = internshipRepository.getStudentAttendanceStats(s.studentId);
                  const isShortage = att.attendanceRate < 75;
                  const isRegular = att.attendanceRate >= 85;

                  return (
                    <div key={s.id} className="p-3.5 flex items-center justify-between hover:bg-[#FBF8FF]">
                      <div>
                        <div className="font-bold text-xs text-[#1A1B22] flex items-center space-x-2">
                          <span>{s.studentName}</span>
                          <span className="font-mono text-[10px] text-[#57657A] bg-[#EFEDF6] px-1.5 py-0.2 rounded">
                            {s.studentId}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#57657A] mt-0.5">
                          Year: {s.year} • Dept: <strong>{s.dept}</strong> • Faculty Mentor: <strong>{s.mentor}</strong>
                        </div>
                      </div>

                      <div className="flex items-center space-x-3 text-right">
                        <div>
                          <div className="text-[11px] font-semibold text-[#1A1B22]">{s.hours} Hours Logged</div>
                          <div className="text-[10px] text-neutral-500 font-medium">Progress: {s.progress}%</div>
                        </div>

                        <span className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-md border ${
                          isRegular
                            ? 'bg-neutral-50 text-neutral-800 border-neutral-200'
                            : isShortage
                            ? 'bg-neutral-50 text-neutral-800 border-neutral-200'
                            : 'bg-neutral-50 text-neutral-800 border-neutral-200'
                        }`}>
                          {att.attendanceRate}% Att.
                        </span>

                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-neutral-50 text-neutral-800 border border-neutral-200 uppercase">
                          {s.status}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Section 7: Location Change & Governance Audit History */}
          <div className="space-y-3">
            <div className="flex items-center justify-between border-b border-neutral-200 pb-2">
              <h4 className="font-bold text-sm text-[#1A1B22] flex items-center space-x-1.5">
                <Clock className="w-4 h-4 text-[#24389C]" />
                <span>Governance & Modification Audit Trail</span>
              </h4>
              <span className="px-2 py-0.5 font-bold text-[#24389C] bg-[#EFEDF6] rounded-md">
                {locationRepository.getLocationChangeHistory(location.id).length} Events Recorded
              </span>
            </div>

            {locationRepository.getLocationChangeHistory(location.id).length === 0 ? (
              <div className="p-4 text-center text-[#57657A] bg-[#FBF8FF] rounded-xl border border-dashed border-neutral-200">
                No historical revisions recorded for this facility boundary.
              </div>
            ) : (
              <div className="space-y-2">
                {locationRepository.getLocationChangeHistory(location.id).map((h) => (
                  <div key={h.id} className="p-3 bg-[#FBF8FF] rounded-xl border border-neutral-200 flex items-start justify-between">
                    <div className="space-y-1">
                      <div className="flex items-center space-x-2">
                        <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${
                          h.changeType === 'created'
                            ? 'bg-neutral-50 text-neutral-800 border-neutral-200'
                            : h.changeType === 'status_changed'
                            ? 'bg-neutral-50 text-neutral-800 border-neutral-200'
                            : 'bg-neutral-100 text-neutral-700 border-neutral-300'
                        }`}>
                          {h.changeType.replace('_', ' ')}
                        </span>
                        <span className="font-semibold text-xs text-[#1A1B22]">{h.changedByName}</span>
                      </div>
                      <p className="text-[11px] text-[#57657A]">{h.remarks || 'Standard governance action.'}</p>
                    </div>
                    <span className="text-[10px] text-[#757684] font-mono whitespace-nowrap">
                      {new Date(h.changedAt).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-neutral-200 flex justify-end bg-[#FBF8FF]">
          <button
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold rounded-xl bg-white border border-neutral-200 text-[#57657A] hover:bg-[#EFEDF6]"
          >
            Close Details
          </button>
        </div>
      </div>
    </div>
  );
};
