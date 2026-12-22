import type {
  AttendanceRecord,
  CompanyShiftConfig,
  DayOffScheduleConfig,
  Employee,
  EmployeeWeeklySchedule,
  LeaveRequest,
} from '../types/index.ts';
import {
  formatClockString12h,
  formatTimeHHMM12h,
  getShiftOrdinal,
  getShortShiftTag,
  resolveEmployeeScheduleForDate,
} from './shifts.ts';

export interface PhnomPenhClock {
  dateStr: string; // YYYY-MM-DD
  timeHHMM: string; // HH:MM (24h, for scheduler comparisons)
  displayTime: string; // hh:mm AM/PM
}

export function getPhnomPenhDateAndTime(now: Date = new Date()): PhnomPenhClock {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Phnom_Penh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const getPart = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((p) => p.type === type)?.value || '00';

  const year = getPart('year');
  const month = getPart('month');
  const day = getPart('day');
  const rawHour = getPart('hour');
  const hour = rawHour === '24' ? '00' : rawHour.padStart(2, '0');
  const minute = getPart('minute').padStart(2, '0');

  const timeHHMM = `${hour}:${minute}`;
  return {
    dateStr: `${year}-${month}-${day}`,
    timeHHMM,
    displayTime: formatTimeHHMM12h(timeHHMM),
  };
}

