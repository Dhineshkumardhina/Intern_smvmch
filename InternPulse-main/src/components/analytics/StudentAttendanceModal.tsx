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
    <div className="fixed inset-0 z-[1000] bg-black/60  flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-2xl w-full border border-neutral-200 shadow-lg overflow-hidden my-8 animate-in fade-in zoom-in-95 duration-200">
        
        {/* Header */}
        <div className="p-5 border-b border-neutral-200 flex items-center justify-between bg-neutral-50">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-neutral-900 text-white flex items-center justify-center font-bold text-sm shadow-xs">
              {student.studentName.slice(0, 1)}
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h3 className="font-bold text-base text-neutral-900">{student.studentName}</h3>
                <span className="font-mono text-xs text-neutral-600 bg-neutral-200/70 px-2 py-0.5 rounded font-semibold">
                  {student.studentId}
                </span>
              </div>
              <p className="text-xs text-neutral-500 mt-0.5">
                {student.dept} • Guide: {student.mentor} • Host: {student.company}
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

        {/* Content Body */}
        <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto text-xs">
          
          {/* Main Attendance Percentage Banner */}
          <div className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
            isHigh
              ? 'bg-neutral-50/70 border-neutral-200'
              : isAvg
              ? 'bg-neutral-50/70 border-neutral-200'
              : 'bg-neutral-50/70 border-neutral-200'
          }`}>
            <div>
              <span className="text-[11px] font-semibold text-neutral-600 uppercase tracking-wider block">
                Cumulative Attendance Compliance
              </span>
              <div className="flex items-baseline space-x-2 mt-1">
                <span className={`text-3xl font-extrabold font-mono ${
                  isHigh ? 'text-neutral-800' : isAvg ? 'text-neutral-800' : 'text-neutral-800'
                }`}>
                  {rate}%
                </span>
                <span className={`text-xs font-bold px-2 py-0.5 rounded-full border ${
                  isHigh
                    ? 'bg-neutral-100 text-neutral-800 border-neutral-300'
                    : isAvg
                    ? 'bg-neutral-100 text-neutral-800 border-neutral-300'
                    : 'bg-neutral-100 text-neutral-800 border-neutral-300'
                }`}>
                  {isHigh ? 'Regular & Compliant' : isAvg ? 'Acceptable (Warning Threshold)' : '⚠️ Attendance Shortage (<75%)'}
                </span>
              </div>
              <p className="text-[11px] text-neutral-600 mt-1">
                {isShortage
                  ? 'Attendance is below institutional 75% minimum requirement. Parent/Mentor notification recommended.'
                  : 'Student meets SMVEC and statutory University attendance requirements.'}
              </p>
            </div>

            {/* Progress Bar with 75% Requirement Marker */}
            <div className="w-full sm:w-44 space-y-1">
              <div className="flex justify-between text-[10px] text-neutral-500 font-medium">
                <span>0%</span>
                <span className="text-neutral-800 font-bold">Min 75%</span>
                <span>100%</span>
              </div>
              <div className="w-full bg-neutral-200 h-2.5 rounded-full overflow-hidden relative">
                <div 
                  className={`h-full rounded-full transition-all duration-500 ${
                    isHigh ? 'bg-neutral-900' : isAvg ? 'bg-neutral-700' : 'bg-neutral-900'
                  }`}
                  style={{ width: `${Math.min(100, Math.max(0, rate))}%` }}
                />
              </div>
            </div>
          </div>

          {/* 4 Attendance Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-neutral-50 p-3.5 rounded-xl border border-neutral-200 text-center">
              <span className="text-[11px] font-medium text-neutral-500 block">Total Sessions</span>
              <span className="text-xl font-bold text-neutral-900 mt-1 block">{stats.totalSessions}</span>
              <span className="text-[10px] text-neutral-400 mt-0.5 block">Working Days</span>
            </div>

            <div className="bg-neutral-50 p-3.5 rounded-xl border border-neutral-200 text-center">
              <span className="text-[11px] font-medium text-neutral-500 block">Present / On Time</span>
              <span className="text-xl font-bold text-neutral-800 mt-1 block">{stats.presentCount}</span>
              <span className="text-[10px] text-neutral-400 mt-0.5 block">Sessions attended</span>
            </div>

            <div className="bg-neutral-50 p-3.5 rounded-xl border border-neutral-200 text-center">
              <span className="text-[11px] font-medium text-neutral-500 block">Total Hours</span>
              <span className="text-xl font-bold text-neutral-800 mt-1 block">{stats.totalHours} hrs</span>
              <span className="text-[10px] text-neutral-400 mt-0.5 block">Work logged</span>
            </div>

            <div className="bg-neutral-50 p-3.5 rounded-xl border border-neutral-200 text-center">
              <span className="text-[11px] font-medium text-neutral-500 block">Absent / Late</span>
              <span className={`text-xl font-bold mt-1 block ${stats.absentCount > 0 ? 'text-neutral-900' : 'text-neutral-700'}`}>
                {stats.absentCount + stats.lateCount}
              </span>
              <span className="text-[10px] text-neutral-400 mt-0.5 block">{stats.lateCount} late • {stats.absentCount} missed</span>
            </div>
          </div>

          {/* Detailed Session History */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between border-b border-neutral-200 pb-2">
              <h4 className="font-bold text-neutral-900 text-xs flex items-center space-x-1.5">
                <Calendar className="w-3.5 h-3.5 text-neutral-900" />
                <span>Recorded Daily Attendance Sessions</span>
              </h4>
              <span className="text-[11px] text-neutral-500 font-medium">
                {stats.sessions.length} Logged Entries
              </span>
            </div>

            {stats.sessions.length === 0 ? (
              <div className="p-6 bg-neutral-50 rounded-xl border border-dashed border-neutral-200 text-center text-neutral-500">
                <p className="font-medium">No individual check-in sessions recorded yet.</p>
                <p className="text-[11px] text-neutral-400 mt-0.5">
                  Attendance percentage is derived from cumulative logged hours ({student.hours}h) and progress status.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-neutral-100 border border-neutral-200 rounded-xl overflow-hidden bg-white">
                {stats.sessions.map((sess) => (
                  <div key={sess.id} className="p-3 flex items-center justify-between hover:bg-neutral-50/70 transition-colors">
                    <div className="space-y-0.5">
                      <div className="flex items-center space-x-2">
                        <span className="font-bold font-mono text-neutral-900">{sess.sessionDate}</span>
                        <span className={`text-[10px] font-bold uppercase px-1.5 py-0.2 rounded border ${
                          sess.status === 'present'
                            ? 'bg-neutral-50 text-neutral-800 border-neutral-200'
                            : sess.status === 'late'
                            ? 'bg-neutral-50 text-neutral-800 border-neutral-200'
                            : sess.status === 'half_day'
                            ? 'bg-neutral-50 text-neutral-800 border-neutral-200'
                            : 'bg-neutral-50 text-neutral-800 border-neutral-200'
                        }`}>
                          {sess.status}
                        </span>
                        {sess.isVerified && (
                          <span className="text-[10px] font-semibold text-neutral-800 flex items-center space-x-0.5">
                            <ShieldCheck className="w-3 h-3" />
                            <span>GPS Verified</span>
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-neutral-500 flex items-center space-x-2">
                        {sess.checkInAt && <span>In: {sess.checkInAt}</span>}
                        {sess.checkOutAt && <span>• Out: {sess.checkOutAt}</span>}
                        {sess.locationName && <span>• {sess.locationName}</span>}
                      </div>
                    </div>

                    <div className="text-right">
                      <span className="font-bold font-mono text-neutral-900 block">{sess.totalHours} hrs</span>
                      <span className="text-[10px] text-neutral-400">Duration</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-neutral-200 flex justify-end bg-neutral-50">
          <button
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold rounded-xl bg-white border border-neutral-200 text-neutral-600 hover:bg-neutral-100 transition-all shadow-2xs"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

