import { useState, useEffect, useCallback, useRef, lazy, Suspense } from 'react';
import { Loader2, AlertCircle, RefreshCw, ShieldAlert, LogOut } from 'lucide-react';
import { Sidebar } from './components/Sidebar';
import { TopHeader } from './components/TopHeader';
import { MobileAppHome } from './components/MobileAppHome';
import { MobileBottomTabBar } from './components/MobileBottomTabBar';
import { store } from './services/store';

const DashboardView = lazy(() =>
  import('./components/views/DashboardView').then((m) => ({ default: m.DashboardView }))
);
const ScannerView = lazy(() =>
  import('./components/views/ScannerView').then((m) => ({ default: m.ScannerView }))
);
const LeavesView = lazy(() =>
  import('./components/views/LeavesView').then((m) => ({ default: m.LeavesView }))
);
const DayOffView = lazy(() =>
  import('./components/views/DayOffView').then((m) => ({ default: m.DayOffView }))
);
const EmployeesView = lazy(() =>
  import('./components/views/EmployeesView').then((m) => ({ default: m.EmployeesView }))
);
const DepartmentsView = lazy(() =>
  import('./components/views/DepartmentsView').then((m) => ({ default: m.DepartmentsView }))
);
const ReportsView = lazy(() =>
  import('./components/views/ReportsView').then((m) => ({ default: m.ReportsView }))
);
const MyReportsView = lazy(() =>
  import('./components/views/MyReportsView').then((m) => ({ default: m.MyReportsView }))
);
const PayrollView = lazy(() =>
  import('./components/views/PayrollView').then((m) => ({ default: m.PayrollView }))
);
const PaySlipView = lazy(() =>
  import('./components/views/PaySlipView').then((m) => ({ default: m.PaySlipView }))
);
const AccountingView = lazy(() =>
  import('./components/views/AccountingView').then((m) => ({ default: m.AccountingView }))
);
const SettingsView = lazy(() =>
  import('./components/views/SettingsView').then((m) => ({ default: m.SettingsView }))
);
const PersonalSettingsView = lazy(() =>
  import('./components/views/PersonalSettingsView').then((m) => ({
    default: m.PersonalSettingsView,
  }))
);
const AuditLogView = lazy(() =>
  import('./components/views/AuditLogView').then((m) => ({ default: m.AuditLogView }))
);
import { LoginView } from './components/LoginView';
import { CurrentUser } from './types';
import { canUserDo, canUserView, getFirstAllowedView } from './utils/helpers';
import { releaseAllCameraStreams } from './utils/cameraSession';
import { applyTextScaleToDocument, getAppPreferences } from './services/preferences';

function resolveDefaultViewForUser(user: CurrentUser | null): string {
  if (!user?.employee) return 'dashboard';
  return canUserView(user.employee, 'dashboard')
    ? 'dashboard'
    : getFirstAllowedView(user.employee);
}

function resolveInitialViewForUser(user: CurrentUser | null): string {
  if (!user?.employee) return 'dashboard';
  try {
    const saved = localStorage.getItem('sa_current_view');
    if (saved && canUserView(user.employee, saved)) {
      return saved;
    }
  } catch {
    // Ignore storage access restrictions
  }
  return resolveDefaultViewForUser(user);
}

function resolveMobileInitialLanding(user: CurrentUser | null): {
  showHome: boolean;
  preferredView?: string;
} {
  const prefs = getAppPreferences();
  if (prefs.mobileLanding === 'scanner' && user?.employee && canUserView(user.employee, 'scanner')) {
    return { showHome: false, preferredView: 'scanner' };
  }
  return { showHome: true };
}

