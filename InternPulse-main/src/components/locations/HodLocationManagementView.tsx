import React, { useState, useMemo, useEffect } from 'react';
import { 
  Building2, 
  MapPin, 
  Plus, 
  Search, 
  Filter, 
  CheckCircle2, 
  Clock, 
  Users, 
  Power, 
  ShieldCheck, 
  Edit3, 
  AlertCircle,
  ExternalLink,
  Lock,
  Trash2,
  AlertTriangle,
  Sliders,
  History,
  X
} from 'lucide-react';
import { LocationRecord, locationRepository, DUMMY_LOCATION_IDS } from '../../core/repository/locationRepository';
import { StudentRecord } from '../../data/initialData';
import { AuthUser } from '../../core/auth/authUser';
import { LocationFormModal } from './LocationFormModal';
import { LocationDetailsModal } from './LocationDetailsModal';

interface HodLocationManagementViewProps {
  currentUser: AuthUser;
  departmentStudents: StudentRecord[];
}

export const HodLocationManagementView: React.FC<HodLocationManagementViewProps> = ({
  currentUser,
  departmentStudents,
}) => {
  const [locations, setLocations] = useState<LocationRecord[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('All');
  const [filterDept, setFilterDept] = useState<string>('All');

  // Modals state
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [editingLocation, setEditingLocation] = useState<LocationRecord | null>(null);

  const [isDetailsModalOpen, setIsDetailsModalOpen] = useState(false);
  const [selectedLocation, setSelectedLocation] = useState<LocationRecord | null>(null);

  // Radius adjustment modal state
  const [radiusModalLocation, setRadiusModalLocation] = useState<LocationRecord | null>(null);
  const [newRadiusInput, setNewRadiusInput] = useState<number>(150);
  const [radiusChangeReason, setRadiusChangeReason] = useState<string>('');
  const [isAdjustingRadius, setIsAdjustingRadius] = useState<boolean>(false);

  const [actionSuccessMessage, setActionSuccessMessage] = useState<string | null>(null);
  const [actionErrorMessage, setActionErrorMessage] = useState<string | null>(null);

  // Sync locations from repository
  useEffect(() => {
    const update = () => {
      setLocations(locationRepository.getLocations());
    };
    update();
    const unsubscribe = locationRepository.subscribe(update);
    locationRepository.syncFromBackend().catch(() => {});
    return () => unsubscribe();
  }, []);

  const departmentCode = currentUser.departmentCode || currentUser.dept?.split(' ')[0] || 'ADMIN';

  // Check if any legacy demo dummy locations are still present
  const hasDummyLocations = useMemo(() => {
    return locations.some((loc) => DUMMY_LOCATION_IDS.has(loc.id));
  }, [locations]);

  // Metrics
  const stats = useMemo(() => {
    const total = locations.length;
    const active = locations.filter((l) => l.status === 'active').length;
    const pending = locations.filter((l) => l.status === 'pending_approval').length;
    const locked = locations.filter((l) => Boolean(l.isLocked)).length;
    return { total, active, pending, locked };
  }, [locations]);

  const permanentLocation = useMemo(() => {
    return locations.find((l) => l.isPermanentInstitutional || l.id === 'loc-smvmch-permanent-001') || null;
  }, [locations]);

  const recentRadiusHistory = useMemo(() => {
    if (!permanentLocation) return [];
    return locationRepository.getLocationChangeHistory(permanentLocation.id).filter(h => h.changeType === 'geofence_updated');
  }, [permanentLocation, locations]);

  const openRadiusModal = (loc: LocationRecord) => {
    setRadiusModalLocation(loc);
    setNewRadiusInput(loc.geofenceRadiusMeters);
    setRadiusChangeReason('Updated by HOD');
  };

  const handleUpdateRadius = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!radiusModalLocation) return;
    try {
      setIsAdjustingRadius(true);
      const reason = radiusChangeReason.trim().length >= 5
        ? radiusChangeReason.trim()
        : 'Updated by HOD';
      await locationRepository.updateGeofenceRadius(
        radiusModalLocation.id,
        newRadiusInput,
        reason,
        currentUser
      );
      showSuccessNotice(`Geofence radius updated to ${newRadiusInput}m for '${radiusModalLocation.locationName}'.`);
      setRadiusModalLocation(null);
      setRadiusChangeReason('');
    } catch (err: any) {
      showErrorNotice(err.message || 'Failed to update geofence radius.');
    } finally {
      setIsAdjustingRadius(false);
    }
  };

  // Filtered Locations
  const filteredLocations = useMemo(() => {
    return locations.filter((loc) => {
      if (filterStatus !== 'All' && loc.status !== filterStatus) {
        return false;
      }
      if (filterDept !== 'All' && loc.departmentCode !== 'ALL' && loc.departmentCode !== filterDept) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const match =
          loc.locationName.toLowerCase().includes(q) ||
          loc.companyName.toLowerCase().includes(q) ||
          loc.address.toLowerCase().includes(q) ||
          loc.departmentCode.toLowerCase().includes(q) ||
          loc.status.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [locations, filterStatus, filterDept, searchQuery]);

  const showSuccessNotice = (msg: string) => {
    setActionSuccessMessage(msg);
    setActionErrorMessage(null);
    setTimeout(() => setActionSuccessMessage(null), 4000);
  };

  const showErrorNotice = (msg: string) => {
    setActionErrorMessage(msg);
    setActionSuccessMessage(null);
    setTimeout(() => setActionErrorMessage(null), 5000);
  };

  // Actions
  const handleSaveLocation = async (data: any) => {
    try {
      if (editingLocation) {
        await locationRepository.editLocation(editingLocation.id, data, currentUser, 'Updated by HOD via location form');
        showSuccessNotice(`Location '${data.locationName}' updated successfully.`);
      } else {
        await locationRepository.createLocation(data, currentUser);
        showSuccessNotice(`New location '${data.locationName}' created and geofence initialized.`);
      }
      setIsFormModalOpen(false);
      setEditingLocation(null);
    } catch (err: any) {
      showErrorNotice(err.message || 'Failed to save location.');
    }
  };

  const handleToggleStatus = async (id: string) => {
    try {
      const loc = await locationRepository.toggleLocationStatus(id, currentUser);
      showSuccessNotice(`Location '${loc.locationName}' is now ${loc.status.toUpperCase()}.`);
      if (selectedLocation?.id === id) {
        setSelectedLocation(loc);
      }
    } catch (err: any) {
      showErrorNotice(err.message || 'Failed to update location status.');
    }
  };

  const handleApprove = async (id: string) => {
    try {
      const loc = await locationRepository.approveLocation(id, currentUser);
      showSuccessNotice(`Location '${loc.locationName}' approved and activated for student check-ins.`);
      if (selectedLocation?.id === id) {
        setSelectedLocation(loc);
      }
    } catch (err: any) {
      showErrorNotice(err.message || 'Failed to approve location.');
    }
  };

  const handleDeleteLocation = async (id: string, name: string) => {
    const confirmed = window.confirm(
      `Are you sure you want to delete '${name}'?\n\nThis will remove the circular geofence perimeter and cannot be undone.`
    );
    if (!confirmed) return;

    try {
      await locationRepository.deleteLocation(id, currentUser);
      showSuccessNotice(`Location '${name}' deleted successfully.`);
      if (selectedLocation?.id === id) {
        setIsDetailsModalOpen(false);
        setSelectedLocation(null);
      }
    } catch (err: any) {
      showErrorNotice(err.message || 'Failed to delete location.');
    }
  };

  const handleLockLocation = async (id: string, name: string) => {
    const confirmed = window.confirm(
      `⚠️ PERMANENT LOCK ENFORCEMENT\n\nAre you sure you want to permanently lock '${name}'?\n\nOnce locked:\n• Geofence radius and GPS coordinates CANNOT be edited\n• Location CANNOT be deleted\n• Security settings are fixed permanently for institutional attendance integrity.`
    );
    if (!confirmed) return;

    try {
      const updated = await locationRepository.lockLocationPermanently(id, currentUser);
      showSuccessNotice(`Geofence for '${name}' has been permanently locked.`);
      if (selectedLocation?.id === id) {
        setSelectedLocation(updated);
      }
    } catch (err: any) {
      showErrorNotice(err.message || 'Failed to lock location.');
    }
  };

  const handleRemoveDummyLocations = () => {
    const confirmed = window.confirm(
      'Remove all unapproved or legacy placeholder locations?\n\nThis preserves only the permanent SMVMCH institutional geofence and approved clinical sites.'
    );
    if (!confirmed) return;

    try {
      locationRepository.removeDummyLocations(currentUser);
      showSuccessNotice('Legacy non-institutional geofence locations have been removed.');
    } catch (err: any) {
      showErrorNotice(err.message || 'Failed to remove locations.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Action Notification Toast */}
      {actionSuccessMessage && (
        <div className="p-4 bg-neutral-50 border border-neutral-200 text-neutral-900 rounded-2xl flex items-center justify-between text-xs font-semibold shadow-xs animate-in fade-in duration-200">
          <div className="flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 text-neutral-900 shrink-0" />
            <span>{actionSuccessMessage}</span>
          </div>
          <button
            onClick={() => setActionSuccessMessage(null)}
            className="text-neutral-800 hover:text-neutral-900 font-bold ml-2"
          >
            ✕
          </button>
        </div>
      )}

      {actionErrorMessage && (
        <div className="p-4 bg-neutral-50 border border-neutral-200 text-neutral-900 rounded-2xl flex items-center justify-between text-xs font-semibold shadow-xs animate-in fade-in duration-200">
          <div className="flex items-center space-x-2">
            <AlertCircle className="w-4 h-4 text-neutral-900 shrink-0" />
            <span>{actionErrorMessage}</span>
          </div>
          <button
            onClick={() => setActionErrorMessage(null)}
            className="text-neutral-800 hover:text-neutral-900 font-bold ml-2"
          >
            ✕
          </button>
        </div>
      )}

      {/* Clean Header */}
      <div className="bg-white rounded-xl p-5 border border-neutral-200 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-neutral-900">
            Internship Locations
          </h2>
          <p className="text-xs text-neutral-500 mt-0.5">
            Manage campus and internship check-in locations and GPS radius.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasDummyLocations && (
            <button
              onClick={handleRemoveDummyLocations}
              className="px-3.5 py-2 bg-neutral-50 text-neutral-800 border border-neutral-200 rounded-xl hover:bg-neutral-100 text-xs font-semibold flex items-center space-x-1.5 transition-all shadow-xs"
              title="Remove sample mock locations from view"
            >
              <Trash2 className="w-4 h-4" />
              <span>Remove Demo Locations</span>
            </button>
          )}

          <button
            onClick={() => {
              setEditingLocation(null);
              setIsFormModalOpen(true);
            }}
            className="px-4 py-2 bg-neutral-900 text-white text-xs font-semibold rounded-xl hover:bg-neutral-800 transition-all flex items-center space-x-1.5 shadow-xs"
          >
            <Plus className="w-4 h-4" />
            <span>Add Location</span>
          </button>
        </div>
      </div>

      {/* Clean Campus Location Card (SMVMCH) */}
      {permanentLocation && (
        <div className="bg-white rounded-xl p-5 border border-neutral-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-neutral-50 text-neutral-800 border border-neutral-200">
                Active Campus
              </span>
              <span className="text-[11px] text-neutral-400">
                Default Institutional Location
              </span>
            </div>

            <div>
              <h3 className="text-base font-bold text-neutral-900">
                {permanentLocation.locationName}
              </h3>
              <p className="text-xs text-neutral-500 mt-0.5">
                {permanentLocation.address}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs pt-1 text-neutral-600">
              <span className="inline-flex items-center space-x-1.5 bg-neutral-50 px-2.5 py-1 rounded-lg border border-neutral-200">
                <MapPin className="w-3.5 h-3.5 text-neutral-900 shrink-0" />
                <span className="font-mono text-neutral-700">
                  {permanentLocation.latitude.toFixed(6)}, {permanentLocation.longitude.toFixed(6)}
                </span>
                <a
                  href={permanentLocation.mapsUrl || 'https://maps.app.goo.gl/mscJ9XW8PCtCVoFj7'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ml-1 text-neutral-900 hover:underline font-medium inline-flex items-center space-x-0.5"
                >
                  <span>Maps</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </span>

              <span className="inline-flex items-center space-x-1.5 bg-neutral-50 px-2.5 py-1 rounded-lg border border-neutral-200">
                <ShieldCheck className="w-3.5 h-3.5 text-neutral-900 shrink-0" />
                <span>Radius: <strong className="text-neutral-900">{permanentLocation.geofenceRadiusMeters}m</strong></span>
              </span>

              <span className="inline-flex items-center space-x-1.5 bg-neutral-50 px-2.5 py-1 rounded-lg border border-neutral-200">
                <Clock className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
                <span>Hours: <strong className="text-neutral-900">{permanentLocation.monitoringStartTime.slice(0, 5)} – {permanentLocation.monitoringEndTime.slice(0, 5)}</strong></span>
              </span>
            </div>
          </div>

          <div className="flex flex-wrap lg:flex-col items-start lg:items-end gap-2 shrink-0">
            <button
              onClick={() => openRadiusModal(permanentLocation)}
              className="px-3.5 py-2 bg-[#3A4482] hover:bg-[#2D3566] text-white font-semibold text-xs rounded-lg flex items-center space-x-1.5"
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Change Radius</span>
            </button>

            <button
              onClick={() => {
                setSelectedLocation(permanentLocation);
                setIsDetailsModalOpen(true);
              }}
              className="px-3.5 py-1.5 bg-white hover:bg-neutral-50 text-neutral-700 font-medium text-xs rounded-lg border border-neutral-200 flex items-center space-x-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5 text-neutral-400" />
              <span>View Map &amp; Logs</span>
            </button>
          </div>
        </div>
      )}

      {/* Search & Additional Locations (shown only when other locations exist) */}
      {locations.filter(l => !l.isPermanentInstitutional).length > 0 && (
        <div className="bg-white p-3.5 rounded-xl border border-neutral-200 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search additional locations..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-neutral-200 bg-neutral-50 focus:outline-none focus:border-[#3A4482]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="px-3 py-1.5 text-xs rounded-lg border border-neutral-200 bg-white text-neutral-700"
            >
              <option value="All">All Statuses</option>
              <option value="active">Active</option>
              <option value="pending_approval">Pending</option>
              <option value="inactive">Inactive</option>
            </select>

            {(searchQuery || filterStatus !== 'All' || filterDept !== 'All') && (
              <button
                onClick={() => {
                  setSearchQuery('');
                  setFilterStatus('All');
                  setFilterDept('All');
                }}
                className="text-xs font-medium px-2.5 py-1.5 text-neutral-600 border border-neutral-200 rounded-lg hover:bg-neutral-50"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      )}

      {/* Additional Locations Grid (excludes permanent SMVMCH card already shown above) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {locations.length === 0 ? (
          <div className="md:col-span-2 p-8 sm:p-10 text-center bg-white rounded-xl border border-dashed border-neutral-200">
            <MapPin className="w-8 h-8 text-neutral-900 mx-auto mb-2" />
            <h3 className="font-semibold text-sm text-neutral-900">No Locations Added Yet</h3>
            <p className="text-xs text-neutral-500 mt-1 max-w-md mx-auto">
              Add your first campus or internship location to enable GPS attendance check-in.
            </p>
            <button
              onClick={() => {
                setEditingLocation(null);
                setIsFormModalOpen(true);
              }}
              className="mt-4 px-4 py-2 bg-neutral-900 text-white text-xs font-semibold rounded-lg hover:bg-neutral-800 inline-flex items-center space-x-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>Add Location</span>
            </button>
          </div>
        ) : (
          filteredLocations.filter(loc => !loc.isPermanentInstitutional).map((loc) => {
            const assigned = locationRepository.getAssignedStudents(loc, departmentStudents);
            const isPending = loc.status === 'pending_approval';
            const isActive = loc.status === 'active';
            const isLocked = Boolean(loc.isLocked);

            return (
              <div
                key={loc.id}
                className={`bg-white rounded-2xl border p-5 shadow-xs transition-all flex flex-col justify-between space-y-4 ${
                  isLocked ? 'border-neutral-200 bg-neutral-50/10' : 'border-neutral-200 hover:border-[#24389C] hover:shadow-md'
                }`}
              >
                {/* Top Section */}
                <div>
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div>
                      <div className="flex items-center space-x-2">
                        <h4 className="font-bold text-base text-[#1A1B22] leading-tight">{loc.locationName}</h4>
                      </div>
                      <span className="text-xs font-semibold text-neutral-900 bg-neutral-50/70 px-2 py-0.5 rounded border border-neutral-100 inline-block mt-1">
                        🏢 {loc.companyName}
                      </span>
                    </div>

                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span
                        className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded-full border ${
                          loc.status === 'active'
                            ? 'bg-neutral-50 text-neutral-800 border-neutral-200'
                            : loc.status === 'pending_approval'
                            ? 'bg-neutral-50 text-neutral-800 border-neutral-200'
                            : 'bg-neutral-100 text-neutral-700 border-neutral-300'
                        }`}
                      >
                        {loc.status.replace('_', ' ')}
                      </span>

                      {loc.isPermanentInstitutional ? (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full border bg-neutral-100 text-neutral-900 border-neutral-300 flex items-center space-x-1">
                          <Lock className="w-3 h-3 text-neutral-800" />
                          <span>PERMANENT GEOFENCE</span>
                        </span>
                      ) : isLocked ? (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full border bg-neutral-100 text-neutral-900 border-neutral-300 flex items-center space-x-1">
                          <Lock className="w-3 h-3 text-neutral-800" />
                          <span>LOCKED</span>
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <p className="text-xs text-[#57657A] line-clamp-2 mb-3">{loc.address}</p>

                  {/* Geofence & Timing Metadata Badges */}
                  <div className="grid grid-cols-2 gap-2 text-xs mb-3">
                    <div className="bg-[#FBF8FF] p-2.5 rounded-xl border border-neutral-200">
                      <span className="text-[10px] text-[#57657A] block font-semibold">Geofence Radius</span>
                      <span className="font-mono font-bold text-[#24389C]">{loc.geofenceRadiusMeters} meters</span>
                    </div>

                    <div className="bg-[#FBF8FF] p-2.5 rounded-xl border border-neutral-200">
                      <span className="text-[10px] text-[#57657A] block font-semibold">Monitoring Hours</span>
                      <span className="font-mono font-bold text-[#1A1B22]">
                        {loc.monitoringStartTime.slice(0, 5)} - {loc.monitoringEndTime.slice(0, 5)}
                      </span>
                    </div>
                  </div>

                  {/* Assigned Students Banner */}
                  <div 
                    onClick={() => {
                      setSelectedLocation(loc);
                      setIsDetailsModalOpen(true);
                    }}
                    className="p-2.5 bg-[#EFEDF6] rounded-xl flex items-center justify-between cursor-pointer hover:bg-[#DEE0FF] transition-all text-xs"
                  >
                    <div className="flex items-center space-x-1.5 font-semibold text-[#1A1B22]">
                      <Users className="w-3.5 h-3.5 text-[#24389C]" />
                      <span>{assigned.length} Interns Assigned</span>
                    </div>
                    <span className="text-[11px] text-[#24389C] font-bold flex items-center space-x-0.5">
                      <span>View Students</span>
                      <span>→</span>
                    </span>
                  </div>
                </div>

                {/* Bottom Action Buttons */}
                <div className="pt-3 border-t border-neutral-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center space-x-1.5">
                    {isPending && (
                      <button
                        onClick={() => handleApprove(loc.id)}
                        className="text-xs font-bold text-white bg-neutral-800 px-3 py-1.5 rounded-lg hover:bg-neutral-800 transition-all flex items-center space-x-1 shadow-xs"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Approve</span>
                      </button>
                    )}

                    <button
                      onClick={() => openRadiusModal(loc)}
                      className="text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-neutral-200 text-[#3A4482] bg-white hover:bg-neutral-50 transition-all flex items-center space-x-1"
                    >
                      <Sliders className="w-3.5 h-3.5" />
                      <span>Radius</span>
                    </button>

                    <button
                      onClick={() => handleToggleStatus(loc.id)}
                      className={`text-xs font-semibold px-2.5 py-1.5 rounded-lg border transition-all flex items-center space-x-1 ${
                        isActive
                          ? 'border-neutral-200 text-neutral-800 bg-neutral-50 hover:bg-neutral-100'
                          : 'border-neutral-200 text-neutral-800 bg-neutral-50 hover:bg-neutral-100'
                      }`}
                    >
                      <Power className="w-3.5 h-3.5" />
                      <span>{isActive ? 'Deactivate' : 'Activate'}</span>
                    </button>
                  </div>

                  <div className="flex items-center space-x-1.5">
                    <button
                      onClick={() => openRadiusModal(loc)}
                      className="text-xs font-bold text-neutral-800 bg-neutral-50 px-2.5 py-1.5 rounded-lg border border-neutral-300 hover:bg-neutral-100 transition-all flex items-center space-x-1"
                      title="Adjust geofence radius perimeter"
                    >
                      <Sliders className="w-3.5 h-3.5 text-neutral-900" />
                      <span>Radius ({loc.geofenceRadiusMeters}m)</span>
                    </button>

                    <button
                      onClick={() => {
                        setSelectedLocation(loc);
                        setIsDetailsModalOpen(true);
                      }}
                      className="text-xs font-semibold text-[#57657A] px-2.5 py-1.5 rounded-lg border border-neutral-200 hover:bg-[#EFEDF6] transition-all"
                    >
                      Details & Map
                    </button>

                    <button
                      onClick={() => {
                        setEditingLocation(loc);
                        setIsFormModalOpen(true);
                      }}
                      className="text-xs font-bold text-[#24389C] px-2.5 py-1.5 rounded-lg border border-[#24389C] bg-[#DEE0FF]/40 hover:bg-[#DEE0FF] transition-all flex items-center space-x-1"
                      title={isLocked ? 'Edit facility details (Geofence perimeter is locked)' : 'Edit location and geofence'}
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>

                    {!isLocked && (
                      <>
                        <button
                          onClick={() => handleLockLocation(loc.id, loc.locationName)}
                          title="Permanently lock this geofence perimeter"
                          className="text-xs font-semibold text-neutral-700 px-2 py-1.5 rounded-lg border border-neutral-300 bg-neutral-50 hover:bg-neutral-200 transition-all flex items-center space-x-1"
                        >
                          <Lock className="w-3.5 h-3.5 text-neutral-900" />
                          <span>Lock</span>
                        </button>

                        <button
                          onClick={() => handleDeleteLocation(loc.id, loc.locationName)}
                          title="Delete this location"
                          className="text-xs font-semibold text-neutral-900 px-2 py-1.5 rounded-lg border border-neutral-200 hover:bg-neutral-50 transition-all flex items-center space-x-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Location Create & Edit Modal */}
      <LocationFormModal
        isOpen={isFormModalOpen}
        onClose={() => {
          setIsFormModalOpen(false);
          setEditingLocation(null);
        }}
        onSave={handleSaveLocation}
        initialData={editingLocation}
        currentUser={currentUser}
      />

      {/* Location Details & Assigned Students Modal */}
      <LocationDetailsModal
        isOpen={isDetailsModalOpen}
        onClose={() => {
          setIsDetailsModalOpen(false);
          setSelectedLocation(null);
        }}
        location={selectedLocation}
        assignedStudents={
          selectedLocation ? locationRepository.getAssignedStudents(selectedLocation, departmentStudents) : []
        }
        onEdit={(loc) => {
          setEditingLocation(loc);
          setIsFormModalOpen(true);
        }}
        onApprove={handleApprove}
        onToggleStatus={handleToggleStatus}
        onDelete={handleDeleteLocation}
        onLockPermanently={handleLockLocation}
      />

      {/* Dedicated Radius Adjustment Modal for HOD Administrators */}
      {radiusModalLocation && (
        <div className="fixed inset-0 z-[1000] bg-black/60  flex items-center justify-center p-4 overflow-y-auto animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl max-w-lg w-full border border-neutral-200 shadow-lg overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="p-5 border-b border-neutral-200 flex items-center justify-between bg-neutral-50">
              <div className="flex items-center space-x-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#3A4482] text-white flex items-center justify-center shadow-xs">
                  <Sliders className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-neutral-900">Adjust Geofence Radius</h3>
                  <p className="text-[11px] text-neutral-500">
                    HOD Governance Perimeter Control (50m - 1000m)
                  </p>
                </div>
              </div>
              <button
                onClick={() => setRadiusModalLocation(null)}
                className="w-8 h-8 rounded-lg border border-neutral-200 bg-white text-neutral-500 hover:bg-neutral-100 flex items-center justify-center transition-all"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleUpdateRadius} className="p-5 space-y-4 text-xs">
              <div className="p-3 bg-neutral-50 border border-neutral-200 rounded-xl space-y-1">
                <div className="font-bold text-neutral-950 flex items-center space-x-1.5">
                  <Lock className="w-3.5 h-3.5 text-neutral-800" />
                  <span>{radiusModalLocation.locationName}</span>
                </div>
                <div className="text-[11px] text-neutral-800">
                  Canonical Coordinates: <span className="font-mono font-bold">{radiusModalLocation.latitude.toFixed(7)}, {radiusModalLocation.longitude.toFixed(7)}</span> (Permanently Locked)
                </div>
              </div>

              {/* Radius Control */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-neutral-800">
                    Geofence Radius Perimeter: <span className="font-mono text-neutral-800 text-sm">{newRadiusInput}m</span>
                  </label>
                  <div className="flex items-center space-x-1">
                    <input
                      type="number"
                      min="50"
                      max="1000"
                      step="10"
                      value={newRadiusInput}
                      onChange={(e) => setNewRadiusInput(Math.max(50, Math.min(1000, Number(e.target.value))))}
                      className="w-20 px-2 py-1 text-xs text-right font-mono font-bold rounded-lg border border-neutral-200 bg-white focus:outline-none focus:border-[#3A4482]"
                    />
                    <span className="text-neutral-500 font-semibold">m</span>
                  </div>
                </div>

                <input
                  type="range"
                  min="50"
                  max="1000"
                  step="25"
                  value={newRadiusInput}
                  onChange={(e) => setNewRadiusInput(Number(e.target.value))}
                  className="w-full h-2 bg-neutral-200 rounded-lg appearance-none cursor-pointer accent-[#3A4482]"
                />

                {/* Quick Presets */}
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-[11px] text-neutral-500 font-medium">Presets:</span>
                  {[50, 100, 150, 200, 300, 500, 1000].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setNewRadiusInput(preset)}
                      className={`px-2.5 py-0.5 text-[11px] rounded-lg font-medium border transition-colors ${
                        newRadiusInput === preset
                          ? 'bg-[#3A4482] text-white border-[#3A4482] font-bold shadow-xs'
                          : 'bg-white text-neutral-700 border-neutral-200 hover:bg-neutral-100'
                      }`}
                    >
                      {preset}m
                    </button>
                  ))}
                </div>
              </div>

              {/* Optional Change Reason */}
              <div className="space-y-1.5">
                <label className="font-bold text-neutral-800 flex items-center justify-between">
                  <span>Reason for Radius Adjustment</span>
                  <span className="text-[10px] text-neutral-400 font-normal">Optional</span>
                </label>
                <textarea
                  rows={2}
                  placeholder="e.g., Expanded perimeter to cover hospital wing or campus."
                  value={radiusChangeReason}
                  onChange={(e) => setRadiusChangeReason(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-neutral-200 bg-white focus:outline-none focus:border-[#3A4482]"
                />
              </div>

              {/* Action Buttons */}
              <div className="pt-2 border-t border-neutral-200 flex items-center justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setRadiusModalLocation(null)}
                  className="px-3 py-1.5 rounded-lg border border-neutral-200 text-neutral-600 hover:bg-neutral-100 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isAdjustingRadius}
                  className="px-4 py-1.5 bg-[#3A4482] hover:bg-[#2D3566] text-white font-bold rounded-lg shadow-xs disabled:opacity-50 disabled:cursor-not-allowed transition-all"
                >
                  {isAdjustingRadius ? 'Saving...' : 'Save Radius'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
