import {
  AttendanceRecord,
  CompanyShiftConfig,
  DayOffScheduleConfig,
  Employee,
  EmployeeWeeklySchedule,
} from '../types';
import {
  AttendanceTimingStatus,
  evaluateRecordInOutStatuses,
  formatClockString12h,
  formatDateTime12h,
  getShiftLabel,
} from '../services/shifts';
import { saveBlobWithPicker, type SaveFileResult } from './fileSave';

export interface AttendanceExportRow {
  logId: string;
  empId: string;
  empName: string;
  department: string;
  date: string;
  shiftLabel: string;
  scheduledStart: string;
  scheduledEnd: string;
  checkIn: string;
  checkOut: string;
  workHours: string;
  workHoursNumeric: string;
  lateMinutes: number;
  earlyLeaveMinutes: number;
  overtimeMinutes: number;
  distanceLabel: string;
  checkInStatusLabel: string;
  checkInKind: AttendanceTimingStatus['kind'];
  checkOutStatusLabel: string;
  checkOutKind: AttendanceTimingStatus['kind'];
  statusLabel: string;
  rawStatus: string;
}

export function buildAttendanceExportRows(
  records: AttendanceRecord[],
  employees: Employee[],
  options?: {
    shiftConfig?: CompanyShiftConfig;
    weeklySchedulesMap?: Record<string, EmployeeWeeklySchedule>;
    dayOffConfig?: DayOffScheduleConfig;
  }
): AttendanceExportRow[] {
  const empMap = new Map(employees.map((e) => [e.emp_id, e]));

  return records.map((r) => {
    const emp = empMap.get(r.emp_id);
    const isSyntheticDayOff = r.log_id === 'DAY-OFF';
    const evaluated = evaluateRecordInOutStatuses({
      record: r,
      employee: emp,
      shiftConfig: options?.shiftConfig,
      weeklySchedulesMap: options?.weeklySchedulesMap,
      dayOffConfig: options?.dayOffConfig,
    });

    const lateMinutes =
      isSyntheticDayOff
        ? 0
        : evaluated.checkInStatus.kind === 'late'
          ? evaluated.checkInStatus.minutes
          : Math.max(0, Math.round(Number(r.late_minutes) || 0));

    const earlyLeaveMinutes =
      isSyntheticDayOff
        ? 0
        : evaluated.checkOutStatus.kind === 'early'
          ? evaluated.checkOutStatus.minutes
          : Math.max(0, Math.round(Number(r.early_leave_minutes) || 0));

    const overtimeMinutes =
      isSyntheticDayOff
        ? 0
        : evaluated.checkOutStatus.kind === 'overtime'
          ? evaluated.checkOutStatus.minutes
          : 0;

    const lateNote = lateMinutes > 0 ? ` (${lateMinutes} នាទី)` : '';
    const statusLabel = isSyntheticDayOff
      ? 'Day Off (ប្រចាំសប្តាហ៍)'
      : r.status === 'Present'
        ? 'ទាន់ពេល'
        : r.status === 'Late'
          ? `យឺត${lateNote}`
          : r.status || '—';

    const numericHours =
      r.work_hours != null && Number.isFinite(Number(r.work_hours))
        ? Number(r.work_hours).toFixed(2)
        : '0.00';

    return {
      logId: r.log_id || '—',
      empId: r.emp_id || '—',
      empName: r.emp_name || emp?.name || r.emp_id,
      department: emp?.department || '—',
      date: r.date || '—',
      shiftLabel:
        r.shift_label || (r.shift_id ? getShiftLabel(r.shift_id, options?.shiftConfig) : '—'),
      scheduledStart: r.scheduled_start || evaluated.scheduledStart || '—',
      scheduledEnd: r.scheduled_end || evaluated.scheduledEnd || '—',
      checkIn: formatClockString12h(r.check_in),
      checkOut: formatClockString12h(r.check_out),
      workHours: r.work_hours ? `${r.work_hours} ម៉ោង` : '—',
      workHoursNumeric: numericHours,
      lateMinutes,
      earlyLeaveMinutes,
      overtimeMinutes,
      distanceLabel: r.distance_meters != null ? `${r.distance_meters} m` : '—',
      checkInStatusLabel: isSyntheticDayOff
        ? 'Day Off (ប្រចាំសប្តាហ៍)'
        : evaluated.checkInStatus.label,
      checkInKind: evaluated.checkInStatus.kind,
      checkOutStatusLabel: isSyntheticDayOff ? '—' : evaluated.checkOutStatus.label,
      checkOutKind: evaluated.checkOutStatus.kind,
      statusLabel,
      rawStatus: r.status || '',
    };
  });
}

