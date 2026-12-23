import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import { resolveFontCandidates } from '../src/server/backend.ts';
import {
  buildAccountingReportForMonth,
  buildHistoricalMonthBuckets,
  mapPayrollArchiveToReportRow,
  mapPayrollItemToReportRow,
  summarizeAccountingRows,
} from '../src/utils/payrollReportBuilder.ts';
import {
  buildAttendanceExportRows,
  exportAttendanceCsv,
} from '../src/utils/attendanceExport.ts';
import {
  buildDailyAttendanceSummaryMessage,
  buildExecutiveDailyReportData,
  escapeTelegramHtml,
  getPhnomPenhDateAndTime,
} from '../src/services/dailyReport.ts';
import {
  renderExecutiveDailyPdfPages,
  type CanvasSurfaceFactory,
} from '../src/services/dailyReportPdf.ts';
import type { AttendanceRecord, Employee, PayrollArchive, PayrollItem } from '../src/types/index.ts';

function makeEmployee(overrides: Partial<Employee> = {}): Employee {
  return {
    id: 'emp-1',
    emp_id: 'VK001',
    name: 'សុខា',
    gender: 'Male',
    department: 'លក់',
    position: 'បុគ្គលិកលក់',
    role: 'Staff',
    base_salary: 1_200_000,
    salary_type: 'KHR',
    status: 'Active',
    phone: '+85512345678',
    username: 'sokha',
    email: 'sokha@vk.local',
    ...overrides,
  };
}

test('payrollReportBuilder maps payroll items, legacy archives, and builds historical buckets', () => {
  const employees = [makeEmployee()];
  const posMap = new Map([['VK001', 'បុគ្គលិកលក់']]);

  const item: PayrollItem = {
    id: 'p1',
    payroll_id: 'PR-1',
    emp_id: 'VK001',
    emp_name: 'សុខា',
    department: 'លក់',
    month_year: '2026-04',
    from_date: '2026-04-01',
    to_date: '2026-04-30',
    total_hours: 240,
    base_salary: 1_200_000,
    days_worked: 30,
    calculated_salary: 1_200_000,
    allowances: 50_000,
    ot_pay: 20_000,
    nssf_deduction: 10_000,
    tax_deduction: 5_000,
    late_minutes_total: 12,
    late_deduction: 600,
    loan_deduction: 100_000,
    other_deductions: 0,
    net_salary: 1_154_400,
    status: 'Finalized',
    payment_status: 'Paid',
    review_status: 'Approved',
  };

  const row = mapPayrollItemToReportRow(item, posMap, '2026-04');
  assert.equal(row.daily_rate, 40_000);
  assert.equal(row.allowances_ot, 70_000);
  assert.equal(row.late_minutes_total, 12);
  assert.equal(row.late_deduction, 600);
  assert.equal(row.deductions_total, 115_600);
  assert.equal(row.gross_salary, 1_270_000);

  // Legacy archive missing nssf_deduction/tax_deduction infers statutory residual cleanly
  const legacyArchive: PayrollArchive = {
    id: 'arch-1',
    archive_id: 'AR-1',
    emp_id: 'VK001',
    name: 'សុខា',
    department: 'លក់',
    month_year: '2026-03',
    from_date: '2026-03-01',
    to_date: '2026-03-31',
    total_hours: 248,
    base_salary: 1_200_000,
    days_worked: 31,
    calculated_salary: 1_200_000,
    allowances: 0,
    ot_pay: 0,
    late_deduction: 500,
    loan_deduction: 0,
    other_deductions: 0,
    net_salary: 1_179_500,
    review_status: 'Approved',
    finalized_date: '2026-03-31',
    status: 'Finalized',
  };
  const archRow = mapPayrollArchiveToReportRow(legacyArchive, posMap);
  assert.equal(archRow.late_deduction, 500);
  assert.equal(archRow.deductions_total, 20_500);

  const summary = summarizeAccountingRows([row, archRow]);
  assert.equal(summary.totalLateDeductions, 1_100);
  assert.equal(summary.totalDeductions, 136_100);
  assert.equal(summary.totalGross, 2_470_000);
  assert.equal(summary.totalNet, 2_333_900);
  assert.equal(summary.byDepartment.length, 1);

  const monthReport = buildAccountingReportForMonth({
    monthYear: '2026-04',
    reportScope: 'finalized',
    monthPayroll: [item],
    monthArchives: [],
    employees,
  });
  assert.equal(monthReport.rows.length, 1);

  const buckets = buildHistoricalMonthBuckets({
    payrollHistory: [legacyArchive],
    payroll: [item],
    employees,
  });
  assert.deepEqual(
    buckets.map((b) => b.monthYear),
    ['2026-04', '2026-03']
  );
});

