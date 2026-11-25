import React from 'react';
import { 
  X, 
  Calendar, 
  Clock, 
  MapPin, 
  CheckCircle2, 
  AlertTriangle, 
  UserCheck, 
  Building2, 
  ShieldCheck, 
  FileText 
} from 'lucide-react';
import { StudentRecord } from '../../data/initialData';
import { internshipRepository } from '../../core/repository/internshipRepository';

interface StudentAttendanceModalProps {
  isOpen: boolean;
  onClose: () => void;
  student: StudentRecord | null;
}

export const StudentAttendanceModal: React.FC<StudentAttendanceModalProps> = ({
  isOpen,
  onClose,
  student,
}) => {
  if (!isOpen || !student) return null;

  const stats = internshipRepository.getStudentAttendanceStats(student.studentId);
  const rate = stats.attendanceRate;

  const isHigh = rate >= 85;
  const isAvg = rate >= 75 && rate < 85;
  const isShortage = rate < 75;

  return (
    <div className="fixed inset-0 z-[1000] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-2xl w-full border border-slate-200 shadow-2xl overflow-hidden my-8 animate-in fade-in zoom-in-95 duration-200">
        
        {/* Header */}
        <div className="p-5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center font-bold text-sm shadow-xs">
              {student.studentName.slice(0, 1)}
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h3 className="font-bold text-base text-slate-900">{student.studentName}</h3>
                <span className="font-mono text-xs text-slate-600 bg-slate-200/70 px-2 py-0.5 rounded font-semibold">
                  {student.studentId}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {student.dept} • Guide: {student.mentor} • Host: {student.company}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-100 flex items-center justify-center transition-all"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto text-xs">
          
          {/* Main Attendance Percentage Banner */}
          <div className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
            isHigh
              ? 'bg-emerald-50/70 border-emerald-200'
              : isAvg
              ? 'bg-amber-50/70 border-amber-200'
              : 'bg-rose-50/70 border-rose-200'
          }`}>
            <div>
              <span className="text-[11px] font-semibold text-slate-600 uppercase tracking-wider block">
                Cumulative Attendance Compliance
              </span>
              <div className="flex items-baseline space-x-2 mt-1">
                <span className={`text-3xl font-extrabold font-mono ${
                  isHigh ? 'text-emerald-700' : isAvg ? 'text-amber-700' : 'text-rose-700'
                }`}>
                  {rate}%
                </span>
                <span className={`text-xs font-bold px-2 py-0.5 rounded-full border ${
                  isHigh
                    ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                    : isAvg
                    ? 'bg-amber-100 text-amber-800 border-amber-300'
                    : 'bg-rose-100 text-rose-800 border-rose-300'
                }`}>
                  {isHigh ? 'Regular & Compliant' : isAvg ? 'Acceptable (Warning Threshold)' : '⚠️ Attendance Shortage (<75%)'}
                </span>
              </div>
              <p className="text-[11px] text-slate-600 mt-1">
                {isShortage
                  ? 'Attendance is below institutional 75% minimum requirement. Parent/Mentor notification recommended.'
                  : 'Student meets SMVEC and statutory University attendance requirements.'}
              </p>
            </div>

            {/* Progress Bar with 75% Requirement Marker */}
            <div className="w-full sm:w-44 space-y-1">
              <div className="flex justify-between text-[10px] text-slate-500 font-medium">
                <span>0%</span>
                <span className="text-amber-700 font-bold">Min 75%</span>
                <span>100%</span>
              </div>
              <div className="w-full bg-slate-200 h-2.5 rounded-full overflow-hidden relative">
                <div 
                  className={`h-full rounded-full transition-all duration-500 ${
                    isHigh ? 'bg-emerald-600' : isAvg ? 'bg-amber-500' : 'bg-rose-600'
                  }`}
                  style={{ width: `${Math.min(100, Math.max(0, rate))}%` }}
                />
              </div>
            </div>
          </div>

          {/* 4 Attendance Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 text-center">
              <span className="text-[11px] font-medium text-slate-500 block">Total Sessions</span>
              <span className="text-xl font-bold text-slate-900 mt-1 block">{stats.totalSessions}</span>
              <span className="text-[10px] text-slate-400 mt-0.5 block">Working Days</span>
            </div>

            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 text-center">
              <span className="text-[11px] font-medium text-slate-500 block">Present / On Time</span>
              <span className="text-xl font-bold text-emerald-700 mt-1 block">{stats.presentCount}</span>
              <span className="text-[10px] text-slate-400 mt-0.5 block">Sessions attended</span>
            </div>

            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 text-center">
              <span className="text-[11px] font-medium text-slate-500 block">Total Hours</span>
              <span className="text-xl font-bold text-blue-700 mt-1 block">{stats.totalHours} hrs</span>
              <span className="text-[10px] text-slate-400 mt-0.5 block">Work logged</span>
            </div>

            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 text-center">
              <span className="text-[11px] font-medium text-slate-500 block">Absent / Late</span>
              <span className={`text-xl font-bold mt-1 block ${stats.absentCount > 0 ? 'text-rose-600' : 'text-slate-700'}`}>
                {stats.absentCount + stats.lateCount}
              </span>
              <span className="text-[10px] text-slate-400 mt-0.5 block">{stats.lateCount} late • {stats.absentCount} missed</span>
            </div>
          </div>

          {/* Detailed Session History */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h4 className="font-bold text-slate-900 text-xs flex items-center space-x-1.5">
                <Calendar className="w-3.5 h-3.5 text-blue-600" />
                <span>Recorded Daily Attendance Sessions</span>
              </h4>
              <span className="text-[11px] text-slate-500 font-medium">
                {stats.sessions.length} Logged Entries
              </span>
            </div>

            {stats.sessions.length === 0 ? (
              <div className="p-6 bg-slate-50 rounded-xl border border-dashed border-slate-200 text-center text-slate-500">
                <p className="font-medium">No individual check-in sessions recorded yet.</p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Attendance percentage is derived from cumulative logged hours ({student.hours}h) and progress status.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden bg-white">
                {stats.sessions.map((sess) => (
                  <div key={sess.id} className="p-3 flex items-center justify-between hover:bg-slate-50/70 transition-colors">
                    <div className="space-y-0.5">
                      <div className="flex items-center space-x-2">
                        <span className="font-bold font-mono text-slate-900">{sess.sessionDate}</span>
                        <span className={`text-[10px] font-bold uppercase px-1.5 py-0.2 rounded border ${
                          sess.status === 'present'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : sess.status === 'late'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : sess.status === 'half_day'
                            ? 'bg-blue-50 text-blue-800 border-blue-200'
                            : 'bg-rose-50 text-rose-800 border-rose-200'
                        }`}>
                          {sess.status}
                        </span>
                        {sess.isVerified && (
                          <span className="text-[10px] font-semibold text-emerald-700 flex items-center space-x-0.5">
                            <ShieldCheck className="w-3 h-3" />
                            <span>GPS Verified</span>
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 flex items-center space-x-2">
                        {sess.checkInAt && <span>In: {sess.checkInAt}</span>}
                        {sess.checkOutAt && <span>• Out: {sess.checkOutAt}</span>}
                        {sess.locationName && <span>• {sess.locationName}</span>}
                      </div>
                    </div>

                    <div className="text-right">
                      <span className="font-bold font-mono text-slate-900 block">{sess.totalHours} hrs</span>
                      <span className="text-[10px] text-slate-400">Duration</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-200 flex justify-end bg-slate-50">
          <button
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold rounded-xl bg-white border border-slate-200 text-slate-600 hover:bg-slate-100 transition-all shadow-2xs"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