function escapeCsvCell(value: string | number): string {
  let str = String(value ?? '');
  if (
    str.length > 0 &&
    str !== '—' &&
    /^[=+\-@\t\r]/.test(str) &&
    !/^-\d+(\.\d+)?$/.test(str)
  ) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function buildAttendanceCsvBlob(
  rows: AttendanceExportRow[],
  options?: { includePayrollColumns?: boolean }
): Blob {
  const includePayroll = Boolean(options?.includePayrollColumns);
  const headers = includePayroll
    ? [
        'កូដ Log',
        'កូដបុគ្គលិក',
        'ឈ្មោះបុគ្គលិក',
        'នាយកដ្ឋាន',
        'កាលបរិច្ឆេទ',
        'វេនធ្វើការ',
        'ម៉ោងកំណត់ចូល',
        'ម៉ោងកំណត់ចេញ',
        'ម៉ោងចូល',
        'ម៉ោងចេញ',
        'ម៉ោងការងារ',
        'ម៉ោងការងារ (លេខ)',
        'យឺត (នាទី)',
        'ចេញមុន (នាទី)',
        'លើសម៉ោង (នាទី)',
        'ចម្ងាយ GPS',
        'ស្ថានភាពចូល',
        'ស្ថានភាពចេញ',
      ]
    : [
        'កូដ Log',
        'កូដបុគ្គលិក',
        'ឈ្មោះបុគ្គលិក',
        'នាយកដ្ឋាន',
        'កាលបរិច្ឆេទ',
        'វេនធ្វើការ',
        'ម៉ោងចូល',
        'ម៉ោងចេញ',
        'ម៉ោងការងារ',
        'ចម្ងាយ GPS',
        'ស្ថានភាពចូល',
        'ស្ថានភាពចេញ',
      ];

  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => {
      const cells = includePayroll
        ? [
            r.logId,
            r.empId,
            r.empName,
            r.department,
            r.date,
            r.shiftLabel,
            r.scheduledStart,
            r.scheduledEnd,
            r.checkIn,
            r.checkOut,
            r.workHours,
            r.workHoursNumeric,
            r.lateMinutes,
            r.earlyLeaveMinutes,
            r.overtimeMinutes,
            r.distanceLabel,
            r.checkInStatusLabel,
            r.checkOutStatusLabel,
          ]
        : [
            r.logId,
            r.empId,
            r.empName,
            r.department,
            r.date,
            r.shiftLabel,
            r.checkIn,
            r.checkOut,
            r.workHours,
            r.distanceLabel,
            r.checkInStatusLabel,
            r.checkOutStatusLabel,
          ];
      return cells.map(escapeCsvCell).join(',');
    }),
  ];

  const csvContent = `\uFEFF${lines.join('\r\n')}`;
  return new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
}

/**
 * Downloads attendance rows as UTF-8 BOM CSV so Khmer Unicode opens cleanly in Excel.
 */
