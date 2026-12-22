import React, { useEffect, useState } from 'react';
import {
  FileSpreadsheet,
  FileText,
  FileDown,
  Printer,
  Calendar,
  Search,
  CheckCircle2,
  Clock,
  Filter,
  Flame,
  TableProperties,
  Camera,
  QrCode,
  Smartphone,
  X,
  AlertCircle,
  BarChart3,
} from 'lucide-react';
import {
  AttendanceRecord,
  CurrentUser,
  DayOffScheduleConfig,
  Department,
  Employee,
  LeaveRequest,
  SystemSettings,
} from '../../types';
import { canUserDo, exportToExcel } from '../../utils/helpers';
import {
  AttendanceTimingStatus,
  evaluateRecordInOutStatuses,
  formatClockString12h,
  formatDateTime12h,
  formatTimeHHMM12h,
  getShiftLabel,
  parseCompanyShiftConfig,
  parseEmployeeWeeklySchedulesMap,
  resolveEmployeeScheduleForDate,
} from '../../services/shifts';
import {
  buildAttendanceExportRows,
  exportAttendanceCsvWithSaveDialog,
  exportAttendancePdf,
} from '../../utils/attendanceExport';
import type { PdfOrientation } from '../../utils/pdfConfig';
import { PdfOrientationDialog } from '../ui/PdfOrientationDialog';
import { GpsHeatmapView } from '../reports/GpsHeatmapView';
import { AttendanceAnalyticsPanel } from '../reports/AttendanceAnalyticsPanel';
import { useFeedback } from '../ui/FeedbackSystem';

