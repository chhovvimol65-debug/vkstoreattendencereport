import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AttendanceRecord,
  CurrentUser,
  DayOffPreferenceSubmission,
  DayOffScheduleConfig,
  DayOffSelectionMode,
  DayOffSwapRequest,
  DayOffWeekday,
  Department,
  Employee,
  LeaveRequest,
} from '../../types';
import { canUserDo, exportToExcel, getTodayDateString } from '../../utils/helpers';
import {
  enumerateMonthDates,
  getEarlyMonthSubmissionWindowState,
  getEmployeeMonthDayOffSummary,
  getMonthDayOverlapSummary,
  resolveEmployeeDayOffStatus,
} from '../../services/dayOff';
import { focusFirstInvalidField, useFeedback } from '../ui/FeedbackSystem';
import {
  DayOffTab,
  SwapErrors,
  SwapSnapshot,
  buildForecastOverlapMap,
  buildOrderedSubmissionRoster,
  buildPersonalCalendarCells,
  buildRosterExportRows,
  formatDisplayDateDDMMYYYY,
} from './dayoff/dayoff.logic';
import { PersonalDayOffView } from './dayoff/PersonalDayOffView';
import { DayOffAdminToolbar } from './dayoff/DayOffAdminToolbar';
import { DayOffTeamCalendarTab } from './dayoff/DayOffTeamCalendarTab';
import { DayOffSubmissionsTab } from './dayoff/DayOffSubmissionsTab';
import { DayOffSwapsTab } from './dayoff/DayOffSwapsTab';
import { DirectSwapModal } from './dayoff/DirectSwapModal';
import { DayOffPrintSheet } from './dayoff/DayOffPrintSheet';

interface DayOffViewProps {
  employees: Employee[];
  departments: Department[];
  attendance: AttendanceRecord[];
  leaves: LeaveRequest[];
  currentUser: CurrentUser | null;
  storeName?: string;
  dayOffConfig: DayOffScheduleConfig;
  dayOffSwaps: DayOffSwapRequest[];
  dayOffSubmissions?: DayOffPreferenceSubmission[];
  onUpdatePolicy: (policy: {
    monthlyQuotaDays?: number;
    maxConcurrentOff?: number;
    selectionMode?: DayOffSelectionMode;
  }) => void;
  onSetWeeklyDayOff: (empId: string, weekday: DayOffWeekday | null) => void;
  onToggleDayOff: (empId: string, dateStr: string) => boolean;
  onClearMonthOverrides: (monthYear: string) => number;
  onDirectSwap: (params: {
    empAId: string;
    dateA: string;
    empBId?: string;
    dateB: string;
    note?: string;
  }) => { success: boolean; message: string };
  onSubmitSwapRequest: (params: {
    requesterEmpId: string;
    fromDate: string;
    toDate: string;
    targetEmpId?: string;
    reason: string;
  }) => DayOffSwapRequest;
  onReviewSwapRequest: (swapId: string, decision: 'Approved' | 'Rejected') => void;
  onSubmitDayOffPreferences?: (params: {
    empId: string;
    monthYear: string;
    dates: string[];
    note?: string;
  }) => { success: boolean; message: string; submission?: DayOffPreferenceSubmission };
  onUpdateSubmissionDates?: (submissionId: string, approvedDates: string[]) => void;
  onPublishSubmission?: (submissionId: string) => { success: boolean; message: string };
  onPublishAllSubmissions?: (monthYear: string) => { count: number };
}