export default function App() {
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(() => store.getCurrentUser());
  const [currentView, setCurrentView] = useState<string>(() => {
    const initialUser = store.getCurrentUser();
    const landing = resolveMobileInitialLanding(initialUser);
    const isMobileNow =
      typeof window !== 'undefined' && !window.matchMedia('(min-width: 1024px)').matches;
    if (isMobileNow && landing.preferredView) {
      return landing.preferredView;
    }
    return resolveInitialViewForUser(initialUser);
  });
  const [mobileShowHome, setMobileShowHome] = useState<boolean>(
    () => resolveMobileInitialLanding(store.getCurrentUser()).showHome
  );
  const [isDesktopLg, setIsDesktopLg] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : true
  );
  const [, setTick] = useState(0);
  const lastLoggedEmpIdRef = useRef<string | null>(
    store.getCurrentUser()?.employee?.emp_id ?? null
  );

  useEffect(() => {
    applyTextScaleToDocument(getAppPreferences().textScale);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(min-width: 1024px)');
    const handleChange = () => setIsDesktopLg(mq.matches);
    handleChange();
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, []);

  // Subscribe to store updates
  useEffect(() => {
    const unsubscribe = store.subscribe(() => {
      setCurrentUser(store.getCurrentUser());
      setTick((t) => t + 1);
    });
    return unsubscribe;
  }, []);

  // Fallback daily Telegram scheduler ONLY when backend /api/health is unavailable (static-only hosting)
  useEffect(() => {
    let active = true;
    const runFallbackIfNoBackend = async () => {
      if (!active || (typeof document !== 'undefined' && document.hidden)) return;
      try {
        const res = await fetch('/api/health', { cache: 'no-store' });
        if (res.ok) return; // Backend server.ts scheduler handles delivery
      } catch {
        // No backend server reachable — run client-side catch-up safely
      }
      if (active) {
        void store.checkAndRunScheduledDailyReport();
        void store.checkAndRunScheduledAccountingReport();
      }
    };
    const initialTimer = setTimeout(() => {
      void runFallbackIfNoBackend();
    }, 8000);
    const interval = setInterval(() => {
      void runFallbackIfNoBackend();
    }, 5 * 60_000);
    return () => {
      active = false;
      clearTimeout(initialTimer);
      clearInterval(interval);
    };
  }, []);

  // Route immediately to Dashboard (if permitted) or first allowed view on fresh login / account switch
  useEffect(() => {
    const nextEmpId = currentUser?.employee?.emp_id ?? null;
    if (nextEmpId && nextEmpId !== lastLoggedEmpIdRef.current) {
      lastLoggedEmpIdRef.current = nextEmpId;
      const landing = resolveMobileInitialLanding(currentUser);
      setCurrentView(
        !isDesktopLg && landing.preferredView
          ? landing.preferredView
          : resolveDefaultViewForUser(currentUser)
      );
      setMobileShowHome(landing.showHome);
      return;
    }
    if (!nextEmpId) {
      lastLoggedEmpIdRef.current = null;
      return;
    }
    if (currentUser?.employee && !canUserView(currentUser.employee, currentView)) {
      if (currentView === 'payroll' && canUserView(currentUser.employee, 'payslip')) {
        setCurrentView('payslip');
      } else if (currentView === 'payslip' && canUserView(currentUser.employee, 'payroll')) {
        setCurrentView('payroll');
      } else {
        setCurrentView(getFirstAllowedView(currentUser.employee));
      }
      return;
    }
    try {
      if (currentUser?.employee && currentView) {
        localStorage.setItem('sa_current_view', currentView);
      }
    } catch {
      // Ignore storage access restrictions
    }
  }, [currentUser, currentView]);

  // Keep Day Off quota and schedules synced from Supabase when visiting dashboard/dayoff (respects 3-min cooldown)
  useEffect(() => {
    if (currentUser && (currentView === 'dayoff' || currentView === 'dashboard')) {
      void store.refreshSettingsFromSupabase(false);
    }
  }, [currentUser?.employee?.emp_id, currentView]);

  // Periodically sync pending Day Off swap & early-month submissions for Admin/Manager Sidebar alerts (3-min interval, visible tab only)
  const customPermissionsSignature = JSON.stringify(
    currentUser?.employee?.custom_permissions || null
  );
  useEffect(() => {
    if (!currentUser?.employee || !canUserDo(currentUser.employee, 'dayoff_manage')) return;
    void store.refreshSettingsFromSupabase(false);
    const refreshIfVisible = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void store.refreshSettingsFromSupabase(false);
    };
    const timer = setInterval(refreshIfVisible, 3 * 60_000);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', refreshIfVisible);
    }
    return () => {
      clearInterval(timer);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', refreshIfVisible);
      }
    };
  }, [currentUser?.employee?.emp_id, currentUser?.employee?.role, customPermissionsSignature]);

  // IMPORTANT: All React Hooks (useCallback, useEffect, useState) MUST stay above any conditional early return!
  const handleManualRefreshAll = useCallback(() => store.syncFromSupabase(), []);
  const handleSyncAttendanceRange = useCallback(
    (fromDate: string, toDate: string) => store.syncAttendanceForDateRange(fromDate, toDate),
    []
  );
  const handleFetchAttendancePhotos = useCallback(
    (logId: string) => store.fetchAttendancePhotos(logId),
    []
  );
  const handleSyncTodayAttendance = useCallback(
    (empId: string) => store.syncTodayAttendanceForEmployee(empId),
    []
  );

  if (!currentUser) {
    return (
      <LoginView
        onLoginSuccess={(u) => {
          lastLoggedEmpIdRef.current = u.employee.emp_id;
          const landing = resolveMobileInitialLanding(u);
          setCurrentUser(u);
          setCurrentView(
            !isDesktopLg && landing.preferredView
              ? landing.preferredView
              : resolveDefaultViewForUser(u)
          );
          setMobileShowHome(landing.showHome);
        }}
      />
    );
  }

  const actor = currentUser.employee;
  const { isSyncing, syncError } = store.getSyncStatus();
  const employees = store.getEmployees();
  const departments = store.getDepartments();
  const attendance = store.getAttendance();
  const leaves = store.getLeaves();
  const payroll = store.getPayroll();
  const payrollHistory = store.getPayrollHistory();
  const payrollModifications = store.getPayrollModifications();
  const employeeLoans = store.getEmployeeLoans();
  const loanRepayments = store.getLoanRepayments();
  const accounting = store.getAccounting();
  const settings = store.getSettings();
  const auditLogs = store.getAuditLog();
  const dayOffConfig = store.getDayOffConfig();
  const dayOffSwaps = store.getDayOffSwaps();
  const dayOffSubmissions = store.getDayOffSubmissions();
  const shiftConfig = store.getShiftConfig();
  const weeklySchedules = store.getEmployeeWeeklySchedules();
  const todayRecord = store.getTodayAttendanceFor(currentUser.employee.emp_id);
  const todayRecords = store.getTodayAttendanceRecordsFor(currentUser.employee.emp_id);
  const pendingPaySlipCount = canUserView(actor, 'payslip')
    ? payroll.filter(
        (p) =>
          p.emp_id === currentUser.employee.emp_id &&
          p.sent_to_employee &&
          p.status === 'Draft' &&
          p.review_status === 'Pending'
      ).length
    : 0;
  const pendingDayOffCount = canUserDo(actor, 'dayoff_manage')
    ? dayOffSwaps.filter((s) => s.status === 'Pending').length +
      dayOffSubmissions.filter((s) => s.status === 'Pending').length
    : 0;

  const handleSelectView = (nextView: string) => {
    if (currentView === 'scanner' && nextView !== 'scanner') {
      releaseAllCameraStreams();
    }
    setCurrentView(nextView);
    setMobileShowHome(false);
    if (typeof window !== 'undefined' && !isDesktopLg) {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  };

  const handleGoMobileHome = () => {
    if (currentView === 'scanner') {
      releaseAllCameraStreams();
    }
    setMobileShowHome(true);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  };

  const handleLogout = () => {
    releaseAllCameraStreams();
    lastLoggedEmpIdRef.current = null;
    setMobileShowHome(true);
    store.logout();
  };

  const showMobileHome = !isDesktopLg && mobileShowHome;
  const isFixedSettingsViewport = !showMobileHome && currentView === 'settings';

  return (
    <div
      className={`bg-slate-50 text-slate-800 flex overflow-x-clip ${
        isFixedSettingsViewport
          ? 'min-h-screen lg:h-dvh lg:overflow-hidden print:h-auto print:overflow-visible'
          : 'min-h-screen'
      }`}
    >
      {/* Desktop Sidebar Navigation (>= 1024px only) */}
      <Sidebar
        currentView={currentView}
        onSelectView={handleSelectView}
        currentUser={currentUser}
        onLogout={handleLogout}
        pendingPaySlipCount={pendingPaySlipCount}
        pendingDayOffCount={pendingDayOffCount}
      />

      {/* Main Content Area */}
      <div
        className={`flex-1 flex flex-col min-w-0 w-full lg:pl-[272px] print:pl-0 ${
          isFixedSettingsViewport ? 'lg:h-full lg:overflow-hidden print:h-auto print:overflow-visible' : ''
        }`}
      >
        {/* Top Header */}
        <TopHeader
          currentView={currentView}
          currentUser={currentUser}
          mobileShowHome={showMobileHome}
          onGoMobileHome={handleGoMobileHome}
          onLogout={handleLogout}
          onRefresh={handleManualRefreshAll}
        />

        {/* View Viewport */}
        <main
          className={`flex-1 min-w-0 w-full mx-auto print:p-0 print:max-w-none ${
            isFixedSettingsViewport
              ? 'p-4 sm:p-5 pb-24 lg:py-4 lg:px-6 max-w-6xl lg:min-h-0 lg:overflow-y-auto print:overflow-visible'
              : 'p-4 sm:p-6 pb-24 lg:p-8 max-w-7xl'
          }`}
        >
          {isSyncing && (
            <div className="no-print mb-4 px-4 py-3 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-900 text-sm font-semibold flex items-center gap-2.5">
              <Loader2 className="w-4 h-4 animate-spin text-indigo-600 shrink-0" />
              <span>កំពុងផ្ទុក និងធ្វើបច្ចុប្បន្នភាពទិន្នន័យពី Supabase Database...</span>
            </div>
          )}

          {!isSyncing && syncError && (() => {
            const isSessionError = /សម័យប្រើប្រាស់|Session Token|ឧបករណ៍មិនត្រូវគ្នា|unauthorized/i.test(
              syncError
            );
            return (
              <div
                className={`no-print mb-4 px-4 py-3 rounded-xl border text-sm font-medium flex flex-wrap items-center justify-between gap-2.5 ${
                  isSessionError
                    ? 'bg-amber-50 border-amber-300 text-amber-950'
                    : 'bg-rose-50 border-rose-300 text-rose-900'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <AlertCircle
                    className={`w-4 h-4 shrink-0 ${
                      isSessionError ? 'text-amber-700' : 'text-rose-700'
                    }`}
                  />
                  <span className="break-words">{syncError}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {isSessionError && (
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>ចូលប្រើឡើងវិញ</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleManualRefreshAll()}
                    className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-white text-sm font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer ${
                      isSessionError
                        ? 'bg-amber-700 hover:bg-amber-800'
                        : 'bg-rose-600 hover:bg-rose-700'
                    }`}
                  >
                    <RefreshCw className="w-4 h-4" />
                    <span>សាកល្បងម្តងទៀត</span>
                  </button>
                </div>
              </div>
            );
          })()}

          {showMobileHome ? (
            <MobileAppHome
              currentUser={currentUser}
              currentView={currentView}
              pendingPaySlipCount={pendingPaySlipCount}
              pendingDayOffCount={pendingDayOffCount}
              onSelectApp={handleSelectView}
            />
          ) : (
            <>
              {!canUserView(actor, currentView) && (
                <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-3 my-4">
                  <div className="w-12 h-12 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center mx-auto">
                    <ShieldAlert className="w-6 h-6" />
                  </div>
                  <h2 className="text-lg font-bold text-slate-900">
                    អ្នកមិនមានសិទ្ធិចូលប្រើទំព័រនេះទេ
                  </h2>
                  <p className="text-[15px] text-slate-700">
                    សូមជ្រើសរើសទំព័រដែលអនុញ្ញាតក្នុងម៉ឺនុយខាងឆ្វេង ឬទាក់ទង Admin។
                  </p>
                </div>
              )}

              <Suspense
                fallback={
                  <div className="bg-white rounded-2xl border border-slate-200 p-10 flex items-center justify-center gap-2.5 text-sm font-semibold text-slate-600 my-4">
                    <Loader2 className="w-5 h-5 animate-spin text-indigo-600 shrink-0" />
                    <span>កំពុងផ្ទុកទំព័រ...</span>
                  </div>
                }
              >
          {currentView === 'dashboard' && canUserView(actor, 'dashboard') && (
            <DashboardView
              employees={employees}
              attendance={attendance}
              departments={departments}
              leaves={leaves}
              currentUser={currentUser}
              dayOffConfig={dayOffConfig}
              dayOffSwaps={dayOffSwaps}
              dayOffSubmissions={dayOffSubmissions}
              settings={settings}
              storeName={settings.Store_Name}
              onNavigate={(v) => setCurrentView(v)}
            />
          )}

          {currentView === 'scanner' && canUserView(actor, 'scanner') && (
            <ScannerView
              currentUser={currentUser}
              settings={settings}
              todayRecord={todayRecord}
              todayRecords={todayRecords}
              shiftConfig={shiftConfig}
              onCheckIn={(params) => store.checkIn(params)}
              onCheckOut={(params) => store.checkOut(params)}
              onRefreshSettings={() => store.refreshSettingsFromSupabase()}
              onSyncTodayAttendance={handleSyncTodayAttendance}
              onVerifyOfficeQr={(rawData) => store.verifyOfficeQr(rawData)}
              onSendTelegramNotification={(message) =>
                store.dispatchTelegramViaServer({
                  botType: 'attendance',
                  purpose: 'attendance',
                  message,
                })
              }
            />
          )}

          {currentView === 'leaves' && canUserView(actor, 'leaves') && (
            <LeavesView
              leaves={leaves}
              currentUser={currentUser}
              onSubmitLeave={(l) => store.addLeaveRequest(l)}
              onUpdateStatus={(id, st) => store.updateLeaveStatus(id, st, currentUser.employee.emp_id)}
            />
          )}

          {currentView === 'dayoff' && canUserView(actor, 'dayoff') && (
            <DayOffView
              employees={employees}
              departments={departments}
              attendance={attendance}
              leaves={leaves}
              currentUser={currentUser}
              storeName={settings.Store_Name}
              dayOffConfig={dayOffConfig}
              dayOffSwaps={dayOffSwaps}
              dayOffSubmissions={dayOffSubmissions}
              onUpdatePolicy={(policy) => store.updateDayOffPolicy(policy)}
              onSetWeeklyDayOff={(empId, weekday) => store.setEmployeeWeeklyDayOff(empId, weekday)}
              onToggleDayOff={(empId, dateStr) => store.toggleEmployeeDayOffOverride(empId, dateStr)}
              onClearMonthOverrides={(monthYear) => store.clearMonthDayOffOverrides(monthYear)}
              onDirectSwap={(params) => store.directSwapEmployeeDayOff(params)}
              onSubmitSwapRequest={(params) => store.submitDayOffSwapRequest(params)}
              onReviewSwapRequest={(swapId, decision) =>
                store.reviewDayOffSwapRequest(swapId, decision, currentUser.employee.emp_id)
              }
              onSubmitDayOffPreferences={(params) => store.submitMonthlyDayOffPreferences(params)}
              onUpdateSubmissionDates={(submissionId, approvedDates) =>
                store.updateDayOffSubmissionDraftDates({ submissionId, approvedDates })
              }
              onPublishSubmission={(submissionId) =>
                store.publishDayOffSubmission(submissionId, currentUser.employee.emp_id)
              }
              onPublishAllSubmissions={(monthYear) =>
                store.publishAllMonthDayOffSubmissions(monthYear, currentUser.employee.emp_id)
              }
            />
          )}

          {currentView === 'employees' && canUserView(actor, 'employees') && (
            <EmployeesView
              employees={employees}
              departments={departments}
              currentUser={currentUser}
              storeName={settings.Store_Name}
              shiftConfig={shiftConfig}
              dayOffConfig={dayOffConfig}
              weeklySchedules={weeklySchedules}
              onUpdateShiftConfig={(cfg) => store.updateShiftConfig(cfg)}
              onSaveWeeklySchedule={(empId, sched) =>
                store.saveEmployeeWeeklySchedule(empId, sched)
              }
              onCopyWeeklySchedule={(sourceEmpId, targetEmpIds, sched) =>
                store.copyEmployeeWeeklySchedule(sourceEmpId, targetEmpIds, sched)
              }
              onAddEmployee={(emp) => store.addEmployee(emp)}
              onUpdateEmployee={(id, up) => store.updateEmployee(id, up)}
              onToggleStatus={(id) => store.toggleEmployeeStatus(id)}
              onResetDevice={(id) => store.resetEmployeeDevice(id)}
              onDeleteEmployee={(id) => store.deleteEmployee(id)}
            />
          )}

          {currentView === 'departments' && canUserView(actor, 'departments') && (
            <DepartmentsView
              departments={departments}
              employees={employees}
              currentUser={currentUser}
              onAddDepartment={(d) => store.addDepartment(d)}
              onDeleteDepartment={(id) => store.deleteDepartment(id)}
            />
          )}

          {currentView === 'reports' && canUserView(actor, 'reports') && (
            <ReportsView
              attendance={attendance}
              employees={employees}
              departments={departments}
              leaves={leaves}
              dayOffConfig={dayOffConfig}
              settings={settings}
              currentUser={currentUser}
              onSyncDateRange={handleSyncAttendanceRange}
              onFetchPhotos={handleFetchAttendancePhotos}
            />
          )}

          {currentView === 'my_reports' && canUserView(actor, 'my_reports') && (
            <MyReportsView
              currentUser={currentUser}
              attendance={attendance}
              leaves={leaves}
              dayOffConfig={dayOffConfig}
              settings={settings}
              onSyncDateRange={handleSyncAttendanceRange}
            />
          )}

          {currentView === 'payroll' && canUserView(actor, 'payroll') && (
            <PayrollView
              payroll={payroll}
              payrollHistory={payrollHistory}
              payrollModifications={payrollModifications}
              employees={employees}
              attendance={attendance}
              loans={employeeLoans}
              loanRepayments={loanRepayments}
              loansSchemaMissing={store.loansSchemaMissing}
              currentUser={currentUser}
              settings={settings}
              onGenerate={(m, f, t) => store.generatePayroll(m, f, t)}
              onPreviewGenerate={(m, f, t) => store.buildPayrollDraftsPreview(m, f, t)}
              onSaveGeneratedDrafts={(m, drafts) => store.saveGeneratedPayrollDrafts(m, drafts)}
              onSyncAttendanceRange={handleSyncAttendanceRange}
              onSendToEmployee={(id) =>
                store.sendPayrollToEmployee(id, currentUser.employee.emp_id)
              }
              onSendAllToEmployees={(m) =>
                store.sendAllPayrollToEmployees(m, currentUser.employee.emp_id)
              }
              onSendTelegramAlert={(message) =>
                store.dispatchTelegramViaServer({
                  botType: 'attendance',
                  purpose: 'payroll_alert',
                  message,
                })
              }
              onAdjustPayrollItem={(id, updates, resend, reason) =>
                store.adjustPayrollItem(id, updates, resend, reason)
              }
              onFinalize={(id) => store.finalizePayroll(id)}
              onFinalizeMonth={(monthYear, options) =>
                store.finalizeMonthPayroll(monthYear, options)
              }
              onCreateLoan={(input) => store.createEmployeeLoan(input)}
              onUpdateLoan={(loanId, updates) => store.updateEmployeeLoan(loanId, updates)}
              onSetLoanStatus={(loanId, nextStatus) =>
                store.setEmployeeLoanStatus(loanId, nextStatus)
              }
              onRecordManualRepayment={(input) => store.recordManualLoanRepayment(input)}
            />
          )}

          {currentView === 'payslip' && canUserView(actor, 'payslip') && (
            <PaySlipView
              payroll={payroll}
              payrollHistory={payrollHistory}
              attendance={attendance}
              leaves={leaves}
              dayOffConfig={dayOffConfig}
              loans={employeeLoans}
              loanRepayments={loanRepayments}
              currentUser={currentUser}
              settings={settings}
              onApprove={(id, comment) =>
                store.reviewPaySlip(id, 'Approved', currentUser.employee.emp_id, comment)
              }
              onReject={(id, comment) =>
                store.reviewPaySlip(id, 'Rejected', currentUser.employee.emp_id, comment)
              }
            />
          )}

          {currentView === 'accounting' && canUserView(actor, 'accounting') && (
            <AccountingView
              entries={accounting}
              currentUser={currentUser}
              settings={settings}
              onAddEntry={(entry) => store.addAccounting(entry)}
              onUpdateEntry={(id, updates) => store.updateAccounting(id, updates)}
              onVoidEntry={(id) => store.voidAccounting(id)}
              onUpdateEntryDivision={(id, division) =>
                store.updateAccountingDivision(id, division)
              }
              onSaveDivisionNames={(names) => store.updateSettings(names)}
              onSendAccountingTelegram={(opts) =>
                store.sendDailyAccountingReportNow({ ...opts, isManual: true })
              }
            />
          )}

          {currentView === 'settings' && canUserView(actor, 'settings') && (
            <SettingsView
              settings={settings}
              employees={employees}
              attendance={attendance}
              leaves={leaves}
              accounting={accounting}
              currentUser={currentUser}
              onSaveSettings={(up) => store.updateSettings(up)}
              onSendDailyReportNow={(overrides) => store.sendDailyAttendanceReportNow(overrides)}
              onSendAccountingReportNow={(overrides) =>
                store.sendDailyAccountingReportNow(overrides)
              }
              onSendTestTelegram={(params) => store.dispatchTelegramViaServer(params)}
            />
          )}

          {currentView === 'personal_settings' && canUserView(actor, 'personal_settings') && (
            <PersonalSettingsView
              currentUser={currentUser}
              currentDeviceInfo={store.getCurrentDeviceInfo()}
              onRefreshLocalCache={() => store.refreshLocalCacheSafely()}
              onListActiveSessions={() => store.listOwnActiveSessions()}
              onRevokeSessionById={(sessionId) => store.revokeOwnSessionById(sessionId)}
              onRevokeOtherSessions={() => store.revokeOtherOwnSessions()}
            />
          )}

          {currentView === 'auditlog' && canUserView(actor, 'auditlog') && (
            <AuditLogView logs={auditLogs} />
          )}
              </Suspense>
            </>
          )}
        </main>

        {/* Mobile Fixed Bottom Tab Bar (< 1024px only) */}
        <MobileBottomTabBar
          currentUser={currentUser}
          currentView={currentView}
          mobileShowHome={showMobileHome}
          pendingPaySlipCount={pendingPaySlipCount}
          pendingDayOffCount={pendingDayOffCount}
          onGoHome={handleGoMobileHome}
          onSelectView={handleSelectView}
        />
      </div>
    </div>
  );
}