interface ReportsViewProps {
  attendance: AttendanceRecord[];
  employees?: Employee[];
  departments?: Department[];
  leaves?: LeaveRequest[];
  dayOffConfig?: DayOffScheduleConfig;
  settings?: SystemSettings;
  currentUser?: CurrentUser | null;
  onSyncDateRange?: (fromDate: string, toDate: string) => Promise<unknown>;
  onFetchPhotos?: (
    logId: string
  ) => Promise<{ check_in_photo: string | null; check_out_photo: string | null }>;
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  attendance,
  employees = [],
  departments = [],
  leaves = [],
  dayOffConfig,
  settings,
  currentUser,
  onSyncDateRange,
  onFetchPhotos,
}) => {
  const { toast } = useFeedback();
  const canExport = currentUser ? canUserDo(currentUser.employee, 'export') : true;
  const isAdmin = Boolean(
    currentUser && (currentUser.employee.role || '').toLowerCase() === 'admin'
  );
  const canAdminPayrollExport = canExport && isAdmin;
  const [activeReportTab, setActiveReportTab] = useState<'table' | 'analytics' | 'heatmap'>('table');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [fromDate, setFromDate] = useState<string>('2026-11-01');
  const [toDate, setToDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [selectedEvidence, setSelectedEvidence] = useState<AttendanceRecord | null>(null);
  const [isLoadingPhotos, setIsLoadingPhotos] = useState<boolean>(false);
  const [isPdfDialogOpen, setIsPdfDialogOpen] = useState<boolean>(false);
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);
  const [isExportingCsv, setIsExportingCsv] = useState<boolean>(false);

  const shiftConfig = React.useMemo(() => parseCompanyShiftConfig(settings), [settings]);
  const weeklySchedulesMap = React.useMemo(
    () => parseEmployeeWeeklySchedulesMap(settings),
    [settings]
  );
  const empMap = React.useMemo(
    () => new Map(employees.map((e) => [e.emp_id, e])),
    [employees]
  );

  useEffect(() => {
    if (!onSyncDateRange || !fromDate || !toDate || fromDate > toDate) return;
    void onSyncDateRange(fromDate, toDate);
  }, [fromDate, toDate, onSyncDateRange]);

  useEffect(() => {
    if (!selectedEvidence) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape') return;
      if (document.querySelector('[role="alertdialog"]')) return;
      ev.preventDefault();
      setSelectedEvidence(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedEvidence]);

  const handleOpenEvidence = async (record: AttendanceRecord) => {
    setSelectedEvidence(record);
    if (!onFetchPhotos || record.check_in_photo || record.check_out_photo || !record.log_id) {
      return;
    }
    setIsLoadingPhotos(true);
    try {
      const photos = await onFetchPhotos(record.log_id);
      setSelectedEvidence((prev) =>
        prev && prev.log_id === record.log_id
          ? {
              ...prev,
              check_in_photo: photos.check_in_photo ?? prev.check_in_photo ?? null,
              check_out_photo: photos.check_out_photo ?? prev.check_out_photo ?? null,
            }
          : prev
      );
    } finally {
      setIsLoadingPhotos(false);
    }
  };

  const attendanceDateEmpSet = new Set(
    attendance.map((r) => `${r.emp_id}_${r.date}`)
  );

  // Build synthetic Day Off status rows for dates in [fromDate, toDate] when filtering by Day Off
  const scheduledDayOffRows: AttendanceRecord[] = React.useMemo(() => {
    if (!fromDate || !toDate || fromDate > toDate) return [];
    const activeEmps = employees.filter((e) => e.status === 'Active');
    const out: AttendanceRecord[] = [];
    const start = new Date(`${fromDate}T00:00:00Z`);
    const end = new Date(`${toDate}T00:00:00Z`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return [];

    const cursor = new Date(start.getTime());
    let guard = 0;
    while (cursor <= end && guard < 45) {
      const dateStr = cursor.toISOString().slice(0, 10);
      for (const emp of activeEmps) {
        const sched = resolveEmployeeScheduleForDate({
          empId: emp.emp_id,
          dateStr,
          empMode: emp.shift_assignment || 'shift1',
          shiftConfig,
          weeklySchedulesMap,
          dayOffConfig,
        });
        if (!sched.isDayOff) continue;
        if (attendanceDateEmpSet.has(`${emp.emp_id}_${dateStr}`)) continue;
        const onApprovedLeave = leaves.some(
          (l) =>
            l.emp_id === emp.emp_id &&
            l.status === 'Approved' &&
            l.start_date <= dateStr &&
            l.end_date >= dateStr
        );
        if (onApprovedLeave) continue;

        const matchesSearch =
          emp.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
          emp.emp_id.toLowerCase().includes(searchTerm.toLowerCase());
        if (!matchesSearch) continue;

        out.push({
          id: `dayoff_${emp.emp_id}_${dateStr}`,
          log_id: 'DAY-OFF',
          emp_id: emp.emp_id,
          emp_name: emp.name,
          date: dateStr,
          check_in: '—',
          check_out: '—',
          work_hours: null,
          status: 'On Leave',
          device_label: sched.dayOffReason || 'ឈប់ប្រចាំសប្តាហ៍ (Day Off)',
        });
      }
      cursor.setUTCDate(cursor.getUTCDate() + 1);
      guard++;
    }
    return out.sort((a, b) => b.date.localeCompare(a.date));
  }, [dayOffConfig, shiftConfig, weeklySchedulesMap, employees, leaves, fromDate, toDate, searchTerm, attendance]);

  const filtered =
    filterStatus === 'dayoff'
      ? scheduledDayOffRows
      : attendance.filter((rec) => {
          const matchesSearch =
            (rec.emp_name && rec.emp_name.toLowerCase().includes(searchTerm.toLowerCase())) ||
            rec.emp_id.toLowerCase().includes(searchTerm.toLowerCase()) ||
            rec.log_id.toLowerCase().includes(searchTerm.toLowerCase());

          const matchesDate =
            (!fromDate || rec.date >= fromDate) && (!toDate || rec.date <= toDate);

          const matchesStatus =
            filterStatus === 'all' || rec.status.toLowerCase() === filterStatus.toLowerCase();

          return matchesSearch && matchesDate && matchesStatus;
        });

  const presentCount = filtered.filter((r) => r.status === 'Present').length;
  const lateCount = filtered.filter((r) => r.status === 'Late').length;
  const onTimeRate =
    filtered.length > 0 ? Math.round((presentCount / filtered.length) * 100) : 0;
  const totalWorkHours = filtered.reduce((sum, r) => sum + (Number(r.work_hours) || 0), 0);
  const uniqueEmployeesCount = new Set(filtered.map((r) => r.emp_id)).size;

  const filterStatusLabel =
    filterStatus === 'present'
      ? 'ទាន់ពេល (Present)'
      : filterStatus === 'late'
        ? 'យឺត (Late)'
        : filterStatus === 'dayoff'
          ? 'ថ្ងៃឈប់ Day Off'
          : 'ទាំងអស់';

  const exportPeriodLabel = [
    `${fromDate || '...'} ដល់ ${toDate || '...'}`,
    filterStatus !== 'all' ? `ស្ថានភាព: ${filterStatusLabel}` : null,
    searchTerm.trim() ? `ស្វែងរក: "${searchTerm.trim()}"` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const payrollExportFilenameBase = `attendance_payroll_${fromDate || 'start'}_to_${toDate || 'end'}${
    filterStatus !== 'all' ? `_${filterStatus}` : ''
  }`;

  const handleExport = () => {
    if (filtered.length === 0) {
      toast({
        type: 'warning',
        title: 'គ្មានទិន្នន័យសម្រាប់នាំចេញ',
        message: 'សូមពិនិត្យលក្ខខណ្ឌកាលបរិច្ឆេទ ឬស្ថានភាពម្តងទៀត មុនពេល Export Excel។',
      });
      return;
    }
    const data = filtered.map((r) => {
      const timing = evaluateRecordInOutStatuses({
        record: r,
        employee: empMap.get(r.emp_id),
        shiftConfig,
        weeklySchedulesMap,
        dayOffConfig,
      });
      return {
        'កូដ Log': r.log_id,
        'កូដបុគ្គលិក': r.emp_id,
        'ឈ្មោះបុគ្គលិក': r.emp_name || r.emp_id,
        'កាលបរិច្ឆេទ': r.date,
        'វេនធ្វើការ':
          r.shift_label || (r.shift_id ? getShiftLabel(r.shift_id, shiftConfig) : '—'),
        'ម៉ោងចូល': formatClockString12h(r.check_in),
        'ម៉ោងចេញ': formatClockString12h(r.check_out),
        'ម៉ោងការងារ': r.work_hours || '—',
        'ចម្ងាយ GPS (m)': r.distance_meters != null ? `${r.distance_meters} m` : '—',
        'ស្ថានភាពចូល':
          r.log_id === 'DAY-OFF'
            ? 'Day Off (ប្រចាំសប្តាហ៍)'
            : timing.checkInStatus.label,
        'ស្ថានភាពចេញ':
          r.log_id === 'DAY-OFF'
            ? '—'
            : timing.checkOutStatus.label,
      };
    });
    const filename = `attendance_report_${fromDate}_to_${toDate}`;
    exportToExcel(data, filename);
    toast({
      type: 'success',
      title: 'នាំចេញរបាយការណ៍ Excel រួចរាល់',
      message: `បានទាញយក ${filtered.length} កំណត់ត្រា (${filename}.xlsx) ដោយជោគជ័យ។`,
    });
  };

  const handleExportCsv = async () => {
    if (!canAdminPayrollExport || isExportingCsv) return;
    if (filtered.length === 0) {
      toast({
        type: 'warning',
        title: 'គ្មានទិន្នន័យសម្រាប់នាំចេញ CSV',
        message: 'សូមពិនិត្យលក្ខខណ្ឌកាលបរិច្ឆេទ ឬស្ថានភាពម្តងទៀត មុនពេល Export CSV។',
      });
      return;
    }

    setIsExportingCsv(true);
    try {
      const rows = buildAttendanceExportRows(filtered, employees, {
        shiftConfig,
        weeklySchedulesMap,
        dayOffConfig,
      });
      const res = await exportAttendanceCsvWithSaveDialog(rows, payrollExportFilenameBase, {
        includePayrollColumns: true,
      });
      if (res.cancelled) return;
      toast({
        type: 'success',
        title: 'នាំចេញឯកសារ CSV រួចរាល់',
        message: `បានរក្សាទុក ${filtered.length} កំណត់ត្រា (${res.filename}) សម្រាប់ដំណើរការប្រាក់ខែ។`,
      });
    } catch (err: unknown) {
      toast({
        type: 'error',
        title: 'បរាជ័យក្នុងការនាំចេញ CSV',
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setIsExportingCsv(false);
    }
  };

  const handleOpenPdfDialog = () => {
    if (!canAdminPayrollExport) return;
    if (filtered.length === 0) {
      toast({
        type: 'warning',
        title: 'គ្មានទិន្នន័យសម្រាប់នាំចេញ PDF',
        message: 'សូមពិនិត្យលក្ខខណ្ឌកាលបរិច្ឆេទ ឬស្ថានភាពម្តងទៀត មុនពេល Export PDF។',
      });
      return;
    }
    setIsPdfDialogOpen(true);
  };

  const handleExportPdf = async (orientation: PdfOrientation) => {
    if (!canAdminPayrollExport || isExportingPdf) return;
    if (filtered.length === 0) {
      setIsPdfDialogOpen(false);
      return;
    }

    setIsExportingPdf(true);
    try {
      const rows = buildAttendanceExportRows(filtered, employees, {
        shiftConfig,
        weeklySchedulesMap,
        dayOffConfig,
      });
      const res = await exportAttendancePdf({
        rows,
        filenameBase: payrollExportFilenameBase,
        storeName: settings?.Store_Name || 'VK Store',
        subtitle: 'របាយការណ៍វត្តមានសម្រាប់គណនាប្រាក់ខែ (Payroll Attendance Export)',
        periodLabel: exportPeriodLabel,
        orientation,
        includeWorkHoursColumn: true,
        summary: {
          activeStaff: uniqueEmployeesCount,
          presentToday: presentCount,
          onLeaveToday: lateCount,
          attendanceRate: onTimeRate,
        },
        summaryCards: [
          {
            label: 'កំណត់ត្រាសរុប',
            value: String(filtered.length),
            color: '#0f172a',
          },
          {
            label: 'បុគ្គលិកសរុប',
            value: `${uniqueEmployeesCount} នាក់`,
            color: '#4f46e5',
          },
          {
            label: 'ទាន់ពេល / យឺត',
            value: `${presentCount} / ${lateCount}`,
            color: '#059669',
          },
          {
            label: 'ម៉ោងការងារសរុប',
            value: `${totalWorkHours.toFixed(1)} h`,
            color: '#0284c7',
          },
        ],
      });
      setIsPdfDialogOpen(false);
      if (res.cancelled) return;
      toast({
        type: 'success',
        title: 'នាំចេញឯកសារ PDF រួចរាល់',
        message: `បានរក្សាទុក ${res.filename} (${
          orientation === 'landscape' ? 'ផ្ដេក' : 'បញ្ឈរ'
        }) សម្រាប់ដំណើរការប្រាក់ខែ។`,
      });
    } catch (err: unknown) {
      toast({
        type: 'error',
        title: 'បរាជ័យក្នុងការបង្កើត PDF',
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 no-print">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 flex items-center gap-2">
            <FileSpreadsheet className="w-6 h-6 text-indigo-600" />
            <span>របាយការណ៍វត្តមាន (Attendance Reports &amp; Analytics)</span>
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            ពិនិត្យមើល និងទាញយកស្ថិតិវត្តមានបុគ្គលិក ម៉ោងចូល-ចេញ និងផែនទីកម្តៅ GPS Hotspots
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          {activeReportTab === 'table' && (
            <>
              {canExport && (
                <button
                  type="button"
                  onClick={handleExport}
                  className="flex-1 sm:flex-initial min-h-[42px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm flex items-center justify-center gap-1.5 shadow-xs transition-colors cursor-pointer whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-4 h-4 shrink-0" />
                  <span>Export Excel</span>
                </button>
              )}
              {canAdminPayrollExport && (
                <>
                  <button
                    type="button"
                    disabled={isExportingCsv || isExportingPdf}
                    onClick={() => void handleExportCsv()}
                    title="ទាញយកទិន្នន័យវត្តមានជា CSV សម្រាប់ប្រព័ន្ធប្រាក់ខែខាងក្រៅ"
                    className="flex-1 sm:flex-initial min-h-[42px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-1.5 shadow-xs transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                  >
                    <FileDown className="w-4 h-4 shrink-0" />
                    <span>{isExportingCsv ? 'កំពុងទាញយក...' : 'Export CSV'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={isExportingPdf || isExportingCsv}
                    onClick={handleOpenPdfDialog}
                    title="ទាញយកទិន្នន័យវត្តមានជា PDF សម្រាប់ប្រព័ន្ធប្រាក់ខែខាងក្រៅ"
                    className="flex-1 sm:flex-initial min-h-[42px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-1.5 shadow-xs transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                  >
                    <FileText className="w-4 h-4 shrink-0" />
                    <span>{isExportingPdf ? 'កំពុងបង្កើត...' : 'Export PDF'}</span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={handlePrint}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white font-bold text-sm flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">ព្រីន (Print)</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Tabs Navigation Bar */}
      <div className="bg-white p-2 rounded-2xl border border-slate-200/80 shadow-xs flex flex-wrap items-center gap-2 no-print">
        <button
          type="button"
          onClick={() => setActiveReportTab('table')}
          className={`min-h-[40px] px-4 py-2 rounded-xl text-sm font-bold flex items-center gap-2 transition-all cursor-pointer ${
            activeReportTab === 'table'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <TableProperties className="w-4 h-4" />
          <span>តារាងវត្តមាន &amp; កំណត់ត្រា (Logs Table)</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveReportTab('analytics')}
          className={`min-h-[40px] px-4 py-2 rounded-xl text-sm font-bold flex items-center gap-2 transition-all cursor-pointer ${
            activeReportTab === 'analytics'
              ? 'bg-emerald-600 text-white shadow-xs'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <BarChart3 className="w-4 h-4" />
          <span>ក្រាហ្វ និងនិន្នាការ (Graphic &amp; Trend)</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveReportTab('heatmap')}
          className={`min-h-[40px] px-4 py-2 rounded-xl text-sm font-bold flex items-center gap-2 transition-all cursor-pointer ${
            activeReportTab === 'heatmap'
              ? 'bg-rose-600 text-white shadow-xs'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <Flame className="w-4 h-4" />
          <span>ផែនទីកម្តៅ GPS Hotspots (Geographical Heatmap)</span>
        </button>
      </div>

      {/* TAB 1: Attendance Logs Table */}
      {activeReportTab === 'table' && (
        <div className="space-y-6">
          {/* Metric Highlights */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 no-print">
            <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex items-center justify-between">
              <div>
                <span className="text-[13px] text-slate-600 font-bold">កំណត់ត្រាសរុប</span>
                <div className="text-2xl font-bold font-mono text-slate-900 mt-0.5">
                  {filtered.length}
                </div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <Clock className="w-5 h-5" />
              </div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex items-center justify-between">
              <div>
                <span className="text-[13px] text-slate-600 font-bold">ចូលទាន់ពេល</span>
                <div className="text-2xl font-bold font-mono text-emerald-700 mt-0.5">
                  {presentCount}
                </div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                <CheckCircle2 className="w-5 h-5" />
              </div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex items-center justify-between">
              <div>
                <span className="text-[13px] text-slate-600 font-bold">អត្រាទៀងទាត់</span>
                <div className="text-2xl font-bold font-mono text-indigo-700 mt-0.5">
                  {onTimeRate}%
                </div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <Filter className="w-5 h-5" />
              </div>
            </div>
          </div>

          {/* Filter Toolbar */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs space-y-3 no-print">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="relative">
                <label className="block text-[13px] font-bold text-slate-700 mb-1.5">ស្វែងរក</label>
                <div className="relative">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                  <input
                    type="text"
                    placeholder="ឈ្មោះ, ID ឬ Log..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="w-full min-h-[40px] pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-indigo-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[13px] font-bold text-slate-700 mb-1.5">ចាប់ពីថ្ងៃ</label>
                <div className="relative">
                  <Calendar className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                  <input
                    type="date"
                    value={fromDate}
                    onChange={(e) => setFromDate(e.target.value)}
                    className="w-full min-h-[40px] pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-sm font-mono text-slate-900 focus:outline-indigo-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[13px] font-bold text-slate-700 mb-1.5">ដល់ថ្ងៃ</label>
                <div className="relative">
                  <Calendar className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                  <input
                    type="date"
                    value={toDate}
                    onChange={(e) => setToDate(e.target.value)}
                    className="w-full min-h-[40px] pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-sm font-mono text-slate-900 focus:outline-indigo-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[13px] font-bold text-slate-700 mb-1.5">ស្ថានភាព</label>
                <select
                  value={filterStatus}
                  onChange={(e) => setFilterStatus(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 text-sm font-medium text-slate-800 bg-white focus:outline-indigo-600"
                >
                  <option value="all">ទាំងអស់ (All Scans)</option>
                  <option value="present">ទាន់ពេល (Present)</option>
                  <option value="late">យឺត (Late)</option>
                  <option value="dayoff">ថ្ងៃឈប់ Day Off (Scheduled)</option>
                </select>
              </div>
            </div>

            {fromDate && toDate && fromDate > toDate && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-[13px] font-semibold">
                កាលបរិច្ឆេទ "ចាប់ពីថ្ងៃ" មិនអាចធំជាង "ដល់ថ្ងៃ" បានទេ។ សូមជ្រើសរើសចន្លោះថ្ងៃឱ្យបានត្រឹមត្រូវ។
              </div>
            )}
          </div>

          {/* Print Header (Only visible when printing) */}
          <div className="hidden print-only mb-4 text-center">
            <h1 className="text-xl font-bold">របាយការណ៍វត្តមានបុគ្គលិក (Attendance Report)</h1>
            <p className="text-xs text-slate-600">
              ចន្លោះកាលបរិច្ឆេទ: {fromDate} ដល់ {toDate} · បោះពុម្ពនៅ: {formatDateTime12h(new Date())}
            </p>
          </div>

          {/* Attendance Logs Table */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[15px] border-collapse">
                <thead>
                  <tr className="bg-slate-50 text-slate-700 text-[14.5px] font-bold border-b border-slate-200 whitespace-nowrap">
                    <th className="py-4 px-4">កូដ Log</th>
                    <th className="py-4 px-4">បុគ្គលិក</th>
                    <th className="py-4 px-4">កាលបរិច្ឆេទ</th>
                    <th className="py-4 px-4">ម៉ោងចូល</th>
                    <th className="py-4 px-4">ម៉ោងចេញ</th>
                    <th className="py-4 px-4">ម៉ោងសរុប</th>
                    <th className="py-4 px-4">ទីតាំង GPS</th>
                    <th className="py-4 px-4">ការផ្ទៀងផ្ទាត់ &amp; ឧបករណ៍</th>
                    <th className="py-4 px-4">ស្ថានភាពចូល</th>
                    <th className="py-4 px-4">ស្ថានភាពចេញ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.length > 0 ? (
                    filtered.map((r) => {
                      const timing = evaluateRecordInOutStatuses({
                        record: r,
                        employee: empMap.get(r.emp_id),
                        shiftConfig,
                        weeklySchedulesMap,
                        dayOffConfig,
                      });

                      const renderCheckInBadge = (st: AttendanceTimingStatus) => {
                        if (st.kind === 'late') {
                          return (
                            <span className="inline-flex items-center gap-1.5 text-[13px] font-bold text-amber-700 whitespace-nowrap">
                              <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                              <span>{st.label}</span>
                            </span>
                          );
                        }
                        if (st.kind === 'early' || st.kind === 'on_time') {
                          return (
                            <span className="inline-flex items-center gap-1.5 text-[13px] font-bold text-emerald-700 whitespace-nowrap">
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                              <span>{st.label}</span>
                            </span>
                          );
                        }
                        return (
                          <span className="text-[13px] font-bold text-sky-700 whitespace-nowrap">
                            {st.label}
                          </span>
                        );
                      };

                      const renderCheckOutBadge = (st: AttendanceTimingStatus) => {
                        if (st.kind === 'early') {
                          return (
                            <span className="inline-flex items-center gap-1.5 text-[13px] font-bold text-amber-700 whitespace-nowrap">
                              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                              <span>{st.label}</span>
                            </span>
                          );
                        }
                        if (st.kind === 'on_time') {
                          return (
                            <span className="inline-flex items-center gap-1.5 text-[13px] font-bold text-emerald-700 whitespace-nowrap">
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                              <span>{st.label}</span>
                            </span>
                          );
                        }
                        if (st.kind === 'overtime') {
                          return (
                            <span className="inline-flex items-center gap-1.5 text-[13px] font-bold text-indigo-700 whitespace-nowrap">
                              <Clock className="w-4 h-4 text-indigo-600 shrink-0" />
                              <span>{st.label}</span>
                            </span>
                          );
                        }
                        return (
                          <span className="text-[13px] font-medium text-slate-500 whitespace-nowrap">
                            {st.label}
                          </span>
                        );
                      };

                      return (
                        <tr key={r.id} className="hover:bg-slate-50/60 transition-colors">
                          <td className="py-3.5 px-4 font-mono font-bold text-indigo-700 text-[13px]">
                            {r.log_id}
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="font-bold text-slate-900">{r.emp_name || r.emp_id}</div>
                            <div className="text-[12.5px] text-slate-600 font-mono">{r.emp_id}</div>
                          </td>
                          <td className="py-3.5 px-4 font-mono tabular-nums text-slate-700">
                            <div>{r.date}</div>
                            {r.shift_label && (
                              <div className="text-[12.5px] font-sans text-slate-600 mt-0.5 whitespace-nowrap">
                                {r.shift_label}
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-4 font-mono tabular-nums font-medium text-slate-800 whitespace-nowrap">
                            <div>{formatClockString12h(r.check_in)}</div>
                            {(r.scheduled_start || timing.scheduledStart) && (
                              <div className="text-[12px] text-slate-500 mt-0.5">
                                កំណត់{' '}
                                {formatTimeHHMM12h(
                                  (r.scheduled_start || timing.scheduledStart) as string
                                )}
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-4 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                            <div>{formatClockString12h(r.check_out)}</div>
                            {(r.scheduled_end || timing.scheduledEnd) && (
                              <div className="text-[12px] text-slate-500 mt-0.5">
                                កំណត់{' '}
                                {formatTimeHHMM12h(
                                  (r.scheduled_end || timing.scheduledEnd) as string
                                )}
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-4 font-mono tabular-nums font-bold text-slate-800 whitespace-nowrap">
                            {r.work_hours ? `${r.work_hours} ម៉ោង` : '—'}
                          </td>
                          <td className="py-3.5 px-4 text-[13px] font-mono tabular-nums text-slate-600 whitespace-nowrap">
                            {r.distance_meters != null ? `${r.distance_meters} m` : 'Verified'}
                          </td>
                          <td className="py-3.5 px-4 text-[13px]">
                            {r.check_in_photo || r.check_out_photo ? (
                              <button
                                type="button"
                                onClick={() => void handleOpenEvidence(r)}
                                className="min-h-[32px] px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-[13px] inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                <Camera className="w-3.5 h-3.5" />
                                <span>មើល Selfie</span>
                              </button>
                            ) : r.verification_method === 'QR_GPS' ? (
                              <button
                                type="button"
                                onClick={() => void handleOpenEvidence(r)}
                                className="text-slate-700 hover:text-indigo-700 inline-flex items-center gap-1.5 cursor-pointer text-left"
                                title="ចុចដើម្បីមើលព័ត៌មានផ្ទៀងផ្ទាត់"
                              >
                                <QrCode className="w-4 h-4 text-emerald-600 shrink-0" />
                                <span className="font-bold text-emerald-700">QR</span>
                                {r.device_label && (
                                  <>
                                    <span className="text-slate-400" aria-hidden="true">
                                      ·
                                    </span>
                                    <span className="text-slate-600 truncate max-w-28">
                                      {r.device_label}
                                    </span>
                                  </>
                                )}
                              </button>
                            ) : (
                              <span className="text-slate-600">
                                {r.device_label || '—'}
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4">
                            {r.log_id === 'DAY-OFF' ? (
                              <span className="text-[13px] font-bold text-sky-700 whitespace-nowrap">
                                Day Off (ស្វ័យប្រវត្តិ)
                              </span>
                            ) : (
                              <div>
                                {renderCheckInBadge(timing.checkInStatus)}
                                {timing.isScheduledDayOff && (
                                  <div className="text-[12px] font-semibold text-sky-700 mt-0.5 whitespace-nowrap">
                                    ធ្វើការថ្ងៃ Day Off
                                  </div>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-4">
                            {r.log_id === 'DAY-OFF' ? (
                              <span className="text-[13px] text-slate-400">—</span>
                            ) : (
                              renderCheckOutBadge(timing.checkOutStatus)
                            )}
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={10} className="py-12 text-center text-sm text-slate-600">
                        គ្មានទិន្នន័យវត្តមានត្រូវនឹងលក្ខខណ្ឌស្វែងរកទេ
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Team Graphic & Trend Analytics */}
      {activeReportTab === 'analytics' && (
        <AttendanceAnalyticsPanel
          mode="team"
          employees={employees}
          attendance={attendance}
          leaves={leaves}
          departments={departments}
          dayOffConfig={dayOffConfig}
          settings={settings}
          onSyncDateRange={onSyncDateRange}
        />
      )}

      {/* TAB 3: Geographical GPS Heatmap */}
      {activeReportTab === 'heatmap' && (
        <GpsHeatmapView attendance={attendance} settings={settings} />
      )}

      {/* Selfie & Device Evidence Inspection Modal */}
      {selectedEvidence && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 no-print"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedEvidence(null);
          }}
        >
          <div className="bg-white rounded-2xl max-w-xl w-full p-6 border border-slate-200 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-bold text-slate-900 text-lg flex items-center gap-2">
                  <Camera className="w-5 h-5 text-indigo-600 shrink-0" />
                  <span>រូបភាពផ្ទៀងផ្ទាត់វត្តមាន (Selfie Verification)</span>
                </h3>
                <div className="text-[13px] text-slate-600 mt-1 flex flex-wrap items-center gap-2">
                  <span className="font-bold text-slate-900">
                    {selectedEvidence.emp_name || selectedEvidence.emp_id}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{selectedEvidence.emp_id}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{selectedEvidence.date}</span>
                  {selectedEvidence.shift_label && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{selectedEvidence.shift_label}</span>
                    </>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEvidence(null)}
                aria-label="បិទផ្ទាំង"
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {selectedEvidence.device_label && (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-[13px] text-slate-800 flex flex-wrap items-center gap-2">
                <Smartphone className="w-4 h-4 text-indigo-600 shrink-0" />
                <span>ឧបករណ៍៖ {selectedEvidence.device_label}</span>
                {selectedEvidence.device_id && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-slate-600">{selectedEvidence.device_id}</span>
                  </>
                )}
                {selectedEvidence.distance_meters != null && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums text-emerald-700 font-bold">
                      GPS {selectedEvidence.distance_meters} m
                    </span>
                  </>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-3 rounded-xl border border-slate-200 space-y-2">
                <div className="flex items-center justify-between text-[13px]">
                  <span className="font-bold text-slate-900">Check-In Selfie</span>
                  <span className="font-mono tabular-nums text-emerald-700 font-bold">
                    {formatClockString12h(selectedEvidence.check_in)}
                  </span>
                </div>
                {selectedEvidence.check_in_photo ? (
                  <img
                    src={selectedEvidence.check_in_photo}
                    alt="Check-In Selfie"
                    className="w-full h-48 object-cover rounded-xl border border-slate-200"
                  />
                ) : (
                  <div className="w-full h-48 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-center text-[13px] text-slate-500">
                    {isLoadingPhotos ? 'កំពុងទាញរូបភាព...' : 'គ្មានរូបភាព Check-In'}
                  </div>
                )}
              </div>

              <div className="p-3 rounded-xl border border-slate-200 space-y-2">
                <div className="flex items-center justify-between text-[13px]">
                  <span className="font-bold text-slate-900">Check-Out Selfie</span>
                  <span className="font-mono tabular-nums text-indigo-700 font-bold">
                    {formatClockString12h(selectedEvidence.check_out)}
                  </span>
                </div>
                {selectedEvidence.check_out_photo ? (
                  <img
                    src={selectedEvidence.check_out_photo}
                    alt="Check-Out Selfie"
                    className="w-full h-48 object-cover rounded-xl border border-slate-200"
                  />
                ) : (
                  <div className="w-full h-48 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-center text-[13px] text-slate-500">
                    {isLoadingPhotos ? 'កំពុងទាញរូបភាព...' : 'មិនទាន់មានរូបភាព Check-Out'}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      <PdfOrientationDialog
        isOpen={isPdfDialogOpen}
        reportTitle="របាយការណ៍វត្តមានសម្រាប់គណនាប្រាក់ខែ"
        reportSubtitle={`${exportPeriodLabel} · ${filtered.length} កំណត់ត្រា`}
        defaultOrientation="landscape"
        isExporting={isExportingPdf}
        onConfirm={(orientation) => void handleExportPdf(orientation)}
        onClose={() => setIsPdfDialogOpen(false)}
      />
    </div>
  );
};