test('attendanceExport protects against CSV formula injection and escapes commas, quotes, newlines, and Khmer text', async () => {
  const maliciousEmployees = [
    makeEmployee({
      emp_id: '=CMD|"/C calc"!A0',
      name: '+SUM(1,2), "សុខា"\nបន្ទាត់២',
      department: '@HYPERLINK("http://evil")',
    }),
    makeEmployee({
      id: 'emp-2',
      emp_id: '-EVIL()',
      name: 'ធម្មតា',
      department: '-12.5',
    }),
  ];
  const records: AttendanceRecord[] = [
    {
      id: 'a1',
      log_id: 'L1',
      emp_id: '=CMD|"/C calc"!A0',
      emp_name: '+SUM(1,2), "សុខា"\nបន្ទាត់២',
      date: '2026-04-06',
      check_in: '08:00 AM',
      check_out: '05:00 PM',
      work_hours: 8,
      status: 'Present',
    },
    {
      id: 'a2',
      log_id: 'L2',
      emp_id: '-EVIL()',
      emp_name: 'ធម្មតា',
      date: '2026-04-06',
      check_in: '08:00 AM',
      check_out: '05:00 PM',
      work_hours: 8,
      status: 'Present',
    },
  ];

  const rows = buildAttendanceExportRows(records, maliciousEmployees);
  assert.equal(rows.length, 2);

  let capturedBlob: Blob | null = null;
  const origCreateObjectURL = URL.createObjectURL;
  const origRevokeObjectURL = URL.revokeObjectURL;
  const origDocument = (globalThis as { document?: unknown }).document;
  const origSetTimeout = globalThis.setTimeout;

  try {
    URL.createObjectURL = (blob: Blob | MediaSource) => {
      capturedBlob = blob as Blob;
      return 'blob:test-csv';
    };
    URL.revokeObjectURL = () => {};
    (globalThis as { document?: unknown }).document = {
      createElement: () => ({
        href: '',
        setAttribute: () => {},
        click: () => {},
      }),
      body: {
        appendChild: () => {},
        removeChild: () => {},
      },
    };
    // Avoid dangling 1000ms timer
    globalThis.setTimeout = ((fn: (...args: unknown[]) => void) => {
      fn();
      return 0 as unknown as ReturnType<typeof setTimeout>;
    }) as typeof setTimeout;

    exportAttendanceCsv(rows, 'test-export', { includePayrollColumns: true });
  } finally {
    URL.createObjectURL = origCreateObjectURL;
    URL.revokeObjectURL = origRevokeObjectURL;
    (globalThis as { document?: unknown }).document = origDocument;
    globalThis.setTimeout = origSetTimeout;
  }

  assert.ok(capturedBlob);
  const bytes = new Uint8Array(await (capturedBlob as Blob).arrayBuffer());
  assert.deepEqual(Array.from(bytes.slice(0, 3)), [0xef, 0xbb, 0xbf]);
  const csvText = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
  assert.ok(csvText.startsWith('\uFEFF'));
  // Formula-injection prefixes neutralized with leading single quote
  assert.ok(csvText.includes(`"'=CMD|`));
  assert.ok(csvText.includes(`"'+SUM(1,2), ""សុខា""\nបន្ទាត់២"`));
  assert.ok(csvText.includes("'@HYPERLINK"));
  assert.ok(csvText.includes("'-EVIL()"));
  // Pure numeric negative value remains unprefixed
  assert.ok(csvText.includes(',-12.5,'));
});

