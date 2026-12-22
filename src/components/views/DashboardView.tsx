import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  Download,
  ChevronDown,
  FileSpreadsheet,
  FileText,
} from 'lucide-react';
import {
  Employee,
  AttendanceRecord,
  Department,
  LeaveRequest,
  DayOffScheduleConfig,
  DayOffSwapRequest,
  DayOffPreferenceSubmission,
  CurrentUser,
  SystemSettings,
} from '../../types';
import { canUserDo, getTodayDateString } from '../../utils/helpers';
import {
  parseCompanyShiftConfig,
  parseEmployeeWeeklySchedulesMap,
} from '../../services/shifts';
import {
  buildAttendanceExportRows,
  exportAttendanceCsv,
  exportAttendancePdf,
} from '../../utils/attendanceExport';
import type { PdfOrientation } from '../../utils/pdfConfig';
import { PdfOrientationDialog } from '../ui/PdfOrientationDialog';
import { useFeedback } from '../ui/FeedbackSystem';
import {
  computeDashboardMetrics,
  computeTopAttendance,
  computeWeeklyTrendData,
  getOffsetDateString,
  TimeframeOption,
} from './dashboard/dashboard.logic';
import { DashboardKpiStrip } from './dashboard/DashboardKpiStrip';
import { DashboardChartsSection } from './dashboard/DashboardChartsSection';
import { DashboardActivitySection } from './dashboard/DashboardActivitySection';