export const DayOffView: React.FC<DayOffViewProps> = ({
  employees,
  departments,
  attendance,
  leaves,
  currentUser,
  storeName,
  dayOffConfig,
  dayOffSwaps,
  dayOffSubmissions = [],
  onUpdatePolicy,
  onSetWeeklyDayOff,
  onToggleDayOff,
  onClearMonthOverrides,
  onDirectSwap,
  onSubmitSwapRequest,
  onReviewSwapRequest,
  onSubmitDayOffPreferences,
  onUpdateSubmissionDates,
  onPublishSubmission,
  onPublishAllSubmissions,
}) => {
  const [todayStr, setTodayStr] = useState<string>(() => getTodayDateString());
  const actor = currentUser?.employee || 'Staff';
  const myEmpId = currentUser?.employee?.emp_id || '';
  const myEmpName = currentUser?.employee?.name || myEmpId;
  const canManage = canUserDo(actor, 'dayoff_manage');

  useEffect(() => {
    const syncToday = () => {
      const next = getTodayDateString();
      setTodayStr((prev) => (prev === next ? prev : next));
    };
    const intervalId = window.setInterval(syncToday, 60_000);
    window.addEventListener('focus', syncToday);
    document.addEventListener('visibilitychange', syncToday);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', syncToday);
      document.removeEventListener('visibilitychange', syncToday);
    };
  }, []);

  const [selectedMonth, setSelectedMonth] = useState<string>(() => getTodayDateString().slice(0, 7));
  const [selectedDept, setSelectedDept] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [onlyOverQuota, setOnlyOverQuota] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<DayOffTab>('calendar');
  const { confirm, toast } = useFeedback();
  const [focusedDate, setFocusedDate] = useState<string | null>(null);

  // Personal early-month selection draft state (for Staff / Finance users)
  const [personalDraftDates, setPersonalDraftDates] = useState<string[]>([]);
  const [personalNote, setPersonalNote] = useState<string>('');
  const [personalAddDateMap, setPersonalAddDateMap] = useState<Record<string, string>>({});

  // Swap Modal State (Direct Manager Swap OR Personal Swap Request)
  const [isSwapModalOpen, setIsSwapModalOpen] = useState<boolean>(false);
  const [swapMode, setSwapMode] = useState<'direct' | 'request'>(canManage ? 'direct' : 'request');
  const [swapEmpAId, setSwapEmpAId] = useState<string>(myEmpId);
  const [swapDateA, setSwapDateA] = useState<string>(todayStr);
  const [swapEmpBId, setSwapEmpBId] = useState<string>('');
  const [swapDateB, setSwapDateB] = useState<string>(todayStr);
  const [swapReason, setSwapReason] = useState<string>('');
  const [swapErrors, setSwapErrors] = useState<SwapErrors>({});
  const swapFormRef = useRef<HTMLFormElement | null>(null);
  const swapInitialSnapshotRef = useRef<SwapSnapshot>({
    empAId: myEmpId,
    dateA: todayStr,
    empBId: '',
    dateB: todayStr,
    reason: '',
  });

  const showNotice = (type: 'success' | 'error', text: string) => {
    toast({
      type,
      title: type === 'success' ? 'ជោគជ័យ' : 'មានបញ្ហា / ការព្រមាន',
      message: text,
    });
  };

  const activeEmployees = useMemo(() => {
    const active = employees.filter((e) => e.status === 'Active');
    return [...active].sort((a, b) => {
      if (a.emp_id === myEmpId) return -1;
      if (b.emp_id === myEmpId) return 1;
      return a.name.localeCompare(b.name);
    });
  }, [employees, myEmpId]);

  const departmentOptions = useMemo(() => {
    const set = new Set<string>();
    for (const d of departments) {
      if (d.dept_name) set.add(d.dept_name);
    }
    for (const e of activeEmployees) {
      if (e.department) set.add(e.department);
    }
    return Array.from(set);
  }, [departments, activeEmployees]);

  const monthDates = useMemo(() => enumerateMonthDates(selectedMonth), [selectedMonth]);
  const monthStartDisplay = formatDisplayDateDDMMYYYY(
    monthDates[0] || `${selectedMonth}-01`
  );
  const monthEndDisplay = formatDisplayDateDDMMYYYY(
    monthDates[monthDates.length - 1] || `${selectedMonth}-30`
  );
  const effectiveStoreName = (storeName || '').trim() || 'VK SMART ATTENDANCE';
  const windowState = useMemo(
    () => getEarlyMonthSubmissionWindowState(selectedMonth, todayStr, dayOffConfig.selectionMode),
    [selectedMonth, todayStr, dayOffConfig.selectionMode]
  );
  const currentMonthWindowState = useMemo(
    () =>
      getEarlyMonthSubmissionWindowState(
        todayStr.slice(0, 7),
        todayStr,
        dayOffConfig.selectionMode
      ),
    [todayStr, dayOffConfig.selectionMode]
  );

  const mySubmission = useMemo(
    () =>
      dayOffSubmissions.find(
        (s) => s.emp_id === myEmpId && s.month_year === selectedMonth
      ) || null,
    [dayOffSubmissions, myEmpId, selectedMonth]
  );

  // Sync personal draft selections whenever month or stored submission changes
  useEffect(() => {
    if (mySubmission) {
      setPersonalDraftDates(mySubmission.requested_dates);
      setPersonalNote(mySubmission.note || '');
    } else {
      setPersonalDraftDates([]);
      setPersonalNote('');
    }
  }, [mySubmission, selectedMonth]);

  const dayOverlapList = useMemo(
    () => getMonthDayOverlapSummary(activeEmployees, selectedMonth, dayOffConfig),
    [activeEmployees, selectedMonth, dayOffConfig]
  );

  const overlapByDateMap = useMemo(() => {
    const map = new Map<string, (typeof dayOverlapList)[number]>();
    for (const d of dayOverlapList) {
      map.set(d.dateStr, d);
    }
    return map;
  }, [dayOverlapList]);

  const overCapacityDays = useMemo(
    () => dayOverlapList.filter((d) => d.isOverCapacity),
    [dayOverlapList]
  );

  // Fast lookup for attendance & approved leaves in selected month
  const attendanceSet = useMemo(() => {
    const set = new Set<string>();
    for (const rec of attendance) {
      if (rec.date && rec.date.startsWith(selectedMonth)) {
        set.add(`${rec.emp_id}_${rec.date}`);
      }
    }
    return set;
  }, [attendance, selectedMonth]);

  const approvedLeaveSet = useMemo(() => {
    const set = new Set<string>();
    const monthStart = `${selectedMonth}-01`;
    const monthEnd = monthDates[monthDates.length - 1] || `${selectedMonth}-31`;
    for (const lv of leaves) {
      if (lv.status !== 'Approved') continue;
      if (lv.end_date < monthStart || lv.start_date > monthEnd) continue;
      for (const dateStr of monthDates) {
        if (lv.start_date <= dateStr && dateStr <= lv.end_date) {
          set.add(`${lv.emp_id}_${dateStr}`);
        }
      }
    }
    return set;
  }, [leaves, selectedMonth, monthDates]);

  const employeeSummaries = useMemo(() => {
    const map = new Map<string, ReturnType<typeof getEmployeeMonthDayOffSummary>>();
    for (const emp of activeEmployees) {
      map.set(
        emp.emp_id,
        getEmployeeMonthDayOffSummary(emp.emp_id, selectedMonth, dayOffConfig)
      );
    }
    return map;
  }, [activeEmployees, selectedMonth, dayOffConfig]);

  const mySummary = useMemo(
    () => getEmployeeMonthDayOffSummary(myEmpId, selectedMonth, dayOffConfig),
    [myEmpId, selectedMonth, dayOffConfig]
  );

  const filteredEmployees = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeEmployees.filter((emp) => {
      if (selectedDept !== 'all' && emp.department !== selectedDept) return false;
      if (
        q &&
        !emp.name.toLowerCase().includes(q) &&
        !emp.emp_id.toLowerCase().includes(q) &&
        !(emp.department || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      if (onlyOverQuota) {
        const sum = employeeSummaries.get(emp.emp_id);
        if (!sum?.isOverQuota) return false;
      }
      return true;
    });
  }, [activeEmployees, selectedDept, searchQuery, onlyOverQuota, employeeSummaries]);

  const todayOffEmployees = useMemo(() => {
    return activeEmployees.filter(
      (emp) => resolveEmployeeDayOffStatus(emp.emp_id, todayStr, dayOffConfig).isDayOff
    );
  }, [activeEmployees, todayStr, dayOffConfig]);

  const overQuotaCount = useMemo(() => {
    let count = 0;
    for (const sum of employeeSummaries.values()) {
      if (sum.isOverQuota) count += 1;
    }
    return count;
  }, [employeeSummaries]);

  const visibleSwaps = useMemo(() => {
    if (canManage) return dayOffSwaps;
    return dayOffSwaps.filter(
      (s) => s.requester_emp_id === myEmpId || s.target_emp_id === myEmpId
    );
  }, [dayOffSwaps, canManage, myEmpId]);

  const pendingSwapsCount = useMemo(
    () => visibleSwaps.filter((s) => s.status === 'Pending').length,
    [visibleSwaps]
  );

  // Month submission review data (Admin)
  const monthSubmissions = useMemo(
    () => dayOffSubmissions.filter((s) => s.month_year === selectedMonth),
    [dayOffSubmissions, selectedMonth]
  );

  const submissionByEmpMap = useMemo(() => {
    const map = new Map<string, DayOffPreferenceSubmission>();
    for (const s of monthSubmissions) {
      map.set(s.emp_id, s);
    }
    return map;
  }, [monthSubmissions]);

  const pendingMonthSubmissionsCount = useMemo(
    () => monthSubmissions.filter((s) => s.status === 'Pending').length,
    [monthSubmissions]
  );

  const finalizedMonthSubmissionsCount = useMemo(
    () => monthSubmissions.filter((s) => s.status === 'Finalized').length,
    [monthSubmissions]
  );

  const forecastOverlapMap = useMemo(
    () =>
      buildForecastOverlapMap(
        monthDates,
        activeEmployees,
        submissionByEmpMap,
        dayOffConfig
      ),
    [monthDates, activeEmployees, submissionByEmpMap, dayOffConfig]
  );

  const forecastConflictDays = useMemo(
    () =>
      monthDates
        .map((dateStr) => ({
          dateStr,
          ...(forecastOverlapMap.get(dateStr) || { count: 0, isOverCapacity: false }),
        }))
        .filter((d) => d.isOverCapacity),
    [monthDates, forecastOverlapMap]
  );

  const orderedSubmissionRoster = useMemo(
    () => buildOrderedSubmissionRoster(filteredEmployees, submissionByEmpMap),
    [filteredEmployees, submissionByEmpMap]
  );

  const personalCalendarCells = useMemo(
    () => buildPersonalCalendarCells(monthDates),
    [monthDates]
  );

  const canEditPersonalPreferences =
    !canManage && windowState.isOpen && mySubmission?.status !== 'Finalized';

  const handleTogglePersonalDate = (dateStr: string) => {
    if (!canEditPersonalPreferences) return;
    setPersonalDraftDates((prev) => {
      if (prev.includes(dateStr)) {
        return prev.filter((d) => d !== dateStr);
      }
      if (prev.length >= dayOffConfig.monthlyQuotaDays) {
        showNotice(
          'error',
          `អ្នកអាចជ្រើសរើសថ្ងៃ Day Off បានត្រឹម ${dayOffConfig.monthlyQuotaDays} ថ្ងៃ/ខែ ប៉ុណ្ណោះ។`
        );
        return prev;
      }
      return [...prev, dateStr].sort();
    });
  };

  const handleSubmitPersonalPreferences = async () => {
    if (!onSubmitDayOffPreferences) return;
    if (personalDraftDates.length === 0) {
      toast({
        type: 'error',
        title: 'មិនទាន់មានថ្ងៃឈប់ដែលបានជ្រើស',
        message: 'សូមចុចជ្រើសរើសថ្ងៃ Day Off យ៉ាងតិច ១ ថ្ងៃនៅលើប្រតិទិន។',
      });
      return;
    }

    const answer = await confirm({
      title: mySubmission
        ? 'បញ្ជាក់ការធ្វើបច្ចុប្បន្នភាពសំណើ Day Off?'
        : 'បញ្ជាក់ការផ្ញើសំណើ Day Off ទៅ Admin?',
      message: 'សូមពិនិត្យថ្ងៃឈប់សម្រាកដែលអ្នកបានជ្រើសរើស មុនពេលបញ្ជូនទៅ Admin ពិនិត្យ។',
      details: [
        `ខែ៖ ${selectedMonth}`,
        `ចំនួនថ្ងៃដែលបានជ្រើស៖ ${personalDraftDates.length} / ${dayOffConfig.monthlyQuotaDays} ថ្ងៃ`,
        `កាលបរិច្ឆេទ៖ ${personalDraftDates.map((d) => d.slice(8)).join(', ')}`,
        ...(personalNote.trim() ? [`ចំណាំ៖ ${personalNote.trim()}`] : []),
      ],
      tone: 'primary',
      confirmText: mySubmission ? 'យល់ព្រមធ្វើបច្ចុប្បន្នភាព' : 'យល់ព្រមផ្ញើសំណើ',
      cancelText: 'បន្តកែប្រែ',
    });
    if (answer !== 'confirm') return;

    const res = onSubmitDayOffPreferences({
      empId: myEmpId,
      monthYear: selectedMonth,
      dates: personalDraftDates,
      note: personalNote,
    });
    showNotice(res.success ? 'success' : 'error', res.message);
  };

  const openSwapModal = (mode: 'direct' | 'request', presetEmpId?: string, presetDate?: string) => {
    const defaultEmpId = presetEmpId || myEmpId || activeEmployees[0]?.emp_id || '';
    const empSummary = getEmployeeMonthDayOffSummary(defaultEmpId, selectedMonth, dayOffConfig);
    const defaultFromDate = presetDate || empSummary.dates[0] || todayStr;
    setSwapMode(mode);
    setSwapEmpAId(defaultEmpId);
    setSwapDateA(defaultFromDate);
    setSwapEmpBId('');
    setSwapDateB(todayStr);
    setSwapReason('');
    setSwapErrors({});
    swapInitialSnapshotRef.current = {
      empAId: defaultEmpId,
      dateA: defaultFromDate,
      empBId: '',
      dateB: todayStr,
      reason: '',
    };
    setIsSwapModalOpen(true);
  };

  const isSwapDirty = useMemo(() => {
    if (!isSwapModalOpen) return false;
    const snap = swapInitialSnapshotRef.current;
    return (
      swapEmpAId !== snap.empAId ||
      swapDateA !== snap.dateA ||
      swapEmpBId !== snap.empBId ||
      swapDateB !== snap.dateB ||
      swapReason !== snap.reason
    );
  }, [isSwapModalOpen, swapEmpAId, swapDateA, swapEmpBId, swapDateB, swapReason]);

  const validateSwapForm = (): boolean => {
    const errors: SwapErrors = {};
    if (!swapEmpAId) {
      errors.empAId = 'សូមជ្រើសរើសបុគ្គលិក។';
    }
    if (!swapDateA) {
      errors.dateA = 'សូមជ្រើសរើសថ្ងៃឈប់ដើម។';
    }
    if (!swapDateB) {
      errors.dateB = 'សូមជ្រើសរើសថ្ងៃឈប់ថ្មី។';
    } else if (swapDateA && swapDateA === swapDateB && (!swapEmpBId || swapEmpBId === swapEmpAId)) {
      errors.dateB = 'ថ្ងៃឈប់ដើម និងថ្ងៃឈប់ថ្មីមិនអាចដូចគ្នាទេ។';
    }

    setSwapErrors(errors);
    const errList = Object.values(errors).filter(Boolean) as string[];
    if (errList.length > 0) {
      toast({
        type: 'error',
        title: `ទម្រង់មានកំហុស ${errList.length} ចំណុច`,
        message: errList[0],
      });
      focusFirstInvalidField(swapFormRef.current);
      return false;
    }
    return true;
  };

  const executeSwapSubmit = async () => {
    if (!validateSwapForm()) return;

    const empAName = activeEmployees.find((e) => e.emp_id === swapEmpAId)?.name || swapEmpAId;
    const empBName = swapEmpBId
      ? activeEmployees.find((e) => e.emp_id === swapEmpBId)?.name || swapEmpBId
      : 'ប្តូរថ្ងៃឈប់ផ្ទាល់ខ្លួន';

    const confirmed = await confirm({
      title:
        swapMode === 'direct' && canManage
          ? 'បញ្ជាក់ការប្តូរថ្ងៃឈប់បុគ្គលិក?'
          : 'បញ្ជាក់ការផ្ញើសំណើប្តូរថ្ងៃឈប់?',
      message:
        swapMode === 'direct' && canManage
          ? 'ប្រព័ន្ធនឹងធ្វើបច្ចុប្បន្នភាពប្រតិទិន Day Off ភ្លាមៗតាមព័ត៌មានខាងក្រោម៖'
          : 'សំណើប្តូរថ្ងៃឈប់របស់អ្នកនឹងត្រូវបញ្ជូនទៅ Admin ដើម្បីពិនិត្យ និងអនុម័ត៖',
      details: [
        `បុគ្គលិក៖ ${empAName} (${swapEmpAId})`,
        `ប្តូរពីថ្ងៃ៖ ${swapDateA} → ទៅថ្ងៃ៖ ${swapDateB}`,
        ...(swapMode === 'direct' && canManage ? [`ប្តូរជាមួយ៖ ${empBName}`] : []),
        ...(swapReason.trim() ? [`មូលហេតុ៖ ${swapReason.trim()}`] : []),
      ],
      tone: 'primary',
      confirmText:
        swapMode === 'direct' && canManage ? 'យល់ព្រមប្តូរថ្ងៃឈប់' : 'យល់ព្រមផ្ញើសំណើ',
      cancelText: 'បន្តកែប្រែ',
    });

    if (confirmed !== 'confirm') return;

    if (swapMode === 'direct' && canManage) {
      const res = onDirectSwap({
        empAId: swapEmpAId,
        dateA: swapDateA,
        empBId: swapEmpBId || undefined,
        dateB: swapDateB,
        note: swapReason.trim() || undefined,
      });
      if (res.success) {
        setIsSwapModalOpen(false);
        setSwapErrors({});
        showNotice('success', res.message);
      } else {
        showNotice('error', res.message);
      }
      return;
    }

    onSubmitSwapRequest({
      requesterEmpId: swapEmpAId,
      fromDate: swapDateA,
      toDate: swapDateB,
      targetEmpId: canManage ? swapEmpBId || undefined : undefined,
      reason: swapReason.trim() || 'ស្នើប្តូរថ្ងៃឈប់ប្រចាំសប្តាហ៍',
    });
    setIsSwapModalOpen(false);
    setSwapErrors({});
    setActiveTab('swaps');
    showNotice('success', 'បានផ្ញើសំណើប្តូរថ្ងៃឈប់ទៅ Admin ដោយជោគជ័យ!');
  };

  const handleConfirmSwap = (e: React.FormEvent) => {
    e.preventDefault();
    void executeSwapSubmit();
  };

  const handleAttemptCloseSwapModal = async () => {
    if (isSwapDirty) {
      const answer = await confirm({
        title: 'រក្សាទុក ឬបោះបង់ការប្តូរថ្ងៃឈប់?',
        message:
          'អ្នកបានកែប្រែទិន្នន័យនៅក្នុងទម្រង់ប្តូរថ្ងៃឈប់រួចហើយ។ តើអ្នកចង់រក្សាទុក មុនពេលបិទឬទេ?',
        tone: 'warning',
        confirmText: 'បោះបង់ និងបិទ',
        secondaryText: 'រក្សាទុកឥឡូវ',
        cancelText: 'បន្តកែប្រែ',
      });
      if (answer === 'confirm') {
        setIsSwapModalOpen(false);
        setSwapErrors({});
        toast({
          type: 'info',
          title: 'បានបោះបង់ការកែប្រែ',
          message: 'ទម្រង់ប្តូរថ្ងៃឈប់ត្រូវបានបិទដោយមិនរក្សាទុក។',
        });
      } else if (answer === 'secondary') {
        await executeSwapSubmit();
      }
      return;
    }

    const answer = await confirm({
      title: 'បញ្ជាក់ការបិទទម្រង់?',
      message: 'តើអ្នកពិតជាចង់បិទទម្រង់ប្តូរថ្ងៃឈប់នេះមែនទេ?',
      tone: 'primary',
      confirmText: 'បិទទម្រង់',
      cancelText: 'នៅបន្ត',
    });
    if (answer === 'confirm') {
      setIsSwapModalOpen(false);
      setSwapErrors({});
      toast({
        type: 'info',
        title: 'បានបិទទម្រង់',
        message: 'ទម្រង់ប្តូរថ្ងៃឈប់ត្រូវបានបិទ។',
      });
    }
  };

  const handleExportRoster = () => {
    const rows = buildRosterExportRows({
      filteredEmployees,
      employeeSummaries,
      dayOffConfig,
      monthDates,
    });
    exportToExcel(rows, `day_off_roster_${selectedMonth}`);
  };

  const targetDateOverlapPreview = useMemo(() => {
    if (!canManage || !swapDateB) return null;
    const offList = activeEmployees.filter(
      (emp) => resolveEmployeeDayOffStatus(emp.emp_id, swapDateB, dayOffConfig).isDayOff
    );
    return {
      count: offList.length,
      willExceed: offList.length + (swapEmpBId ? 0 : 1) >= dayOffConfig.maxConcurrentOff,
    };
  }, [canManage, swapDateB, swapEmpBId, activeEmployees, dayOffConfig]);

  const handleSelectSelectionMode = async (mode: DayOffSelectionMode) => {
    if (dayOffConfig.selectionMode === mode) return;
    if (mode === 'auto') {
      const ans = await confirm({
        title: 'ប្តូររបៀបជ្រើសថ្ងៃ Day Off ទៅស្វ័យប្រវត្តិ (1–5)?',
        message: 'បុគ្គលិកនឹងអាចជ្រើសរើសថ្ងៃ Day Off បានតែនៅថ្ងៃទី ០១ ដល់ ០៥ នៃខែប៉ុណ្ណោះ។',
        tone: 'primary',
        confirmText: 'យល់ព្រមប្តូរ',
        cancelText: 'បោះបង់',
      });
      if (ans !== 'confirm') return;
      onUpdatePolicy({ selectionMode: 'auto' });
      showNotice(
        'success',
        'បានប្តូរទៅរបៀបស្វ័យប្រវត្តិ៖ បើកឱ្យបុគ្គលិកជ្រើសរើសពីថ្ងៃទី ០១–០៥ នៃខែ'
      );
      return;
    }

    if (mode === 'open') {
      const ans = await confirm({
        title: 'បើកឱ្យបុគ្គលិកជ្រើសរើសថ្ងៃ Day Off?',
        message: 'បុគ្គលិកទាំងអស់នឹងអាចចូលជ្រើសរើសថ្ងៃឈប់បានដោយសេរីនៅពេលនេះ។',
        tone: 'success',
        confirmText: 'យល់ព្រមបើក',
        cancelText: 'បោះបង់',
      });
      if (ans !== 'confirm') return;
      onUpdatePolicy({ selectionMode: 'open' });
      showNotice(
        'success',
        'បានបើកឱ្យបុគ្គលិកជ្រើសរើសថ្ងៃ Day Off ដោយផ្ទាល់ (Open)'
      );
      return;
    }

    const ans = await confirm({
      title: 'បិទការជ្រើសរើសថ្ងៃ Day Off របស់បុគ្គលិក?',
      message: 'បុគ្គលិកនឹងមិនអាចជ្រើស ឬផ្ញើសំណើ Day Off ថ្មីបានទៀតទេ រហូតដល់អ្នកបើកឡើងវិញ។',
      tone: 'warning',
      confirmText: 'យល់ព្រមបិទ',
      cancelText: 'បោះបង់',
    });
    if (ans !== 'confirm') return;
    onUpdatePolicy({ selectionMode: 'closed' });
    showNotice(
      'success',
      'បានបិទការជ្រើសរើសថ្ងៃ Day Off របស់បុគ្គលិក (Closed)'
    );
  };

  const handleClearMonthOverridesAction = async () => {
    const ans = await confirm({
      title: `សម្អាតការកែប្រែ Day Off ខែ ${selectedMonth}?`,
      message:
        'ប្រព័ន្ធនឹងលុបការកែប្រែតាមថ្ងៃ (Overrides) ទាំងអស់ក្នុងខែនេះ ហើយត្រឡប់ទៅតាមថ្ងៃឈប់ថេរប្រចាំសប្តាហ៍លំនាំដើមវិញ។',
      tone: 'danger',
      confirmText: 'បាទ/ចាស សម្អាតខែនេះ',
      cancelText: 'បោះបង់',
    });
    if (ans !== 'confirm') return;
    const cleared = onClearMonthOverrides(selectedMonth);
    showNotice(
      'success',
      cleared > 0
        ? `បានសម្អាតការកែប្រែចំនួន ${cleared} កំណត់ត្រាក្នុងខែ ${selectedMonth}`
        : 'មិនមានការកែប្រែពិសេសសម្រាប់សម្អាតក្នុងខែនេះទេ'
    );
  };

  const handlePublishAllSubmissionsAction = async () => {
    if (!onPublishAllSubmissions) return;
    const ans = await confirm({
      title: `អនុម័ត និង Set ផ្លូវការទាំងអស់ (${pendingMonthSubmissionsCount} នាក់)?`,
      message: `សំណើ Day Off ដែលរង់ចាំទាំងអស់ក្នុងខែ ${selectedMonth} នឹងត្រូវអនុម័ត និងកំណត់ចូលប្រតិទិនផ្លូវការភ្លាមៗ។`,
      tone: 'success',
      confirmText: 'យល់ព្រម Set ទាំងអស់',
      cancelText: 'បោះបង់',
    });
    if (ans !== 'confirm') return;
    const res = onPublishAllSubmissions(selectedMonth);
    if (res.count > 0) {
      showNotice(
        'success',
        `បានអនុម័ត និង Set ថ្ងៃ Day Off ផ្លូវការសម្រាប់ ${res.count} នាក់ដោយជោគជ័យ!`
      );
    }
  };

  const handlePublishSubmissionAction = async (
    emp: Employee,
    sub: DayOffPreferenceSubmission
  ) => {
    if (!onPublishSubmission) return;
    const ans = await confirm({
      title: `អនុម័ត និង Set ថ្ងៃ Day Off ជូន ${emp.name}?`,
      message: `ប្រព័ន្ធនឹងកំណត់ថ្ងៃឈប់ផ្លូវការចំនួន ${sub.approved_dates.length} ថ្ងៃ សម្រាប់ខែ ${selectedMonth}។`,
      details: [
        `កាលបរិច្ឆេទ៖ ${sub.approved_dates.map((d) => d.slice(8)).join(', ')}`,
      ],
      tone: 'success',
      confirmText: 'យល់ព្រម និង Set',
      cancelText: 'បោះបង់',
    });
    if (ans !== 'confirm') return;
    const res = onPublishSubmission(sub.id);
    showNotice(res.success ? 'success' : 'error', res.message);
  };

  const handleReviewSwapAction = async (
    swp: DayOffSwapRequest,
    decision: 'Approved' | 'Rejected'
  ) => {
    if (decision === 'Approved') {
      const ans = await confirm({
        title: `អនុម័តសំណើប្តូរថ្ងៃឈប់ ${swp.swap_id}?`,
        message: `សំណើប្តូរថ្ងៃឈប់របស់ ${swp.requester_name} ពីថ្ងៃ ${swp.from_date} → ${swp.to_date} នឹងត្រូវអនុម័ត និងប្តូរក្នុងប្រតិទិនដោយស្វ័យប្រវត្តិ។`,
        tone: 'success',
        confirmText: 'យល់ព្រមអនុម័ត',
        cancelText: 'បោះបង់',
      });
      if (ans !== 'confirm') return;
      onReviewSwapRequest(swp.id, 'Approved');
      showNotice('success', `បានអនុម័តសំណើ ${swp.swap_id}`);
      return;
    }

    const ans = await confirm({
      title: `បដិសេធសំណើប្តូរថ្ងៃឈប់ ${swp.swap_id}?`,
      message: `តើអ្នកពិតជាចង់បដិសេធសំណើប្តូរថ្ងៃឈប់របស់ ${swp.requester_name} (${swp.from_date} → ${swp.to_date}) មែនទេ?`,
      tone: 'danger',
      confirmText: 'យល់ព្រមបដិសេធ',
      cancelText: 'បោះបង់',
    });
    if (ans !== 'confirm') return;
    onReviewSwapRequest(swp.id, 'Rejected');
    showNotice('error', `បានបដិសេធសំណើ ${swp.swap_id}`);
  };

  // ============================================================================
  // PERSONAL STAFF VIEW (!canManage): Privacy-Strict Personal Schedule + Days 1-5 Picker
  // ============================================================================
  if (!canManage) {
    return (
      <PersonalDayOffView
        myEmpId={myEmpId}
        myEmpName={myEmpName}
        departmentLabel={currentUser?.employee?.department || '—'}
        todayStr={todayStr}
        selectedMonth={selectedMonth}
        effectiveStoreName={effectiveStoreName}
        monthStartDisplay={monthStartDisplay}
        monthEndDisplay={monthEndDisplay}
        dayOffConfig={dayOffConfig}
        windowState={windowState}
        mySubmission={mySubmission}
        mySummary={mySummary}
        activeTab={activeTab}
        pendingSwapsCount={pendingSwapsCount}
        visibleSwaps={visibleSwaps}
        personalCalendarCells={personalCalendarCells}
        canEditPersonalPreferences={canEditPersonalPreferences}
        personalDraftDates={personalDraftDates}
        personalNote={personalNote}
        attendanceSet={attendanceSet}
        approvedLeaveSet={approvedLeaveSet}
        isSwapModalOpen={isSwapModalOpen}
        swapDateA={swapDateA}
        swapDateB={swapDateB}
        swapReason={swapReason}
        swapErrors={swapErrors}
        swapFormRef={swapFormRef}
        onSetActiveTab={setActiveTab}
        onChangeMonth={setSelectedMonth}
        onSetSelectedMonth={setSelectedMonth}
        onTogglePersonalDate={handleTogglePersonalDate}
        onSetPersonalDraftDates={setPersonalDraftDates}
        onSetPersonalNote={setPersonalNote}
        onSubmitPersonalPreferences={() => void handleSubmitPersonalPreferences()}
        onOpenSwapModal={openSwapModal}
        onAttemptCloseSwapModal={() => void handleAttemptCloseSwapModal()}
        onConfirmSwap={handleConfirmSwap}
        onSetSwapDateA={setSwapDateA}
        onSetSwapDateB={setSwapDateB}
        onSetSwapReason={setSwapReason}
        onClearSwapErrors={(fields) =>
          setSwapErrors((prev) => {
            const next = { ...prev };
            fields.forEach((f) => {
              delete next[f];
            });
            return next;
          })
        }
      />
    );
  }

  // ============================================================================
  // ADMIN / MANAGER CONSOLE (canManage): Matrix + Early-Month Submissions + Swaps
  // ============================================================================
  return (
    <>
      <div className="space-y-5 no-print">
        <DayOffAdminToolbar
          todayOffCount={todayOffEmployees.length}
          dayOffConfig={dayOffConfig}
          activeTab={activeTab}
          pendingMonthSubmissionsCount={pendingMonthSubmissionsCount}
          pendingSwapsCount={pendingSwapsCount}
          selectedMonth={selectedMonth}
          selectedDept={selectedDept}
          activeEmployeesCount={activeEmployees.length}
          departmentOptions={departmentOptions}
          searchQuery={searchQuery}
          currentMonthWindowIsOpen={currentMonthWindowState.isOpen}
          overQuotaCount={overQuotaCount}
          onlyOverQuota={onlyOverQuota}
          onOpenDirectSwap={() => openSwapModal('direct')}
          onExportRoster={handleExportRoster}
          onSetActiveTab={setActiveTab}
          onChangeMonth={setSelectedMonth}
          onSetSelectedMonth={setSelectedMonth}
          onSetSelectedDept={setSelectedDept}
          onSetSearchQuery={setSearchQuery}
          onUpdatePolicy={onUpdatePolicy}
          onSelectSelectionMode={(mode) => void handleSelectSelectionMode(mode)}
          onToggleOnlyOverQuota={() => setOnlyOverQuota((prev) => !prev)}
          onClearMonthOverrides={() => void handleClearMonthOverridesAction()}
        />

        {activeTab === 'calendar' ? (
          <DayOffTeamCalendarTab
            todayStr={todayStr}
            myEmpId={myEmpId}
            monthDates={monthDates}
            dayOffConfig={dayOffConfig}
            overCapacityDays={overCapacityDays}
            overlapByDateMap={overlapByDateMap}
            filteredEmployees={filteredEmployees}
            employeeSummaries={employeeSummaries}
            attendanceSet={attendanceSet}
            approvedLeaveSet={approvedLeaveSet}
            focusedDate={focusedDate}
            onToggleFocusedDate={(dateStr) =>
              setFocusedDate((prev) => (prev === dateStr ? null : dateStr))
            }
            onSetWeeklyDayOff={onSetWeeklyDayOff}
            onToggleDayOff={onToggleDayOff}
            onResetFilters={() => {
              setSelectedDept('all');
              setSearchQuery('');
              setOnlyOverQuota(false);
            }}
          />
        ) : activeTab === 'submissions' ? (
          <DayOffSubmissionsTab
            selectedMonth={selectedMonth}
            monthDates={monthDates}
            activeEmployeesCount={activeEmployees.length}
            dayOffConfig={dayOffConfig}
            forecastConflictDays={forecastConflictDays}
            forecastOverlapMap={forecastOverlapMap}
            monthSubmissionsCount={monthSubmissions.length}
            pendingMonthSubmissionsCount={pendingMonthSubmissionsCount}
            finalizedMonthSubmissionsCount={finalizedMonthSubmissionsCount}
            orderedSubmissionRoster={orderedSubmissionRoster}
            submissionByEmpMap={submissionByEmpMap}
            employeeSummaries={employeeSummaries}
            personalAddDateMap={personalAddDateMap}
            hasPublishAllHandler={Boolean(onPublishAllSubmissions)}
            hasPublishHandler={Boolean(onPublishSubmission)}
            onPublishAllSubmissions={() => void handlePublishAllSubmissionsAction()}
            onUpdateSubmissionDates={onUpdateSubmissionDates}
            onPublishSubmission={(emp, sub) =>
              void handlePublishSubmissionAction(emp, sub)
            }
            onClearPersonalAddDate={(empId) =>
              setPersonalAddDateMap((prev) => ({ ...prev, [empId]: '' }))
            }
            onGoToCalendar={() => setActiveTab('calendar')}
          />
        ) : (
          <DayOffSwapsTab
            visibleSwaps={visibleSwaps}
            onOpenDirectSwap={() => openSwapModal('direct', myEmpId)}
            onApproveSwap={(swp) => void handleReviewSwapAction(swp, 'Approved')}
            onRejectSwap={(swp) => void handleReviewSwapAction(swp, 'Rejected')}
          />
        )}

        {isSwapModalOpen && (
          <DirectSwapModal
            activeEmployees={activeEmployees}
            maxConcurrentOff={dayOffConfig.maxConcurrentOff}
            swapEmpAId={swapEmpAId}
            swapDateA={swapDateA}
            swapEmpBId={swapEmpBId}
            swapDateB={swapDateB}
            swapReason={swapReason}
            swapErrors={swapErrors}
            swapFormRef={swapFormRef}
            targetDateOverlapPreview={targetDateOverlapPreview}
            onSetSwapEmpAId={setSwapEmpAId}
            onSetSwapDateA={setSwapDateA}
            onSetSwapEmpBId={setSwapEmpBId}
            onSetSwapDateB={setSwapDateB}
            onSetSwapReason={setSwapReason}
            onClearSwapErrors={(fields) =>
              setSwapErrors((prev) => {
                const next = { ...prev };
                fields.forEach((f) => {
                  delete next[f];
                });
                return next;
              })
            }
            onAttemptClose={() => void handleAttemptCloseSwapModal()}
            onSubmit={handleConfirmSwap}
          />
        )}
      </div>

      <DayOffPrintSheet
        effectiveStoreName={effectiveStoreName}
        monthStartDisplay={monthStartDisplay}
        monthEndDisplay={monthEndDisplay}
        selectedMonth={selectedMonth}
        selectedDept={selectedDept}
        filteredEmployees={filteredEmployees}
        monthDates={monthDates}
        dayOffConfig={dayOffConfig}
        attendanceSet={attendanceSet}
        approvedLeaveSet={approvedLeaveSet}
        employeeSummaries={employeeSummaries}
        preparedBy={currentUser?.employee?.name || currentUser?.employee?.emp_id || 'Admin'}
        preparedBySignature={currentUser?.employee?.name || '....................'}
      />
    </>
  );
};
