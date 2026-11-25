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
    return () => unsubscribe();
  }, []);

  const departmentCode = currentUser.departmentCode || currentUser.dept?.split(' ')[0] || 'CSEBS';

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
    setRadiusChangeReason('');
  };

  const handleUpdateRadius = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!radiusModalLocation) return;
    try {
      setIsAdjustingRadius(true);
      await locationRepository.updateGeofenceRadius(
        radiusModalLocation.id,
        newRadiusInput,
        radiusChangeReason,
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
        await locationRepository.editLocation(editingLocation.id, data, currentUser);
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
      'Remove all pre-seeded demo locations (TCS Siruseri, Zoho, L&T, Renault)?\n\nThis will clear sample data to give you a clean slate for real hospital/industry geofences.'
    );
    if (!confirmed) return;

    try {
      locationRepository.removeDummyLocations(currentUser);
      showSuccessNotice('All demo geofence locations have been removed.');
    } catch (err: any) {
      showErrorNotice(err.message || 'Failed to remove demo locations.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Action Notification Toast */}
      {actionSuccessMessage && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-2xl flex items-center justify-between text-xs font-semibold shadow-xs animate-in fade-in duration-200">
          <div className="flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{actionSuccessMessage}</span>
          </div>
          <button
            onClick={() => setActionSuccessMessage(null)}
            className="text-emerald-700 hover:text-emerald-900 font-bold ml-2"
          >
            ✕
          </button>
        </div>
      )}

      {actionErrorMessage && (
        <div className="p-4 bg-rose-50 border border-rose-200 text-rose-900 rounded-2xl flex items-center justify-between text-xs font-semibold shadow-xs animate-in fade-in duration-200">
          <div className="flex items-center space-x-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{actionErrorMessage}</span>
          </div>
          <button
            onClick={() => setActionErrorMessage(null)}
            className="text-rose-700 hover:text-rose-900 font-bold ml-2"
          >
            ✕
          </button>
        </div>
      )}

      {/* Header Banner */}
      <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            Host Organization Geofence Management
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Manage approved internship facilities, monitor check-in hours, and configure circular GPS boundaries.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasDummyLocations && (
            <button
              onClick={handleRemoveDummyLocations}
              className="px-3.5 py-2 bg-rose-50 text-rose-700 border border-rose-200 rounded-xl hover:bg-rose-100 text-xs font-semibold flex items-center space-x-1.5 transition-all shadow-xs"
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
            className="px-4 py-2 bg-blue-600 text-white text-xs font-semibold rounded-xl hover:bg-blue-700 transition-all flex items-center space-x-1.5 shadow-xs"
          >
            <Plus className="w-4 h-4" />
            <span>Add Location</span>
          </button>
        </div>
      </div>

      {/* Permanent Institutional Geofence Hero Card (SMVMCH) */}
      {permanentLocation && (
        <div className="bg-gradient-to-r from-emerald-900 to-teal-950 text-white rounded-2xl p-5 border border-emerald-700 shadow-md flex flex-col lg:flex-row lg:items-center justify-between gap-5 animate-in fade-in duration-300">
          <div className="space-y-2 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wide bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 flex items-center space-x-1">
                <Lock className="w-3 h-3 text-emerald-400 inline" />
                <span>PERMANENTLY LOCKED INSTITUTIONAL GEOFENCE</span>
              </span>
              <span className="text-[10px] text-emerald-200/80 font-mono">
                PostGIS Ellipsoidal Boundary
              </span>
            </div>

            <div>
              <h3 className="text-lg font-bold text-white tracking-tight flex items-center space-x-2">
                <span>{permanentLocation.locationName}</span>
              </h3>
              <p className="text-xs text-emerald-200/80 mt-0.5">
                {permanentLocation.address}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs pt-1">
              <div className="flex items-center space-x-1.5 bg-white/10 backdrop-blur-xs px-3 py-1.5 rounded-xl border border-white/15">
                <MapPin className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                <span className="font-mono text-emerald-100 font-bold">
                  {permanentLocation.latitude.toFixed(7)}, {permanentLocation.longitude.toFixed(7)}
                </span>
                <a
                  href={permanentLocation.mapsUrl || 'https://maps.app.goo.gl/mscJ9XW8PCtCVoFj7'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ml-1 text-[11px] underline text-emerald-300 hover:text-white flex items-center space-x-0.5 font-semibold"
                  title="Open canonical Google Maps pin in new tab"
                >
                  <span>Google Maps</span>
                  <ExternalLink className="w-3 h-3 inline" />
                </a>
              </div>

              <div className="flex items-center space-x-1.5 bg-white/10 backdrop-blur-xs px-3 py-1.5 rounded-xl border border-white/15">
                <ShieldCheck className="w-3.5 h-3.5 text-teal-300 shrink-0" />
                <span className="text-emerald-100 font-semibold">Active Radius:</span>
                <span className="font-mono font-bold text-white text-sm">
                  {permanentLocation.geofenceRadiusMeters} meters
                </span>
              </div>

              <div className="flex items-center space-x-1.5 bg-white/10 backdrop-blur-xs px-3 py-1.5 rounded-xl border border-white/15">
                <Clock className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                <span className="text-emerald-100 font-semibold">Hours:</span>
                <span className="font-mono text-white">
                  {permanentLocation.monitoringStartTime.slice(0, 5)} - {permanentLocation.monitoringEndTime.slice(0, 5)}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap lg:flex-col items-start lg:items-end gap-2.5 shrink-0">
            <button
              onClick={() => openRadiusModal(permanentLocation)}
              className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-xl transition-all shadow-md flex items-center space-x-1.5"
            >
              <Sliders className="w-4 h-4" />
              <span>Adjust Geofence Radius</span>
            </button>

            <button
              onClick={() => {
                setSelectedLocation(permanentLocation);
                setIsDetailsModalOpen(true);
              }}
              className="px-3.5 py-1.5 bg-white/15 hover:bg-white/25 text-white font-semibold text-xs rounded-xl transition-all border border-white/20 flex items-center space-x-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Inspect Campus Map & Log</span>
            </button>
          </div>
        </div>
      )}

      {/* 4 Quick Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <div className="text-xs font-medium text-slate-500">Total Sites</div>
          <div className="text-2xl font-bold text-slate-900 mt-1">{stats.total}</div>
        </div>

        <div className="bg-emerald-50/70 p-4 rounded-xl border border-emerald-200 shadow-xs">
          <div className="text-xs font-medium text-emerald-800">Active Sites</div>
          <div className="text-2xl font-bold text-emerald-900 mt-1">{stats.active}</div>
        </div>

        <div className="bg-amber-50/70 p-4 rounded-xl border border-amber-200 shadow-xs">
          <div className="text-xs font-medium text-amber-800">Pending Review</div>
          <div className="text-2xl font-bold text-amber-900 mt-1">{stats.pending}</div>
        </div>

        <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 shadow-xs">
          <div className="text-xs font-medium text-slate-600">Locked Geofences</div>
          <div className="text-2xl font-bold text-slate-900 mt-1">{stats.locked}</div>
        </div>
      </div>

      {/* Search and Filters */}
      <div className="bg-white p-4 rounded-2xl border border-[#E3E1EA] shadow-xs flex flex-col md:flex-row items-center justify-between gap-3">
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-[#757684] absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search location, company, address..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-[#E3E1EA] bg-white focus:outline-none focus:border-[#24389C]"
          />
        </div>

        <div className="flex items-center space-x-2 w-full md:w-auto">
          {/* Status Filter */}
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="px-3 py-2 text-xs rounded-xl border border-[#E3E1EA] bg-white font-medium"
          >
            <option value="All">All Statuses</option>
            <option value="active">Active Only</option>
            <option value="pending_approval">Pending Approval</option>
            <option value="inactive">Inactive</option>
          </select>

          {/* Department Filter */}
          <select
            value={filterDept}
            onChange={(e) => setFilterDept(e.target.value)}
            className="px-3 py-2 text-xs rounded-xl border border-[#E3E1EA] bg-white font-medium"
          >
            <option value="All">All Departments</option>
            <option value="ALL">Institution-Wide (ALL)</option>
            <option value="CSEBS">CSEBS</option>
            <option value="IT">IT</option>
            <option value="ECE">ECE</option>
            <option value="EEE">EEE</option>
            <option value="MECH">MECH</option>
            <option value="BME">BME</option>
          </select>

          {(searchQuery || filterStatus !== 'All' || filterDept !== 'All') && (
            <button
              onClick={() => {
                setSearchQuery('');
                setFilterStatus('All');
                setFilterDept('All');
              }}
              className="text-xs font-semibold px-3 py-2 text-[#24389C] border border-[#E3E1EA] rounded-xl hover:bg-[#EFEDF6]"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Locations Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {locations.length === 0 ? (
          <div className="col-span-2 p-12 text-center bg-white rounded-2xl border border-dashed border-[#E3E1EA] shadow-xs">
            <div className="w-12 h-12 rounded-full bg-indigo-50 text-[#24389C] mx-auto flex items-center justify-center mb-3">
              <MapPin className="w-6 h-6" />
            </div>
            <h3 className="font-bold text-base text-[#1A1B22]">No Geofence Locations Configured</h3>
            <p className="text-xs text-[#57657A] mt-1 max-w-md mx-auto">
              Your directory is clean with all demo locations removed. Click below to add your first verified hospital, clinic, or corporate geofence perimeter.
            </p>
            <button
              onClick={() => {
                setEditingLocation(null);
                setIsFormModalOpen(true);
              }}
              className="mt-4 px-4 py-2.5 bg-[#24389C] text-white text-xs font-bold rounded-xl hover:bg-[#1B2B7A] transition-all inline-flex items-center space-x-1.5 shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span>Configure First Location</span>
            </button>
          </div>
        ) : filteredLocations.length === 0 ? (
          <div className="col-span-2 p-12 text-center text-[#57657A] bg-white rounded-2xl border border-[#E3E1EA]">
            <MapPin className="w-8 h-8 text-[#757684] mx-auto mb-2 opacity-50" />
            <p className="font-bold text-sm text-[#1A1B22]">No internship locations match your filter.</p>
            <p className="text-xs text-[#57657A] mt-1">Try resetting the search filters or create a new location.</p>
          </div>
        ) : (
          filteredLocations.map((loc) => {
            const assigned = locationRepository.getAssignedStudents(loc, departmentStudents);
            const isPending = loc.status === 'pending_approval';
            const isActive = loc.status === 'active';
            const isLocked = Boolean(loc.isLocked);

            return (
              <div
                key={loc.id}
                className={`bg-white rounded-2xl border p-5 shadow-xs transition-all flex flex-col justify-between space-y-4 ${
                  isLocked ? 'border-amber-200 bg-amber-50/10' : 'border-[#E3E1EA] hover:border-[#24389C] hover:shadow-md'
                }`}
              >
                {/* Top Section */}
                <div>
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div>
                      <div className="flex items-center space-x-2">
                        <h4 className="font-bold text-base text-[#1A1B22] leading-tight">{loc.locationName}</h4>
                      </div>
                      <span className="text-xs font-semibold text-indigo-900 bg-indigo-50/70 px-2 py-0.5 rounded border border-indigo-100 inline-block mt-1">
                        🏢 {loc.companyName}
                      </span>
                    </div>

                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span
                        className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded-full border ${
                          loc.status === 'active'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : loc.status === 'pending_approval'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-slate-100 text-slate-700 border-slate-300'
                        }`}
                      >
                        {loc.status.replace('_', ' ')}
                      </span>

                      {loc.isPermanentInstitutional ? (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full border bg-emerald-100 text-emerald-900 border-emerald-300 flex items-center space-x-1">
                          <Lock className="w-3 h-3 text-emerald-700" />
                          <span>PERMANENT GEOFENCE</span>
                        </span>
                      ) : isLocked ? (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full border bg-amber-100 text-amber-900 border-amber-300 flex items-center space-x-1">
                          <Lock className="w-3 h-3 text-amber-700" />
                          <span>LOCKED</span>
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <p className="text-xs text-[#57657A] line-clamp-2 mb-3">{loc.address}</p>

                  {/* Geofence & Timing Metadata Badges */}
                  <div className="grid grid-cols-2 gap-2 text-xs mb-3">
                    <div className="bg-[#FBF8FF] p-2.5 rounded-xl border border-[#E3E1EA]">
                      <span className="text-[10px] text-[#57657A] block font-semibold">Geofence Radius</span>
                      <span className="font-mono font-bold text-[#24389C]">{loc.geofenceRadiusMeters} meters</span>
                    </div>

                    <div className="bg-[#FBF8FF] p-2.5 rounded-xl border border-[#E3E1EA]">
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
                <div className="pt-3 border-t border-[#E3E1EA] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center space-x-1.5">
                    {isPending && (
                      <button
                        onClick={() => handleApprove(loc.id)}
                        className="text-xs font-bold text-white bg-emerald-700 px-3 py-1.5 rounded-lg hover:bg-emerald-800 transition-all flex items-center space-x-1 shadow-xs"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Approve</span>
                      </button>
                    )}

                    <button
                      onClick={() => handleToggleStatus(loc.id)}
                      className={`text-xs font-semibold px-2.5 py-1.5 rounded-lg border transition-all flex items-center space-x-1 ${
                        isActive
                          ? 'border-amber-200 text-amber-800 bg-amber-50 hover:bg-amber-100'
                          : 'border-emerald-200 text-emerald-800 bg-emerald-50 hover:bg-emerald-100'
                      }`}
                    >
                      <Power className="w-3.5 h-3.5" />
                      <span>{isActive ? 'Deactivate' : 'Activate'}</span>
                    </button>
                  </div>

                  <div className="flex items-center space-x-1.5">
                    <button
                      onClick={() => openRadiusModal(loc)}
                      className="text-xs font-bold text-emerald-800 bg-emerald-50 px-2.5 py-1.5 rounded-lg border border-emerald-300 hover:bg-emerald-100 transition-all flex items-center space-x-1"
                      title="Adjust geofence radius perimeter"
                    >
                      <Sliders className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Radius ({loc.geofenceRadiusMeters}m)</span>
                    </button>

                    <button
                      onClick={() => {
                        setSelectedLocation(loc);
                        setIsDetailsModalOpen(true);
                      }}
                      className="text-xs font-semibold text-[#57657A] px-2.5 py-1.5 rounded-lg border border-[#E3E1EA] hover:bg-[#EFEDF6] transition-all"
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
                          className="text-xs font-semibold text-slate-700 px-2 py-1.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-200 transition-all flex items-center space-x-1"
                        >
                          <Lock className="w-3.5 h-3.5 text-amber-600" />
                          <span>Lock</span>
                        </button>

                        <button
                          onClick={() => handleDeleteLocation(loc.id, loc.locationName)}
                          title="Delete this location"
                          className="text-xs font-semibold text-rose-600 px-2 py-1.5 rounded-lg border border-rose-200 hover:bg-rose-50 transition-all flex items-center space-x-1"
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
        <div className="fixed inset-0 z-[1000] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl max-w-lg w-full border border-slate-200 shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="p-5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div className="flex items-center space-x-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-xs">
                  <Sliders className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-slate-900">Adjust Geofence Radius</h3>
                  <p className="text-[11px] text-slate-500">
                    HOD Governance Perimeter Control (50m - 1000m)
                  </p>
                </div>
              </div>
              <button
                onClick={() => setRadiusModalLocation(null)}
                className="w-8 h-8 rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-100 flex items-center justify-center transition-all"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleUpdateRadius} className="p-5 space-y-4 text-xs">
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl space-y-1">
                <div className="font-bold text-emerald-950 flex items-center space-x-1.5">
                  <Lock className="w-3.5 h-3.5 text-emerald-700" />
                  <span>{radiusModalLocation.locationName}</span>
                </div>
                <div className="text-[11px] text-emerald-800">
                  Canonical Coordinates: <span className="font-mono font-bold">{radiusModalLocation.latitude.toFixed(7)}, {radiusModalLocation.longitude.toFixed(7)}</span> (Permanently Locked)
                </div>
              </div>

              {/* Radius Control */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-slate-800">
                    Geofence Radius Perimeter: <span className="font-mono text-emerald-700 text-sm">{newRadiusInput}m</span>
                  </label>
                  <div className="flex items-center space-x-1">
                    <input
                      type="number"
                      min="50"
                      max="1000"
                      step="10"
                      value={newRadiusInput}
                      onChange={(e) => setNewRadiusInput(Math.max(50, Math.min(1000, Number(e.target.value))))}
                      className="w-20 px-2 py-1 text-xs text-right font-mono font-bold rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-emerald-600"
                    />
                    <span className="text-slate-500 font-semibold">m</span>
                  </div>
                </div>

                <input
                  type="range"
                  min="50"
                  max="1000"
                  step="25"
                  value={newRadiusInput}
                  onChange={(e) => setNewRadiusInput(Number(e.target.value))}
                  className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-emerald-600"
                />

                {/* Quick Presets */}
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-[11px] text-slate-500 font-medium">Presets:</span>
                  {[50, 100, 150, 200, 300, 500, 1000].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setNewRadiusInput(preset)}
                      className={`px-2.5 py-0.5 text-[11px] rounded-lg font-medium border transition-colors ${
                        newRadiusInput === preset
                          ? 'bg-emerald-600 text-white border-emerald-600 font-bold shadow-xs'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {preset}m
                    </button>
                  ))}
                </div>
              </div>

              {/* Mandatory Change Reason */}
              <div className="space-y-1.5">
                <label className="font-bold text-slate-800 flex items-center justify-between">
                  <span>Reason for Radius Adjustment <span className="text-rose-600">*</span></span>
                  <span className="text-[10px] text-slate-400 font-normal">Minimum 5 characters</span>
                </label>
                <textarea
                  required
                  rows={2}
                  placeholder="e.g., Expanded perimeter to cover newly inaugurated hospital wing or block."
                  value={radiusChangeReason}
                  onChange={(e) => setRadiusChangeReason(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-emerald-600"
                />
              </div>

              {/* Action Buttons */}
              <div className="pt-2 border-t border-slate-200 flex items-center justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setRadiusModalLocation(null)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isAdjustingRadius || radiusChangeReason.trim().length < 5}
                  className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg shadow-xs disabled:opacity-50 disabled:cursor-not-allowed transition-all"
                >
                  {isAdjustingRadius ? 'Saving...' : 'Save Radius & Log Audit'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