export function exportAttendanceCsv(
  rows: AttendanceExportRow[],
  filenameBase: string,
  options?: { includePayrollColumns?: boolean }
): void {
  const blob = buildAttendanceCsvBlob(rows, options);
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', `${filenameBase}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Saves attendance rows as UTF-8 BOM CSV using native Save File Picker when supported,
 * with clean fallback to browser download.
 */
export async function exportAttendanceCsvWithSaveDialog(
  rows: AttendanceExportRow[],
  filenameBase: string,
  options?: { includePayrollColumns?: boolean }
): Promise<SaveFileResult> {
  const blob = buildAttendanceCsvBlob(rows, options);
  return saveBlobWithPicker(blob, {
    suggestedName: `${filenameBase}.csv`,
    description: 'CSV (Comma delimited) (*.csv)',
    mimeType: 'text/csv;charset=utf-8;',
    extensions: ['.csv'],
  });
}

import {
  distributeWeightedWidths,
  fitPdfText,
  getPdfFontScale,
  getPdfPageSpec,
  PDF_FONTS,
  preloadPdfFonts,
  savePdfWithDialog,
  type PdfOrientation,
} from './pdfConfig';

export interface AttendancePdfSummaryCard {
  label: string;
  value: string;
  color?: string;
}

export interface AttendancePdfParams {
  rows: AttendanceExportRow[];
  filenameBase: string;
  storeName: string;
  subtitle?: string;
  periodLabel: string;
  orientation?: PdfOrientation;
  includeWorkHoursColumn?: boolean;
  summary: {
    activeStaff: number;
    presentToday: number;
    onLeaveToday: number;
    attendanceRate: number;
  };
  summaryCards?: AttendancePdfSummaryCard[];
}

/**
 * Generates a crisp multi-page A4 PDF report using browser-native Khmer font shaping
 * on an offscreen 150-DPI canvas wrapped into jsPDF for download (Portrait or Landscape).
 */
export async function exportAttendancePdf({
  rows,
  filenameBase,
  storeName,
  subtitle,
  periodLabel,
  orientation = 'landscape',
  includeWorkHoursColumn = false,
  summary,
  summaryCards,
}: AttendancePdfParams): Promise<{
  filename: string;
  cancelled: boolean;
  orientation: PdfOrientation;
}> {
  await preloadPdfFonts();

  const spec = getPdfPageSpec(orientation, orientation === 'landscape' ? 54 : 50);
  const scale = getPdfFontScale(orientation);
  const isLandscape = orientation === 'landscape';

  const PAGE_W = spec.canvasWidth;
  const PAGE_H = spec.canvasHeight;
  const MARGIN = spec.margin;
  const CONTENT_W = spec.contentWidth;
  const HEADER_ROW_H = scale.headerRowH;
  const DATA_ROW_H = scale.dataRowH;
  const FOOTER_Y = spec.footerY;
  const cellPad = isLandscape ? 10 : 6;

  const fontHeading = PDF_FONTS.heading;
  const fontKhmer = PDF_FONTS.khmer;
  const fontMono = PDF_FONTS.mono;

  const firstPageTableTop = 344;
  const nextPageTableTop = 186;

  const firstPageRowsCap = Math.max(
    1,
    Math.floor((FOOTER_Y - 36 - (firstPageTableTop + HEADER_ROW_H)) / DATA_ROW_H)
  );
  const nextPageRowsCap = Math.max(
    1,
    Math.floor((FOOTER_Y - 36 - (nextPageTableTop + HEADER_ROW_H)) / DATA_ROW_H)
  );

  // Split rows into pages
  const pages: AttendanceExportRow[][] = [];
  if (rows.length === 0) {
    pages.push([]);
  } else {
    pages.push(rows.slice(0, firstPageRowsCap));
    let offset = firstPageRowsCap;
    while (offset < rows.length) {
      pages.push(rows.slice(offset, offset + nextPageRowsCap));
      offset += nextPageRowsCap;
    }
  }

  const totalPages = pages.length;
  const generatedStr = formatDateTime12h(new Date());

  const colWeights = includeWorkHoursColumn
    ? [0.4, 0.82, 1.62, 1.18, 1.1, 0.78, 1.06, 1.06, 0.86, 1.4, 1.35]
    : [0.42, 0.85, 1.72, 1.25, 1.15, 0.82, 1.12, 1.12, 1.48, 1.42];
  const colWidths = distributeWeightedWidths(CONTENT_W, colWeights);
  const cols = includeWorkHoursColumn
    ? [
        { label: '#', width: colWidths[0] },
        { label: 'កូដ', width: colWidths[1] },
        { label: 'ឈ្មោះបុគ្គលិក', width: colWidths[2] },
        { label: 'នាយកដ្ឋាន', width: colWidths[3] },
        { label: 'កាលបរិច្ឆេទ', width: colWidths[4] },
        { label: 'វេន', width: colWidths[5] },
        { label: 'ម៉ោងចូល', width: colWidths[6] },
        { label: 'ម៉ោងចេញ', width: colWidths[7] },
        { label: 'ម៉ោងសរុប', width: colWidths[8] },
        { label: 'ស្ថានភាពចូល', width: colWidths[9] },
        { label: 'ស្ថានភាពចេញ', width: colWidths[10] },
      ]
    : [
        { label: '#', width: colWidths[0] },
        { label: 'កូដ', width: colWidths[1] },
        { label: 'ឈ្មោះបុគ្គលិក', width: colWidths[2] },
        { label: 'នាយកដ្ឋាន', width: colWidths[3] },
        { label: 'កាលបរិច្ឆេទ', width: colWidths[4] },
        { label: 'វេន', width: colWidths[5] },
        { label: 'ម៉ោងចូល', width: colWidths[6] },
        { label: 'ម៉ោងចេញ', width: colWidths[7] },
        { label: 'ស្ថានភាពចូល', width: colWidths[8] },
        { label: 'ស្ថានភាពចេញ', width: colWidths[9] },
      ];

  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ orientation, unit: 'pt', format: 'a4' });
  const canvas = document.createElement('canvas');
  canvas.width = PAGE_W;
  canvas.height = PAGE_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable');
  }

  let globalRowIndex = 0;

  pages.forEach((pageRows, pageIndex) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);

    // Top Header Banner
    ctx.fillStyle = '#0f172a';
    ctx.font = `400 ${scale.reportTitle}px ${fontHeading}`;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillText(fitPdfText(ctx, storeName || 'VK Store', CONTENT_W), MARGIN, 50);

    ctx.fillStyle = '#334155';
    ctx.font = `600 ${scale.subtitle + 1}px ${fontKhmer}`;
    ctx.fillText(
      fitPdfText(
        ctx,
        subtitle || 'របាយការណ៍វត្តមានបុគ្គលិក (Attendance Report)',
        CONTENT_W
      ),
      MARGIN,
      94
    );

    ctx.fillStyle = '#64748b';
    ctx.font = `500 ${scale.bodyMeta}px ${fontKhmer}`;
    ctx.fillText(
      fitPdfText(
        ctx,
        `រយៈពេល: ${periodLabel}   ·   សរុបកំណត់ត្រា: ${rows.length}   ·   ទាញយកនៅ: ${generatedStr}`,
        CONTENT_W
      ),
      MARGIN,
      130
    );

    // Top rule
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(MARGIN, 166, CONTENT_W, 2);

    // Page 1 KPI Summary Strip
    let tableTop = nextPageTableTop;
    if (pageIndex === 0) {
      const kpis: AttendancePdfSummaryCard[] =
        summaryCards && summaryCards.length > 0
          ? summaryCards.slice(0, 4)
          : [
              { label: 'បុគ្គលិកសកម្ម', value: String(summary.activeStaff), color: '#0f172a' },
              { label: 'វត្តមានថ្ងៃនេះ', value: String(summary.presentToday), color: '#059669' },
              { label: 'សុំច្បាប់ថ្ងៃនេះ', value: String(summary.onLeaveToday), color: '#d97706' },
              {
                label: 'អត្រាវត្តមានថ្ងៃនេះ',
                value: `${summary.attendanceRate}%`,
                color: '#4f46e5',
              },
            ];
      const cardGap = 16;
      const cardW = (CONTENT_W - cardGap * Math.max(0, kpis.length - 1)) / Math.max(1, kpis.length);
      const cardY = 188;
      const cardH = 118;

      kpis.forEach((kpi, idx) => {
        const x = MARGIN + idx * (cardW + cardGap);
        ctx.fillStyle = '#f8fafc';
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(x, cardY, cardW, cardH, 12);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#64748b';
        ctx.font = `600 ${scale.cardLabel}px ${fontKhmer}`;
        ctx.fillText(fitPdfText(ctx, kpi.label, cardW - 32), x + 18, cardY + 20);

        ctx.fillStyle = kpi.color || '#0f172a';
        ctx.font = `700 ${isLandscape ? 36 : 34}px ${fontMono}`;
        ctx.fillText(fitPdfText(ctx, kpi.value, cardW - 32), x + 18, cardY + 54);
      });

      tableTop = firstPageTableTop;
    } else {
      tableTop = nextPageTableTop;
    }

    // Table Header Bar
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(MARGIN, tableTop, CONTENT_W, HEADER_ROW_H);

    ctx.fillStyle = '#334155';
    ctx.font = `700 ${isLandscape ? scale.tableHeader : 13.5}px ${fontKhmer}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';

    let colX = MARGIN + cellPad;
    cols.forEach((col) => {
      ctx.fillText(
        fitPdfText(ctx, col.label, col.width - cellPad),
        colX,
        tableTop + HEADER_ROW_H / 2
      );
      colX += col.width;
    });

    // Bottom border of header
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(MARGIN, tableTop + HEADER_ROW_H, CONTENT_W, 1.5);

    if (pageRows.length === 0) {
      ctx.fillStyle = '#64748b';
      ctx.font = `500 ${scale.sectionHeading}px ${fontKhmer}`;
      ctx.textAlign = 'center';
      ctx.fillText(
        'មិនមានទិន្នន័យវត្តមានសម្រាប់រយៈពេលនេះទេ',
        PAGE_W / 2,
        tableTop + HEADER_ROW_H + 80
      );
      ctx.textAlign = 'left';
    } else {
      const tdKhmer = isLandscape ? scale.tableBodyKhmer : 13;
      const tdMono = isLandscape ? scale.tableBodyMono : 12.5;
      const tdBadge = isLandscape ? scale.tableBadge : 12;

      pageRows.forEach((row, idx) => {
        globalRowIndex += 1;
        const rowY = tableTop + HEADER_ROW_H + idx * DATA_ROW_H;

        if (idx % 2 === 1) {
          ctx.fillStyle = '#f8fafc';
          ctx.fillRect(MARGIN, rowY, CONTENT_W, DATA_ROW_H);
        }

        // Row bottom hairline
        ctx.fillStyle = '#f1f5f9';
        ctx.fillRect(MARGIN, rowY + DATA_ROW_H - 1, CONTENT_W, 1);

        let x = MARGIN + cellPad;
        const cy = rowY + DATA_ROW_H / 2;
        ctx.textAlign = 'left';

        // #
        ctx.fillStyle = '#64748b';
        ctx.font = `600 ${tdMono}px ${fontMono}`;
        ctx.fillText(String(globalRowIndex), x, cy);
        x += cols[0].width;

        // Emp ID
        ctx.fillStyle = '#4f46e5';
        ctx.font = `700 ${tdMono}px ${fontMono}`;
        ctx.fillText(fitPdfText(ctx, row.empId, cols[1].width - cellPad * 1.4), x, cy);
        x += cols[1].width;

        // Emp Name
        ctx.fillStyle = '#0f172a';
        ctx.font = `600 ${tdKhmer + 0.5}px ${fontKhmer}`;
        ctx.fillText(fitPdfText(ctx, row.empName, cols[2].width - cellPad * 1.6), x, cy);
        x += cols[2].width;

        // Department
        ctx.fillStyle = '#475569';
        ctx.font = `500 ${tdKhmer}px ${fontKhmer}`;
        ctx.fillText(fitPdfText(ctx, row.department, cols[3].width - cellPad * 1.6), x, cy);
        x += cols[3].width;

        // Date
        ctx.fillStyle = '#475569';
        ctx.font = `500 ${tdMono}px ${fontMono}`;
        ctx.fillText(fitPdfText(ctx, row.date, cols[4].width - cellPad), x, cy);
        x += cols[4].width;

        // Shift
        ctx.fillStyle = '#475569';
        ctx.font = `500 ${tdKhmer}px ${fontKhmer}`;
        ctx.fillText(fitPdfText(ctx, row.shiftLabel, cols[5].width - cellPad), x, cy);
        x += cols[5].width;

        // Check In
        ctx.fillStyle = '#0f172a';
        ctx.font = `500 ${tdMono}px ${fontMono}`;
        ctx.fillText(fitPdfText(ctx, row.checkIn, cols[6].width - cellPad), x, cy);
        x += cols[6].width;

        // Check Out
        ctx.fillStyle = '#475569';
        ctx.font = `500 ${tdMono}px ${fontMono}`;
        ctx.fillText(fitPdfText(ctx, row.checkOut, cols[7].width - cellPad), x, cy);
        x += cols[7].width;

        let statusColIdx = 8;
        if (includeWorkHoursColumn) {
          ctx.fillStyle = '#0f172a';
          ctx.font = `600 ${tdMono}px ${fontMono}`;
          ctx.fillText(
            fitPdfText(
              ctx,
              row.workHours !== '—' ? `${row.workHoursNumeric}h` : '—',
              cols[8].width - cellPad
            ),
            x,
            cy
          );
          x += cols[8].width;
          statusColIdx = 9;
        }

        // Check-In Status
        ctx.fillStyle =
          row.checkInKind === 'late'
            ? '#d97706'
            : row.checkInKind === 'early' || row.checkInKind === 'on_time'
              ? '#059669'
              : '#475569';
        ctx.font = `700 ${tdBadge}px ${fontKhmer}`;
        ctx.fillText(
          fitPdfText(ctx, row.checkInStatusLabel, cols[statusColIdx].width - cellPad),
          x,
          cy
        );
        x += cols[statusColIdx].width;

        // Check-Out Status
        ctx.fillStyle =
          row.checkOutKind === 'early'
            ? '#d97706'
            : row.checkOutKind === 'on_time'
              ? '#059669'
              : row.checkOutKind === 'overtime'
                ? '#4f46e5'
                : '#64748b';
        ctx.font = `700 ${tdBadge}px ${fontKhmer}`;
        ctx.fillText(
          fitPdfText(ctx, row.checkOutStatusLabel, cols[statusColIdx + 1].width - cellPad),
          x,
          cy
        );
      });
    }

    // Footer
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(MARGIN, FOOTER_Y - 18, CONTENT_W, 1);
    ctx.fillStyle = '#64748b';
    ctx.font = `500 ${scale.footer}px ${fontKhmer}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText('ប្រព័ន្ធគ្រប់គ្រងវត្តមាន និងធនធានមនុស្ស', MARGIN, FOOTER_Y + 4);

    ctx.textAlign = 'right';
    ctx.font = `600 ${scale.footer}px ${fontMono}`;
    ctx.fillText(`Page ${pageIndex + 1} / ${totalPages}`, PAGE_W - MARGIN, FOOTER_Y + 4);
    ctx.textAlign = 'left';

    const imgData = canvas.toDataURL('image/jpeg', 0.92);
    if (pageIndex > 0) {
      pdf.addPage(undefined, orientation);
    }
    pdf.addImage(imgData, 'JPEG', 0, 0, spec.ptWidth, spec.ptHeight);
  });

  const saveResult = await savePdfWithDialog(pdf, `${filenameBase}.pdf`);
  return {
    filename: saveResult.filename,
    cancelled: saveResult.cancelled,
    orientation,
  };
}