export function escapeTelegramHtml(input: string | null | undefined): string {
  return String(input ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function formatKhmerDateLabel(dateStr: string): string {
  try {
    const [y, m, d] = dateStr.split('-').map(Number);
    const utcDate = new Date(Date.UTC(y, (m || 1) - 1, d || 1, 5, 0, 0));
    return utcDate.toLocaleDateString('km-KH', {
      timeZone: 'Asia/Phnom_Penh',
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  } catch {
    return dateStr;
  }
}

export function translateLeaveTypeKh(type: string): string {
  switch (type) {
    case 'Annual':
      return 'ឈប់សម្រាកប្រចាំឆ្នាំ';
    case 'Sick':
      return 'ឈឺ / សុខភាព';
    case 'Maternity':
      return 'មាតុភាព';
    case 'Unpaid':
      return 'ឥតប្រាក់ឈ្នួល';
    default:
      return 'ផ្សេងៗ';
  }
}

export interface DailyReportPayloadInput {
  storeName: string;
  dateStr?: string;
  reportTimeStr?: string;
  employees: Employee[];
  attendance: AttendanceRecord[];
  leaves: LeaveRequest[];
  dayOffConfig?: DayOffScheduleConfig;
  shiftConfig?: CompanyShiftConfig;
  weeklySchedulesMap?: Record<string, EmployeeWeeklySchedule>;
  isManual?: boolean;
}

export type ExecutiveRowStatusKey = 'Present' | 'Late' | 'OnLeave' | 'DayOff' | 'Absent';

export interface ExecutiveAttendanceRow {
  empId: string;
  empName: string;
  department: string;
  position: string;
  checkIn: string;
  checkOut: string;
  workHours: string;
  distanceLabel: string;
  statusKey: ExecutiveRowStatusKey;
  statusLabel: string;
  leaveNote?: string;
  workedOnDayOff?: boolean;
}

export interface ExecutiveDailyReportData {
  storeName: string;
  dateStr: string;
  khmerDateLabel: string;
  reportTimeStr: string;
  isManual: boolean;
  summary: {
    activeStaff: number;
    checkedIn: number;
    onTime: number;
    late: number;
    checkedOut: number;
    onLeave: number;
    dayOff: number;
    absent: number;
    attendanceRate: number;
  };
  rows: ExecutiveAttendanceRow[];
  lateEmployees: ExecutiveAttendanceRow[];
  presentEmployees: ExecutiveAttendanceRow[];
  leaveEmployees: ExecutiveAttendanceRow[];
  dayOffEmployees: ExecutiveAttendanceRow[];
  absentEmployees: ExecutiveAttendanceRow[];
}

export function buildExecutiveDailyReportData(
  input: DailyReportPayloadInput
): ExecutiveDailyReportData {
  const clock = getPhnomPenhDateAndTime();
  const targetDate = input.dateStr || clock.dateStr;
  const reportTimeStr = input.reportTimeStr || clock.displayTime;
  const storeName = (input.storeName || 'VK Store').trim();
  const khmerDateLabel = formatKhmerDateLabel(targetDate);

  const activeEmployees = input.employees.filter((e) => e.status === 'Active');
  const activeEmpMap = new Map(activeEmployees.map((e) => [e.emp_id, e]));
  const allEmpMap = new Map(input.employees.map((e) => [e.emp_id, e]));

  // Group today's attendance records per emp_id (supports 1-shift and 2-shift employees)
  const todayMap = new Map<string, AttendanceRecord[]>();
  for (const rec of input.attendance) {
    if (rec.date !== targetDate) continue;
    const list = todayMap.get(rec.emp_id) || [];
    list.push(rec);
    todayMap.set(rec.emp_id, list);
  }

  const summarizeDayRecords = (recs: AttendanceRecord[]) => {
    const sorted = [...recs].sort((a, b) => {
      const ordDiff = getShiftOrdinal(a.shift_id) - getShiftOrdinal(b.shift_id);
      if (ordDiff !== 0) return ordDiff;
      return (a.check_in || '').localeCompare(b.check_in || '');
    });

    if (sorted.length === 1) {
      const rec = sorted[0];
      return {
        primaryRec: rec,
        checkIn: formatClockString12h(rec.check_in),
        checkOut: formatClockString12h(rec.check_out),
        workHours: rec.work_hours != null ? `${rec.work_hours} h` : '—',
        distanceLabel: rec.distance_meters != null ? `${rec.distance_meters} m` : '—',
        statusKey: (rec.status === 'Late' ? 'Late' : 'Present') as ExecutiveRowStatusKey,
      };
    }

    const totalHours = sorted.reduce((sum, r) => sum + (Number(r.work_hours) || 0), 0);
    const anyCheckOut = sorted.some((r) => Boolean(r.check_out));
    const firstDist = sorted.find((r) => r.distance_meters != null)?.distance_meters;
    const tag = (r: AttendanceRecord) => getShortShiftTag(r.shift_id);

    return {
      primaryRec: sorted[0],
      checkIn: sorted.map((r) => `${tag(r)} ${formatClockString12h(r.check_in)}`).join(' | '),
      checkOut: anyCheckOut
        ? sorted.map((r) => `${tag(r)} ${formatClockString12h(r.check_out)}`).join(' | ')
        : '—',
      workHours: totalHours > 0 ? `${Number(totalHours.toFixed(2))} h` : '—',
      distanceLabel: firstDist != null ? `${firstDist} m` : '—',
      statusKey: (sorted.some((r) => r.status === 'Late')
        ? 'Late'
        : 'Present') as ExecutiveRowStatusKey,
    };
  };

  // Approved leaves covering targetDate for active employees who did not check in
  const approvedLeaveTodayMap = new Map<string, LeaveRequest>();
  for (const lv of input.leaves) {
    if (lv.status !== 'Approved') continue;
    if (lv.start_date <= targetDate && targetDate <= lv.end_date) {
      if (!todayMap.has(lv.emp_id) && activeEmpMap.has(lv.emp_id)) {
        approvedLeaveTodayMap.set(lv.emp_id, lv);
      }
    }
  }

  const lateEmployees: ExecutiveAttendanceRow[] = [];
  const presentEmployees: ExecutiveAttendanceRow[] = [];
  const leaveEmployees: ExecutiveAttendanceRow[] = [];
  const dayOffEmployees: ExecutiveAttendanceRow[] = [];
  const absentEmployees: ExecutiveAttendanceRow[] = [];

  const seenEmpIds = new Set<string>();

  for (const emp of activeEmployees) {
    seenEmpIds.add(emp.emp_id);
    const recs = todayMap.get(emp.emp_id);
    const scheduleRes = resolveEmployeeScheduleForDate({
      empId: emp.emp_id,
      dateStr: targetDate,
      empMode: emp.shift_assignment || 'shift1',
      shiftConfig: input.shiftConfig,
      weeklySchedulesMap: input.weeklySchedulesMap,
      dayOffConfig: input.dayOffConfig,
    });
    const isScheduledOff = scheduleRes.isDayOff;

    if (recs && recs.length > 0) {
      const agg = summarizeDayRecords(recs);
      const baseLabel = agg.statusKey === 'Late' ? 'មកយឺត' : 'ទាន់ម៉ោង';
      const row: ExecutiveAttendanceRow = {
        empId: emp.emp_id,
        empName: agg.primaryRec.emp_name || emp.name || emp.emp_id,
        department: emp.department || 'ទូទៅ',
        position: emp.position || '',
        checkIn: agg.checkIn,
        checkOut: agg.checkOut,
        workHours: agg.workHours,
        distanceLabel: agg.distanceLabel,
        statusKey: agg.statusKey,
        statusLabel: isScheduledOff ? `${baseLabel} (ថ្ងៃឈប់)` : baseLabel,
        workedOnDayOff: isScheduledOff,
        leaveNote: isScheduledOff ? 'ធ្វើការថ្ងៃឈប់' : undefined,
      };
      if (agg.statusKey === 'Late') lateEmployees.push(row);
      else presentEmployees.push(row);
      continue;
    }

    const lv = approvedLeaveTodayMap.get(emp.emp_id);
    if (lv) {
      leaveEmployees.push({
        empId: emp.emp_id,
        empName: emp.name || lv.emp_name || emp.emp_id,
        department: emp.department || lv.department || 'ទូទៅ',
        position: emp.position || '',
        checkIn: '—',
        checkOut: '—',
        workHours: '—',
        distanceLabel: '—',
        statusKey: 'OnLeave',
        statusLabel: 'សុំច្បាប់',
        leaveNote: translateLeaveTypeKh(lv.leave_type),
      });
      continue;
    }

    if (isScheduledOff) {
      dayOffEmployees.push({
        empId: emp.emp_id,
        empName: emp.name || emp.emp_id,
        department: emp.department || 'ទូទៅ',
        position: emp.position || '',
        checkIn: '—',
        checkOut: '—',
        workHours: '—',
        distanceLabel: '—',
        statusKey: 'DayOff',
        statusLabel: 'Day Off',
        leaveNote:
          scheduleRes.dayOffSource === 'weekly_schedule'
            ? 'ឈប់តាមកាលវិភាគប្រចាំសប្តាហ៍'
            : 'ឈប់ប្រចាំសប្តាហ៍',
      });
      continue;
    }

    absentEmployees.push({
      empId: emp.emp_id,
      empName: emp.name || emp.emp_id,
      department: emp.department || 'ទូទៅ',
      position: emp.position || '',
      checkIn: '—',
      checkOut: '—',
      workHours: '—',
      distanceLabel: '—',
      statusKey: 'Absent',
      statusLabel: 'អវត្តមាន',
    });
  }

  // Include any today's attendance rows whose employee isn't in activeEmployees
  for (const [empId, recs] of todayMap.entries()) {
    if (seenEmpIds.has(empId) || recs.length === 0) continue;
    const agg = summarizeDayRecords(recs);
    const refEmp = allEmpMap.get(empId);
    const row: ExecutiveAttendanceRow = {
      empId,
      empName: agg.primaryRec.emp_name || refEmp?.name || empId,
      department: refEmp?.department || 'ទូទៅ',
      position: refEmp?.position || '',
      checkIn: agg.checkIn,
      checkOut: agg.checkOut,
      workHours: agg.workHours,
      distanceLabel: agg.distanceLabel,
      statusKey: agg.statusKey,
      statusLabel: agg.statusKey === 'Late' ? 'មកយឺត' : 'ទាន់ម៉ោង',
    };
    if (agg.statusKey === 'Late') lateEmployees.push(row);
    else presentEmployees.push(row);
  }

  const checkedOutCount = [...lateEmployees, ...presentEmployees].filter(
    (r) => r.checkOut !== '—'
  ).length;
  const activeStaff = activeEmployees.length;
  const checkedInActive = activeEmployees.filter((e) => todayMap.has(e.emp_id)).length;
  const checkedInDisplay =
    activeStaff > 0 ? checkedInActive : lateEmployees.length + presentEmployees.length;
  const expectedWorking = Math.max(0, activeStaff - dayOffEmployees.length);
  const denominator = expectedWorking > 0 ? expectedWorking : activeStaff;
  const attendanceRate =
    denominator > 0 ? Math.min(100, Math.round((checkedInActive / denominator) * 100)) : 0;

  // Executive sorting: Present On-Time -> Late -> On Leave -> Day Off -> Absent
  const rows: ExecutiveAttendanceRow[] = [
    ...presentEmployees,
    ...lateEmployees,
    ...leaveEmployees,
    ...dayOffEmployees,
    ...absentEmployees,
  ];

  return {
    storeName,
    dateStr: targetDate,
    khmerDateLabel,
    reportTimeStr,
    isManual: Boolean(input.isManual),
    summary: {
      activeStaff,
      checkedIn: checkedInDisplay,
      onTime: presentEmployees.length,
      late: lateEmployees.length,
      checkedOut: checkedOutCount,
      onLeave: leaveEmployees.length,
      dayOff: dayOffEmployees.length,
      absent: absentEmployees.length,
      attendanceRate,
    },
    rows,
    lateEmployees,
    presentEmployees,
    leaveEmployees,
    dayOffEmployees,
    absentEmployees,
  };
}

export function buildDailyAttendanceSummaryMessage(input: DailyReportPayloadInput): string {
  const data = buildExecutiveDailyReportData(input);
  const safeStore = escapeTelegramHtml(data.storeName);
  const khmerDate = escapeTelegramHtml(data.khmerDateLabel);
  const { summary } = data;

  const badgeTitle = data.isManual
    ? '📊 <b>របាយការណ៍វត្តមានប្រចាំថ្ងៃ (ផ្ញើដោយផ្ទាល់)</b>'
    : '📊 <b>របាយការណ៍វត្តមានប្រចាំថ្ងៃ (ស្វ័យប្រវត្តិ)</b>';

  const expectedStaff = Math.max(0, summary.activeStaff - summary.dayOff);
  const workingDenominator = expectedStaff > 0 ? expectedStaff : summary.activeStaff;

  const lines: string[] = [
    badgeTitle,
    `🏪 <b>ហាង/ស្ថាប័ន:</b> ${safeStore}`,
    `📅 <b>កាលបរិច្ឆេទ:</b> ${khmerDate} (${data.dateStr})`,
    `⏰ <b>ម៉ោងរបាយការណ៍:</b> ${escapeTelegramHtml(data.reportTimeStr)} (GMT+7)`,
    `━━━━━━━━━━━━━━━`,
    `👥 <b>បុគ្គលិកសកម្មសរុប:</b> ${summary.activeStaff} នាក់`,
    `✅ <b>មកធ្វើការសរុប:</b> ${summary.checkedIn}/${workingDenominator} នាក់ (${summary.attendanceRate}%)`,
    `   • ទាន់ម៉ោង: ${summary.onTime} នាក់ | យឺត: ${summary.late} នាក់`,
    `   • ចេញពីធ្វើការ (Check-Out): ${summary.checkedOut}/${data.presentEmployees.length + data.lateEmployees.length} នាក់`,
    `🗓 <b>ឈប់ប្រចាំសប្តាហ៍ (Day Off):</b> ${summary.dayOff} នាក់`,
    `🏖 <b>សុំច្បាប់អនុញ្ញាត:</b> ${summary.onLeave} នាក់`,
    `❌ <b>មិនទាន់ស្កេន / អវត្តមាន:</b> ${summary.absent} នាក់`,
  ];

  const appendSection = (header: string, items: string[], maxItems: number) => {
    if (items.length === 0) return;
    lines.push('');
    lines.push(header);
    const visible = items.slice(0, maxItems);
    lines.push(...visible);
    if (items.length > maxItems) {
      lines.push(`   <i>... និង ${items.length - maxItems} នាក់ទៀត</i>`);
    }
  };

  appendSection(
    `⏱ <b>បុគ្គលិកមកយឺត (${data.lateEmployees.length}):</b>`,
    data.lateEmployees.map((r) => {
      const outPart = r.checkOut !== '—' ? ` → ចេញ ${escapeTelegramHtml(r.checkOut)}` : '';
      return `• ${escapeTelegramHtml(r.empName)} — ចូល ${escapeTelegramHtml(r.checkIn)}${outPart}`;
    }),
    12
  );

  appendSection(
    `🗓 <b>បុគ្គលិកឈប់ប្រចាំសប្តាហ៍ Day Off (${data.dayOffEmployees.length}):</b>`,
    data.dayOffEmployees.map(
      (r) => `• ${escapeTelegramHtml(r.empName)} · ${escapeTelegramHtml(r.department)}`
    ),
    15
  );

  appendSection(
    `🏖 <b>បុគ្គលិកសុំច្បាប់ (${data.leaveEmployees.length}):</b>`,
    data.leaveEmployees.map(
      (r) => `• ${escapeTelegramHtml(r.empName)} (${escapeTelegramHtml(r.leaveNote || 'សុំច្បាប់')})`
    ),
    12
  );

  appendSection(
    `⚠️ <b>មិនទាន់ស្កេន / អវត្តមាន (${data.absentEmployees.length}):</b>`,
    data.absentEmployees.map(
      (r) => `• ${escapeTelegramHtml(r.empName)} · ${escapeTelegramHtml(r.department)}`
    ),
    15
  );

  lines.push('');
  lines.push(`📎 <i>សូមពិនិត្យ File PDF លម្អិតដែលភ្ជាប់មកជាមួយខាងក្រោម។</i>`);

  let fullText = lines.join('\n');
  if (fullText.length > 3950) {
    fullText = `${fullText.slice(0, 3900)}\n<i>... (សូមមើលបញ្ជីពេញលេញក្នុង File PDF ភ្ជាប់)</i>`;
  }
  return fullText;
}