interface DashboardViewProps {
  employees: Employee[];
  attendance: AttendanceRecord[];
  departments: Department[];
  leaves: LeaveRequest[];
  currentUser?: CurrentUser | null;
  dayOffConfig?: DayOffScheduleConfig;
  dayOffSwaps?: DayOffSwapRequest[];
  dayOffSubmissions?: DayOffPreferenceSubmission[];
  settings?: SystemSettings;
  storeName?: string;
  onNavigate: (view: string) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  employees,
  attendance,
  departments,
  leaves,
  currentUser,
  dayOffConfig,
  dayOffSwaps = [],
  dayOffSubmissions = [],
  settings,
  storeName = 'VK Store',
  onNavigate,
}) => {
  const canManageDayOff = currentUser
    ? canUserDo(currentUser.employee, 'dayoff_manage')
    : true;
  const myEmpId = currentUser?.employee?.emp_id || '';
  const empMap = useMemo(
    () => new Map(employees.map((e) => [e.emp_id, e])),
    [employees]
  );
  const shiftConfig = useMemo(() => parseCompanyShiftConfig(settings), [settings]);
  const weeklySchedulesMap = useMemo(
    () => parseEmployeeWeeklySchedulesMap(settings),
    [settings]
  );
  const { toast } = useFeedback();
  const [timeframe, setTimeframe] = useState<TimeframeOption>('month');
  const [exportMenuOpen, setExportMenuOpen] = useState<boolean>(false);
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);
  const [isPdfDialogOpen, setIsPdfDialogOpen] = useState<boolean>(false);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!exportMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExportMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [exportMenuOpen]);

  const todayStr = getTodayDateString();
  const metrics = computeDashboardMetrics({
    employees,
    attendance,
    leaves,
    dayOffConfig,
    dayOffSwaps,
    dayOffSubmissions,
    shiftConfig,
    weeklySchedulesMap,
    todayStr,
    myEmpId,
    myShiftAssignment: currentUser?.employee?.shift_assignment,
  });

  const {
    activeEmployees,
    totalHeadcount,
    todayScannedEmpIds,
    presentCount,
    activeLeaves,
    pendingLeavesCount,
    todayDayOffEmployees,
    dayOffNotScannedCount,
    workedOnDayOffTodayCount,
    pendingSwapRequestsCount,
    pendingEarlySubmissionsCount,
    myTodayDayOff,
    myMonthDayOffSummary,
    attendanceDayTrend,
    attendanceWeekTrend,
    leaveDayTrend,
    dayOffDayTrend,
    punctualityWeekTrend,
    notYetCheckedIn,
    attendanceRate,
    ringData,
  } = metrics;

  // Attendance records scoped to the active Dashboard timeframe
  const scopedAttendance = useMemo(() => {
    const monthPrefix = todayStr.slice(0, 7);
    const sevenDaysAgo = getOffsetDateString(-6);

    return attendance.filter((rec) => {
      if (!rec.date) return false;
      if (timeframe === 'month') return rec.date.startsWith(monthPrefix);
      if (timeframe === '7d') return rec.date >= sevenDaysAgo && rec.date <= todayStr;
      return true;
    });
  }, [attendance, timeframe, todayStr]);

  // Aggregate Top 5 Punctual Attendance Ranking
  const topAttendance = useMemo(
    () => computeTopAttendance(scopedAttendance, employees),
    [scopedAttendance, employees]
  );

  // Weekly 7-day trend: unique checked-in employees vs total active headcount
  const weeklyTrendData = useMemo(
    () =>
      computeWeeklyTrendData({
        attendance,
        activeEmployees,
        totalHeadcount,
        dayOffConfig,
        shiftConfig,
        weeklySchedulesMap,
      }),
    [attendance, activeEmployees, totalHeadcount, dayOffConfig, shiftConfig, weeklySchedulesMap]
  );

  const weeklyAvgCheckedInRate = useMemo(() => {
    if (weeklyTrendData.length === 0 || totalHeadcount === 0) return 0;
    const sumPct = weeklyTrendData.reduce((acc, d) => acc + d.ratePct, 0);
    return Math.round(sumPct / weeklyTrendData.length);
  }, [weeklyTrendData, totalHeadcount]);

  // Recent attendance feed for the current view (up to 10 latest)
  const recentAttendance = useMemo(() => scopedAttendance.slice(0, 10), [scopedAttendance]);

  const timeframeLabel =
    timeframe === 'month' ? 'ខែនេះ' : timeframe === '7d' ? '៧ ថ្ងៃចុងក្រោយ' : 'ទាំងអស់';

  const exportFilenameBase = `attendance_dashboard_${timeframe}_${todayStr}`;

  const handleExportCsv = () => {
    setExportMenuOpen(false);
    const rows = buildAttendanceExportRows(scopedAttendance, employees, {
      shiftConfig,
      weeklySchedulesMap,
      dayOffConfig,
    });
    exportAttendanceCsv(rows, exportFilenameBase);
  };

  const handleOpenPdfDialog = () => {
    setExportMenuOpen(false);
    setIsPdfDialogOpen(true);
  };

  const handleExportPdf = async (orientation: PdfOrientation) => {
    if (isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      const rows = buildAttendanceExportRows(scopedAttendance, employees, {
        shiftConfig,
        weeklySchedulesMap,
        dayOffConfig,
      });
      const res = await exportAttendancePdf({
        rows,
        filenameBase: exportFilenameBase,
        storeName,
        periodLabel: timeframeLabel,
        orientation,
        summary: {
          activeStaff: totalHeadcount,
          presentToday: presentCount,
          onLeaveToday: activeLeaves,
          attendanceRate,
        },
      });
      setIsPdfDialogOpen(false);
      if (res.cancelled) return;
      toast({
        type: 'success',
        title: 'បានទាញយក PDF រួចរាល់',
        message: `${res.filename} (${orientation === 'landscape' ? 'ផ្ដេក' : 'បញ្ឈរ'})`,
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

  return (
    <div className="space-y-6">
      {/* Top Executive Toolbar: View Context, Timeframe Filter & Export (CSV / PDF) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base sm:text-lg font-bold text-slate-900">ទិដ្ឋភាពទូទៅវត្តមាន</h2>
          <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
            <span className="font-sans">រយៈពេល៖ {timeframeLabel}</span>
            <span className="mx-1.5 text-slate-300" aria-hidden="true">
              ·
            </span>
            <span>{scopedAttendance.length} កំណត់ត្រា</span>
          </p>
        </div>

        <div className="w-full sm:w-auto flex items-center justify-between sm:justify-end gap-2.5 flex-wrap sm:flex-nowrap shrink-0">
          <div
            role="group"
            aria-label="ជ្រើសរើសរយៈពេលទិន្នន័យ"
            className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200/80"
          >
            <button
              type="button"
              onClick={() => setTimeframe('month')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer ${
                timeframe === 'month'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              ខែនេះ
            </button>
            <button
              type="button"
              onClick={() => setTimeframe('7d')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer ${
                timeframe === '7d'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              ៧ ថ្ងៃចុងក្រោយ
            </button>
            <button
              type="button"
              onClick={() => setTimeframe('all')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer ${
                timeframe === 'all'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              ទាំងអស់
            </button>
          </div>

          <div ref={exportMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setExportMenuOpen((prev) => !prev)}
              disabled={isExportingPdf}
              aria-haspopup="menu"
              aria-expanded={exportMenuOpen}
              className="min-h-[38px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150"
            >
              {isExportingPdf ? (
                <span className="animate-spin rounded-full h-4 w-4 border-2 border-white border-t-transparent shrink-0" />
              ) : (
                <Download className="w-4 h-4 shrink-0" />
              )}
              <span>{isExportingPdf ? 'កំពុងបង្កើត...' : 'Export'}</span>
              <ChevronDown className="w-3.5 h-3.5 opacity-80 shrink-0" />
            </button>

            {exportMenuOpen && (
              <div
                role="menu"
                aria-label="ជម្រើសទាញយករបាយការណ៍"
                className="absolute right-0 mt-2 w-52 bg-white rounded-xl border border-slate-200 shadow-lg py-1.5 z-30"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleExportCsv}
                  className="w-full px-3.5 py-2.5 text-left text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 flex items-center gap-2.5 whitespace-nowrap cursor-pointer transition-colors"
                >
                  <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>ទាញយក CSV (.csv)</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleOpenPdfDialog}
                  className="w-full px-3.5 py-2.5 text-left text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 flex items-center gap-2.5 whitespace-nowrap cursor-pointer transition-colors"
                >
                  <FileText className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>ទាញយក PDF (.pdf)</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <DashboardKpiStrip
        totalEmployeesCount={employees.length}
        totalHeadcount={totalHeadcount}
        attendanceWeekTrend={attendanceWeekTrend}
        presentCount={presentCount}
        attendanceDayTrend={attendanceDayTrend}
        attendanceRate={attendanceRate}
        activeLeaves={activeLeaves}
        leaveDayTrend={leaveDayTrend}
        pendingLeavesCount={pendingLeavesCount}
        departmentsCount={departments.length}
        punctualityWeekTrend={punctualityWeekTrend}
        canManageDayOff={canManageDayOff}
        todayDayOffCount={todayDayOffEmployees.length}
        dayOffDayTrend={dayOffDayTrend}
        pendingEarlySubmissionsCount={pendingEarlySubmissionsCount}
        pendingSwapRequestsCount={pendingSwapRequestsCount}
        workedOnDayOffTodayCount={workedOnDayOffTodayCount}
        myTodayDayOff={myTodayDayOff}
        myMonthDayOffCount={myMonthDayOffSummary?.count ?? 0}
        myMonthDayOffQuota={myMonthDayOffSummary?.quota ?? 4}
        onNavigate={onNavigate}
      />

      <DashboardChartsSection
        totalHeadcount={totalHeadcount}
        presentCount={presentCount}
        dayOffNotScannedCount={dayOffNotScannedCount}
        activeLeaves={activeLeaves}
        notYetCheckedIn={notYetCheckedIn}
        attendanceRate={attendanceRate}
        ringData={ringData}
        timeframeLabel={timeframeLabel}
        topAttendance={topAttendance}
        weeklyTrendData={weeklyTrendData}
        weeklyAvgCheckedInRate={weeklyAvgCheckedInRate}
      />

      <DashboardActivitySection
        canManageDayOff={canManageDayOff}
        todayStr={todayStr}
        todayDayOffEmployees={todayDayOffEmployees}
        todayScannedEmpIds={todayScannedEmpIds}
        pendingEarlySubmissionsCount={pendingEarlySubmissionsCount}
        pendingSwapRequestsCount={pendingSwapRequestsCount}
        myMonthDayOffDates={myMonthDayOffSummary?.dates ?? []}
        recentAttendance={recentAttendance}
        empMap={empMap}
        shiftConfig={shiftConfig}
        weeklySchedulesMap={weeklySchedulesMap}
        dayOffConfig={dayOffConfig}
        onNavigate={onNavigate}
      />

      <PdfOrientationDialog
        isOpen={isPdfDialogOpen}
        reportTitle="របាយការណ៍វត្តមានសង្ខេប"
        reportSubtitle={`${timeframeLabel} · ${scopedAttendance.length} កំណត់ត្រា`}
        defaultOrientation="landscape"
        isExporting={isExportingPdf}
        onConfirm={(orientation) => void handleExportPdf(orientation)}
        onClose={() => setIsPdfDialogOpen(false)}
      />
    </div>
  );
};
