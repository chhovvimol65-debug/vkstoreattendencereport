import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAttendanceAnalytics,
  computeRecordOtHours,
  resolveAnalyticsPeriod,
} from '../src/services/attendanceAnalytics';
import { DEFAULT_COMPANY_SHIFT_CONFIG } from '../src/services/shifts';
import type { AttendanceRecord, Employee, LeaveRequest, SystemSettings } from '../src/types';

function makeEmployee(overrides: Partial<Employee> & { emp_id: string; name: string }): Employee {
  return {
    id: overrides.emp_id,
    gender: 'Male',
    department: 'Sales',
    position: 'Staff',
    role: 'Staff',
    base_salary: 300,
    salary_type: 'USD',
    status: 'Active',
    phone: '+85512345678',
    username: overrides.emp_id.toLowerCase(),
    shift_assignment: 'shift1',
    ...overrides,
  };
}

function makeRecord(
  overrides: Partial<AttendanceRecord> & { emp_id: string; date: string }
): AttendanceRecord {
  return {
    id: `${overrides.emp_id}_${overrides.date}`,
    log_id: `LOG_${overrides.emp_id}_${overrides.date}`,
    emp_name: overrides.emp_name || overrides.emp_id,
    check_in: '08:00:00',
    check_out: '17:00:00',
    work_hours: 8,
    status: 'Present',
    shift_id: 'shift1',
    ...overrides,
  };
}

const baseSettings: Partial<SystemSettings> = {
  Shift_Schedule_Config_Json: JSON.stringify(DEFAULT_COMPANY_SHIFT_CONFIG),
};

test('resolveAnalyticsPeriod handles 7d, 30d, and month rollovers accurately', () => {
  const p7 = resolveAnalyticsPeriod('7d', '2026-12', '2026-12-20');
  assert.equal(p7.fromDate, '2026-12-14');
  assert.equal(p7.toDate, '2026-12-20');
  assert.equal(p7.prevFromDate, '2026-12-07');
  assert.equal(p7.prevToDate, '2026-12-13');

  const pJan = resolveAnalyticsPeriod('month', '2026-01', '2026-01-15');
  assert.equal(pJan.fromDate, '2026-01-01');
  assert.equal(pJan.toDate, '2026-01-31');
  assert.equal(pJan.evalToDate, '2026-01-15');
  assert.equal(pJan.prevFromDate, '2025-12-01');
  assert.equal(pJan.prevToDate, '2025-12-31');
});

test('computeRecordOtHours computes standard overtime and full Day Off overtime', () => {
  const emp = makeEmployee({ emp_id: 'E01', name: 'Sokha' });
  // Default shift1 duration in DEFAULT_COMPANY_SHIFT_CONFIG is 08:00 - 12:00 (4h)
  const recNormal = makeRecord({ emp_id: 'E01', date: '2026-12-18', work_hours: 4 });
  const normalOt = computeRecordOtHours({
    record: recNormal,
    employee: emp,
    shiftConfig: DEFAULT_COMPANY_SHIFT_CONFIG,
    weeklySchedulesMap: {},
  });
  assert.equal(normalOt, 0);

  const recOver = makeRecord({ emp_id: 'E01', date: '2026-12-18', work_hours: 6.5 });
  const overOt = computeRecordOtHours({
    record: recOver,
    employee: emp,
    shiftConfig: DEFAULT_COMPANY_SHIFT_CONFIG,
    weeklySchedulesMap: {},
  });
  assert.equal(overOt, 2.5);

  const recOnOff = makeRecord({ emp_id: 'E01', date: '2026-12-20', work_hours: 6.5 });
  const offOt = computeRecordOtHours({
    record: recOnOff,
    employee: emp,
    shiftConfig: DEFAULT_COMPANY_SHIFT_CONFIG,
    weeklySchedulesMap: {},
    dayOffConfig: {
      monthlyQuotaDays: 4,
      maxConcurrentOff: 2,
      selectionMode: 'auto',
      weeklyDefaults: { E01: 0 }, // Sunday off (2026-12-20 is Sunday)
      overrides: [],
    },
  });
  assert.equal(offOt, 6.5);
});

test('buildAttendanceAnalytics computes team department comparison, leave stats, and strict personal isolation', () => {
  const employees: Employee[] = [
    makeEmployee({ emp_id: 'E01', name: 'Dara', department: 'Sales' }),
    makeEmployee({ emp_id: 'E02', name: 'Nita', department: 'Warehouse' }),
  ];

  const attendance: AttendanceRecord[] = [
    // Current 7d: 2026-12-14..2026-12-20
    makeRecord({ emp_id: 'E01', date: '2026-12-18', status: 'Present', work_hours: 10 }),
    makeRecord({ emp_id: 'E01', date: '2026-12-19', status: 'Late', check_in: '08:30:00', work_hours: 8 }),
    makeRecord({ emp_id: 'E02', date: '2026-12-18', status: 'Present', work_hours: 9 }),
    // Previous 7d: 2026-12-07..2026-12-13
    makeRecord({ emp_id: 'E01', date: '2026-12-10', status: 'Late', check_in: '08:40:00', work_hours: 8 }),
  ];

  const leaves: LeaveRequest[] = [
    {
      id: 'L1',
      leave_id: 'LV-001',
      emp_id: 'E02',
      emp_name: 'Nita',
      leave_type: 'Sick',
      start_date: '2026-12-19',
      end_date: '2026-12-20',
      total_days: 2,
      reason: 'Fever',
      status: 'Approved',
      request_date: '2026-12-18',
    },
  ];

  const teamRes = buildAttendanceAnalytics({
    timeframe: '7d',
    selectedMonth: '2026-12',
    todayStr: '2026-12-20',
    employees,
    attendance,
    leaves,
    settings: baseSettings as SystemSettings,
  });

  assert.equal(teamRes.current.totalCheckIns, 3);
  assert.equal(teamRes.current.onTimeCount, 2);
  assert.equal(teamRes.current.lateCount, 1);
  assert.equal(teamRes.current.leaveDays, 2);
  assert.equal(teamRes.departmentRows.length, 2);
  assert.equal(teamRes.dailySeries.length, 7);
  // Previous window had 1 late (0% onTime) vs current 67% onTime -> +67 pp
  assert.equal(teamRes.deltas.onTimeRatePp, 67);

  // Personal mode for E01 must strictly exclude E02 records & leaves
  const personalE01 = buildAttendanceAnalytics({
    timeframe: '7d',
    selectedMonth: '2026-12',
    todayStr: '2026-12-20',
    employees,
    attendance,
    leaves,
    settings: baseSettings as SystemSettings,
    onlyEmpId: 'E01',
  });

  assert.equal(personalE01.current.totalCheckIns, 2);
  assert.equal(personalE01.current.leaveDays, 0);
  assert.equal(personalE01.current.totalWorkHours, 18);
});
