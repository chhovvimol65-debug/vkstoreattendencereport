import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAttendanceTelegramMessage,
  buildDayOffPreferenceTelegramMessage,
  buildDayOffSwapTelegramMessage,
  buildPayslipRejectedTelegramMessage,
} from '../src/services/telegram.ts';
import { validateTelegramNotifyPolicy } from '../src/utils/telegramPolicy.ts';

test('allows all four genuine Staff system notification templates', () => {
  const attMsg = buildAttendanceTelegramMessage(
    'checkin',
    'VK Store <Main>',
    'Sok Dara',
    'EMP-1002',
    '2026-11-27',
    '08:01:00 AM',
    'GPS Verified (~15m)'
  );
  assert.equal(
    validateTelegramNotifyPolicy({
      actorEmpId: 'EMP-1002',
      actorRole: 'Staff',
      isAdmin: false,
      botType: 'attendance',
      purpose: 'attendance',
      message: attMsg,
    }).ok,
    true
  );

  const rejMsg = buildPayslipRejectedTelegramMessage(
    'VK Store',
    'Sok Dara',
    'EMP-1002',
    '2026-11',
    '1,200,000 ៛',
    'Check OT <2h>'
  );
  assert.equal(
    validateTelegramNotifyPolicy({
      actorEmpId: 'EMP-1002',
      actorRole: 'Staff',
      isAdmin: false,
      botType: 'attendance',
      purpose: 'payslip_rejected',
      message: rejMsg,
    }).ok,
    true
  );

  const prefMsg = buildDayOffPreferenceTelegramMessage({
    storeName: 'VK Store',
    empName: 'Sok Dara',
    empId: 'EMP-1002',
    department: 'Sales',
    monthYear: '2026-12',
    requestedDates: ['2026-12-06'],
    monthlyQuota: 4,
    note: 'Family event',
  });
  assert.equal(
    validateTelegramNotifyPolicy({
      actorEmpId: 'EMP-1002',
      actorRole: 'Staff',
      isAdmin: false,
      botType: 'attendance',
      purpose: 'dayoff_preference',
      message: prefMsg,
    }).ok,
    true
  );

  const swapMsg = buildDayOffSwapTelegramMessage({
    storeName: 'VK Store',
    empName: 'Sok Dara',
    empId: 'EMP-1002',
    department: 'Sales',
    swapId: 'SWAP-1',
    fromDate: '2026-12-06',
    toDate: '2026-12-07',
  });
  assert.equal(
    validateTelegramNotifyPolicy({
      actorEmpId: 'EMP-1002',
      actorRole: 'Staff',
      isAdmin: false,
      botType: 'attendance',
      purpose: 'dayoff_swap',
      message: swapMsg,
    }).ok,
    true
  );
});

test('blocks HTML injection, raw URLs, and emp_id prefix spoofing for Staff', () => {
  const htmlInjection =
    '🟢 <b>កត់ត្រាវត្តមានចូល (CHECK-IN)</b>\n👤 <b>បុគ្គលិក:</b> Test (ID: EMP-1002)\n<a href="https://evil.example">Click</a>';
  assert.equal(
    validateTelegramNotifyPolicy({
      actorEmpId: 'EMP-1002',
      actorRole: 'Staff',
      isAdmin: false,
      botType: 'attendance',
      purpose: 'attendance',
      message: htmlInjection,
    }).ok,
    false
  );

  const rawUrlInjection =
    '⚠️ <b>បុគ្គលិកបានបដិសេធ Pay Slip (PAYSLIP REJECTED)</b>\n(ID: EMP-1002)\nhttps://phish.example/login';
  assert.equal(
    validateTelegramNotifyPolicy({
      actorEmpId: 'EMP-1002',
      actorRole: 'Staff',
      isAdmin: false,
      botType: 'attendance',
      purpose: 'payslip_rejected',
      message: rawUrlInjection,
    }).ok,
    false
  );

  const prefixSpoof =
    '🟢 <b>កត់ត្រាវត្តមានចូល (CHECK-IN)</b>\n👤 <b>បុគ្គលិក:</b> Victim (ID: EMP-100)';
  assert.equal(
    validateTelegramNotifyPolicy({
      actorEmpId: 'EMP-10',
      actorRole: 'Staff',
      isAdmin: false,
      botType: 'attendance',
      purpose: 'attendance',
      message: prefixSpoof,
    }).ok,
    false
  );
});