test('dailyReport builds Telegram HTML summary and escapes untrusted store/employee names', () => {
  const clock = getPhnomPenhDateAndTime(new Date('2026-04-06T17:15:00.000Z'));
  assert.equal(clock.dateStr, '2026-04-07');
  assert.equal(clock.timeHHMM, '00:15');
  assert.equal(escapeTelegramHtml('<script>&"test"</script>'), '&lt;script&gt;&amp;"test"&lt;/script&gt;');

  const employees = [
    makeEmployee({ emp_id: 'VK001', name: 'Sokha <Admin>' }),
    makeEmployee({ id: 'e2', emp_id: 'VK002', name: 'Dara' }),
  ];
  const attendance: AttendanceRecord[] = [
    {
      id: 'a1',
      log_id: 'L1',
      emp_id: 'VK001',
      emp_name: 'Sokha <Admin>',
      date: '2026-04-07',
      check_in: '08:25 AM',
      check_out: '05:00 PM',
      work_hours: 8.5,
      status: 'Late',
    },
  ];

  const data = buildExecutiveDailyReportData({
    storeName: 'VK <Main>',
    dateStr: '2026-04-07',
    reportTimeStr: '06:00 PM',
    employees,
    attendance,
    leaves: [],
    isManual: true,
  });

  assert.equal(data.summary.activeStaff, 2);
  assert.equal(data.summary.late, 1);
  assert.equal(data.summary.absent, 1);
  assert.equal(data.summary.attendanceRate, 50);

  const msg = buildDailyAttendanceSummaryMessage({
    storeName: 'VK <Main>',
    dateStr: '2026-04-07',
    reportTimeStr: '06:00 PM',
    employees,
    attendance,
    leaves: [],
    isManual: true,
  });
  assert.ok(msg.includes('VK &lt;Main&gt;'));
  assert.ok(msg.includes('Sokha &lt;Admin&gt;'));
  assert.ok(!msg.includes('<Main>'));
});

test('dailyReportPdf renders multi-page PDF via @napi-rs/canvas using bundled Noto Khmer fonts', async (t) => {
  const regularFontPath = resolveFontCandidates('NotoSansKhmer-Regular.ttf').find((p) =>
    fs.existsSync(p)
  );
  if (!regularFontPath) {
    t.skip('NotoSansKhmer-Regular.ttf is not present in bundle or system fonts');
    return;
  }
  GlobalFonts.registerFromPath(regularFontPath, 'Noto Sans Khmer');

  const data = buildExecutiveDailyReportData({
    storeName: 'VK Store Phnom Penh',
    dateStr: '2026-04-07',
    reportTimeStr: '06:00 PM',
    employees: [makeEmployee()],
    attendance: [],
    leaves: [],
  });

  const createSurface: CanvasSurfaceFactory = (width, height) => {
    const canvas = createCanvas(width, height);
    const ctx = canvas.getContext('2d') as unknown as CanvasRenderingContext2D;
    return {
      ctx,
      toJpegDataUrl: (quality = 0.92) =>
        `data:image/jpeg;base64,${canvas.toBuffer('image/jpeg', Math.round(quality * 100)).toString('base64')}`,
    };
  };

  const rendered = await renderExecutiveDailyPdfPages(data, createSurface, {
    orientation: 'portrait',
    fontFamilyHeading: 'Noto Sans Khmer',
    fontFamilyKhmer: 'Noto Sans Khmer',
    fontFamilyMono: 'sans-serif',
  });

  assert.equal(rendered.filename, 'Daily-Attendance-2026-04-07.pdf');
  assert.ok(rendered.pageDataUrls.length >= 1);
  const pdfBuf = new Uint8Array(rendered.pdf.output('arraybuffer'));
  assert.ok(pdfBuf.byteLength > 1000);
});

test('Vercel serverless configuration bundles Khmer Noto fonts and sets 60s maxDuration without Hobby-incompatible crons', () => {
  const rootDir = process.cwd();
  const requiredFonts = [
    'NotoSansKhmer-Regular.ttf',
    'NotoSansKhmer-Bold.ttf',
    'NotoSerifKhmer-Regular.ttf',
    'NotoSerifKhmer-Bold.ttf',
  ];

  for (const fontFile of requiredFonts) {
    const bundledPath = path.resolve(rootDir, 'assets/fonts', fontFile);
    assert.ok(fs.existsSync(bundledPath), `Missing bundled Khmer font: ${bundledPath}`);
    assert.equal(resolveFontCandidates(fontFile)[0], bundledPath);
  }

  const vercelConfig = JSON.parse(
    fs.readFileSync(path.resolve(rootDir, 'vercel.json'), 'utf8')
  ) as {
    functions?: Record<string, { maxDuration?: number; includeFiles?: string }>;
    crons?: unknown;
    rewrites?: Array<{ source: string; destination: string }>;
  };

  assert.equal(vercelConfig.functions?.['api/**/*.ts']?.maxDuration, 60);
  assert.equal(vercelConfig.functions?.['api/**/*.ts']?.includeFiles, 'assets/fonts/**');
  assert.equal(vercelConfig.crons, undefined);
  assert.ok(vercelConfig.rewrites?.some((r) => r.destination === '/index.html'));
});
