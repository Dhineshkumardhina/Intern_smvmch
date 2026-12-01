/**
 * ============================================================================
 * INTERNPULSE — PHASE 17E: INSTITUTIONAL REPORT EXPORT MODAL
 * Secure Multi-Format Report Exporter (PDF, CSV, Excel) with Date & Dept Filters,
 * Role-Based Authorization Guardrails, and Formula-Injection Protection.
 * ============================================================================
 */

import React, { useState, useMemo } from 'react';
import { 
  X, 
  Download, 
  FileSpreadsheet, 
  FileText, 
  ShieldCheck, 
  Calendar, 
  Building2, 
  CheckCircle2, 
  AlertCircle,
  Clock,
  Filter
} from 'lucide-react';
import { AuthUser } from '../../core/auth/authUser';
import { 
  institutionalAnalyticsService 
} from '../../core/analytics/institutionalAnalyticsService';
import { AnalyticsExportOptions, ReportExportLogRecord } from '../../data/initialData';
import { internshipRepository } from '../../core/repository/internshipRepository';

interface InstitutionalReportExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: AuthUser;
  defaultReportType?: AnalyticsExportOptions['reportType'];
  defaultDepartmentCode?: string;
}

export const InstitutionalReportExportModal: React.FC<InstitutionalReportExportModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  defaultReportType,
  defaultDepartmentCode,
}) => {
  const isSuperAdmin = currentUser.role === 'admin' || currentUser.role === 'super_admin';
  const isHod = currentUser.role === 'hod';
  const isMentor = currentUser.role === 'mentor';
  const isStudent = currentUser.role === 'student';

  const userDept = currentUser.departmentCode || currentUser.dept?.split(' ')[0] || 'ADMIN';

  // State
  const [activeTab, setActiveTab] = useState<'generate' | 'logs'>('generate');
  const [reportType, setReportType] = useState<AnalyticsExportOptions['reportType']>(
    defaultReportType || (isStudent ? 'student_dossier' : isSuperAdmin ? 'institution_summary' : isHod ? 'department_performance' : 'attendance_master')
  );
  const [format, setFormat] = useState<'csv' | 'xlsx' | 'pdf'>('xlsx');
  const [departmentCode, setDepartmentCode] = useState<string>(
    defaultDepartmentCode || (isSuperAdmin ? 'ALL' : userDept)
  );
  const [startDate, setStartDate] = useState<string>('2026-01-01');
  const [endDate, setEndDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [isExporting, setIsExporting] = useState(false);
  const [exportSuccess, setExportSuccess] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const departments = useMemo(() => {
    return internshipRepository.getAllDepartments().filter((d) => d.status === 'active');
  }, []);

  const exportLogs = useMemo(() => {
    return institutionalAnalyticsService.getExportLogs(currentUser, departmentCode);
  }, [currentUser, departmentCode, exportSuccess]);

  if (!isOpen) return null;

  const handleDownload = async () => {
    setIsExporting(true);
    setExportError(null);
    setExportSuccess(null);

    try {
      const options: AnalyticsExportOptions = {
        reportType,
        format,
        departmentCode: isSuperAdmin ? departmentCode : userDept,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        studentId: isStudent ? (currentUser.studentId || currentUser.id) : undefined,
      };

      const result = await institutionalAnalyticsService.exportAnalyticsReport(options, currentUser);

      if (format === 'pdf') {
        const textBody = String(result.content || '');
        const printWin = typeof window !== 'undefined' ? window.open('', '_blank', 'width=960,height=720') : null;
        if (printWin) {
          const escaped = textBody
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
          printWin.document.write(`<!doctype html><html><head><title>${result.fileName}</title><style>body{font-family:'IBM Plex Sans',Arial,sans-serif;padding:32px;color:#111827}h1{font-size:18px;margin:0 0 4px;color:#3A4482}p{font-size:12px;color:#6b7280;margin:0 0 16px}pre{font-family:'IBM Plex Mono',monospace;font-size:11px;line-height:1.5;white-space:pre-wrap;background:#f9fafb;border:1px solid #e5e7eb;padding:16px;border-radius:8px}@media print{body{padding:12px}}</style></head><body><h1>Sri Manakula Vinayagar Medical College &amp; Hospital — InternPulse</h1><p>Report: ${reportType.replace(/_/g, ' ')} • Records: ${result.recordCount}</p><pre>${escaped}</pre><script>window.onload=function(){window.print();}</script></body></html>`);
          printWin.document.close();
          setExportSuccess(`Opened printable PDF view for ${result.fileName} (${result.recordCount} records)`);
          return;
        }
      }

      // Trigger browser download for XLSX / CSV (or fallback if popup blocked)
      let blob: Blob;
      if (format === 'xlsx') {
        blob = new Blob([result.content as any], {
          type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        });
      } else if (format === 'csv') {
        blob = new Blob([result.content as string], { type: 'text/csv;charset=utf-8;' });
      } else {
        blob = new Blob([result.content as string], { type: 'text/plain;charset=utf-8;' });
      }

      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = format === 'pdf' ? result.fileName.replace(/\.pdf$/i, '.txt') : result.fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      setExportSuccess(`Successfully generated ${result.fileName} (${result.recordCount} records)`);
    } catch (err: any) {
      setExportError(err?.message || 'Failed to generate report.');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60  animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-lg border border-neutral-200 flex flex-col max-h-[90vh] overflow-hidden">
        
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-neutral-200">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-xl bg-[#3A4482] text-white flex items-center justify-center font-bold">
              <Download className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-neutral-900">Export Report</h2>
              <p className="text-xs text-neutral-500">
                Download attendance, location check, or mentor reports ({userDept})
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-neutral-500 hover:text-neutral-900 rounded-lg hover:bg-neutral-100 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Controls */}
        <div className="flex items-center space-x-2 pt-3 pb-2 border-b border-neutral-200 text-xs">
          <button
            onClick={() => setActiveTab('generate')}
            className={`px-3 py-1.5 rounded-lg font-semibold transition ${
              activeTab === 'generate'
                ? 'bg-[#3A4482] text-white'
                : 'text-neutral-600 hover:bg-neutral-100'
            }`}
          >
            Export
          </button>
          <button
            onClick={() => setActiveTab('logs')}
            className={`px-3 py-1.5 rounded-lg font-semibold transition ${
              activeTab === 'logs'
                ? 'bg-[#3A4482] text-white'
                : 'text-neutral-600 hover:bg-neutral-100'
            }`}
          >
            History ({exportLogs.length})
          </button>
        </div>

        {/* Body Content */}
        <div className="flex-1 overflow-y-auto py-4 space-y-4 pr-1">
          {activeTab === 'generate' ? (
            <>
              {/* Report Type Selector */}
              <div>
                <label className="block text-xs font-semibold text-neutral-800 mb-1.5">Report Type</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  {isSuperAdmin && (
                    <button
                      type="button"
                      onClick={() => setReportType('institution_summary')}
                      className={`p-3 rounded-xl border text-left transition ${
                        reportType === 'institution_summary'
                          ? 'border-[#3A4482] bg-[#3A4482]/5 text-neutral-900 font-semibold'
                          : 'border-neutral-200 hover:bg-neutral-50 text-neutral-800'
                      }`}
                    >
                      College Summary
                      <p className="text-[11px] text-neutral-500 font-normal mt-0.5">All departments overview</p>
                    </button>
                  )}

                  {(isSuperAdmin || isHod) && (
                    <button
                      type="button"
                      onClick={() => setReportType('department_performance')}
                      className={`p-3 rounded-xl border text-left transition ${
                        reportType === 'department_performance'
                          ? 'border-[#3A4482] bg-[#3A4482]/5 text-neutral-900 font-semibold'
                          : 'border-neutral-200 hover:bg-neutral-50 text-neutral-800'
                      }`}
                    >
                      Department Summary
                      <p className="text-[11px] text-neutral-500 font-normal mt-0.5">Batches & completion</p>
                    </button>
                  )}

                  {!isStudent && (
                    <button
                      type="button"
                      onClick={() => setReportType('attendance_master')}
                      className={`p-3 rounded-xl border text-left transition ${
                        reportType === 'attendance_master'
                          ? 'border-[#3A4482] bg-[#3A4482]/5 text-neutral-900 font-semibold'
                          : 'border-neutral-200 hover:bg-neutral-50 text-neutral-800'
                      }`}
                    >
                      Attendance Report
                      <p className="text-[11px] text-neutral-500 font-normal mt-0.5">Daily attendance & status</p>
                    </button>
                  )}

                  {!isStudent && (
                    <button
                      type="button"
                      onClick={() => setReportType('verification_audit')}
                      className={`p-3 rounded-xl border text-left transition ${
                        reportType === 'verification_audit'
                          ? 'border-[#3A4482] bg-[#3A4482]/5 text-neutral-900 font-semibold'
                          : 'border-neutral-200 hover:bg-neutral-50 text-neutral-800'
                      }`}
                    >
                      Location Checks
                      <p className="text-[11px] text-neutral-500 font-normal mt-0.5">GPS verification results</p>
                    </button>
                  )}

                  {!isStudent && (
                    <button
                      type="button"
                      onClick={() => setReportType('mentor_workload')}
                      className={`p-3 rounded-xl border text-left transition ${
                        reportType === 'mentor_workload'
                          ? 'border-[#3A4482] bg-[#3A4482]/5 text-neutral-900 font-semibold'
                          : 'border-neutral-200 hover:bg-neutral-50 text-neutral-800'
                      }`}
                    >
                      Mentor Summary
                      <p className="text-[11px] text-neutral-500 font-normal mt-0.5">Students per mentor</p>
                    </button>
                  )}

                  {isStudent && (
                    <button
                      type="button"
                      onClick={() => setReportType('student_dossier')}
                      className="p-3 rounded-xl border border-[#3A4482] bg-[#3A4482]/5 text-neutral-900 font-semibold text-left"
                    >
                      My Attendance Report
                      <p className="text-[11px] text-neutral-500 font-normal mt-0.5">Attendance & location checks</p>
                    </button>
                  )}
                </div>
              </div>

              {/* Format Selector */}
              <div>
                <label className="block text-xs font-semibold text-neutral-800 mb-1.5">Format</label>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setFormat('xlsx')}
                    className={`p-2.5 rounded-xl border flex items-center justify-center space-x-1.5 font-semibold transition ${
                      format === 'xlsx'
                        ? 'border-[#3A4482] bg-[#3A4482]/5 text-neutral-900'
                        : 'border-neutral-200 text-neutral-600 hover:bg-neutral-50'
                    }`}
                  >
                    <FileSpreadsheet className="w-4 h-4" />
                    <span>Excel (.xlsx)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFormat('csv')}
                    className={`p-2.5 rounded-xl border flex items-center justify-center space-x-1.5 font-semibold transition ${
                      format === 'csv'
                        ? 'border-[#3A4482] bg-[#3A4482]/5 text-neutral-900'
                        : 'border-neutral-200 text-neutral-600 hover:bg-neutral-50'
                    }`}
                  >
                    <FileText className="w-4 h-4" />
                    <span>CSV</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFormat('pdf')}
                    className={`p-2.5 rounded-xl border flex items-center justify-center space-x-1.5 font-semibold transition ${
                      format === 'pdf'
                        ? 'border-[#3A4482] bg-[#3A4482]/5 text-neutral-900'
                        : 'border-neutral-200 text-neutral-600 hover:bg-neutral-50'
                    }`}
                  >
                    <FileText className="w-4 h-4" />
                    <span>PDF</span>
                  </button>
                </div>
              </div>

              {/* Date Range */}
              <div className="p-3.5 bg-neutral-50 rounded-xl border border-neutral-200 space-y-2.5">
                <div className={`grid grid-cols-1 ${isSuperAdmin ? 'sm:grid-cols-3' : 'sm:grid-cols-2'} gap-3 text-xs`}>
                  {isSuperAdmin && (
                    <div>
                      <label className="block text-[11px] font-medium text-neutral-600 mb-1">Department</label>
                      <select
                        value={departmentCode}
                        onChange={(e) => setDepartmentCode(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white font-medium focus:outline-none focus:border-[#3A4482]"
                      >
                        <option value="ALL">All Departments</option>
                        {departments.map((d) => (
                          <option key={d.code} value={d.code}>
                            {d.code} — {d.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Start Date */}
                  <div>
                    <label className="block text-[11px] font-medium text-neutral-600 mb-1">From</label>
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white font-mono focus:outline-none focus:border-[#3A4482]"
                    />
                  </div>

                  {/* End Date */}
                  <div>
                    <label className="block text-[11px] font-medium text-neutral-600 mb-1">To</label>
                    <input
                      type="date"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white font-mono focus:outline-none focus:border-[#3A4482]"
                    />
                  </div>
                </div>
              </div>

              {/* Status & Error Alerts */}
              {exportError && (
                <div className="p-3 bg-neutral-50 border border-neutral-200 text-neutral-800 text-xs rounded-xl flex items-center space-x-2">
                  <AlertCircle className="w-4 h-4 text-neutral-900 shrink-0" />
                  <span>{exportError}</span>
                </div>
              )}

              {exportSuccess && (
                <div className="p-3 bg-neutral-50 border border-neutral-200 text-neutral-800 text-xs rounded-xl flex items-center space-x-2">
                  <CheckCircle2 className="w-4 h-4 text-neutral-900 shrink-0" />
                  <span>{exportSuccess}</span>
                </div>
              )}
            </>
          ) : (
            /* Historical Export Logs Tab */
            <div className="space-y-2">
              {exportLogs.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#57657A]">
                  No export activity recorded yet.
                </div>
              ) : (
                exportLogs.map((log) => (
                  <div key={log.id} className="p-3 rounded-xl border border-neutral-200 bg-[#FBF8FF] flex items-center justify-between text-xs">
                    <div>
                      <div className="flex items-center space-x-2">
                        <span className="font-bold text-[#1A1B22]">{log.fileName}</span>
                        <span className="px-2 py-0.5 bg-[#DEE0FF] text-[#00105C] font-bold rounded-full text-[10px] uppercase">
                          {log.format}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#57657A] mt-0.5">
                        Generated by {log.requestedByName} ({log.requestedByRole}) • {log.recordCount} rows • {new Date(log.createdAt).toLocaleString()}
                      </p>
                    </div>
                    <span className="text-[11px] font-mono text-[#57657A]">{log.departmentFilter || 'ALL'}</span>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="pt-4 border-t border-neutral-200 flex items-center justify-between">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-[#57657A] hover:bg-[#F3F2F8] transition"
          >
            Cancel
          </button>

          {activeTab === 'generate' && (
            <button
              type="button"
              onClick={handleDownload}
              disabled={isExporting}
              className="px-5 py-2 rounded-xl bg-[#24389C] text-white text-xs font-bold hover:bg-[#1E2E80] transition shadow-sm flex items-center space-x-2 disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              <span>{isExporting ? 'Generating Report...' : `Export ${format.toUpperCase()}`}</span>
            </button>
          )}
        </div>

      </div>
    </div>
  );
};

