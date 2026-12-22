import type { jsPDF } from 'jspdf';
import { formatMoney } from '../utils/helpers';
import { saveBlobWithPicker, SaveFileResult } from '../utils/fileSave';
import { AccountingPayrollReportRow } from '../utils/payrollReportBuilder';
import { getDaysInMonth } from '../utils/payrollFormula';
import { formatDateTime12h } from './shifts';
import {
  fitMeasuredColumnWidths,
  getPdfFontScale,
  getPdfPageSpec,
  PDF_FONTS,
  preloadPdfFonts,
  type MeasuredPdfColumnSpec,
  type PdfOrientationPreference,
} from '../utils/pdfConfig';

export type { AccountingPayrollReportRow, PdfOrientationPreference };

export interface AccountingPayrollPdfPayload {
  storeName: string;
  monthYear: string;
  daysInMonth?: number;
  isPeriodClosed: boolean;
  generatedBy: string;
  rows: AccountingPayrollReportRow[];
  totalBase?: number;
  totalAllowancesOt?: number;
  totalGross: number;
  totalDeductions: number;
  totalNet: number;
  orientation?: PdfOrientationPreference;
}

export interface AccountingPayrollPdfResult extends SaveFileResult {
  orientation: 'portrait' | 'landscape';
}

interface ColumnSpec {
  label: string;
  align: CanvasTextAlign;
  minWidth: number;
  weight: number;
}

const REPORT_COLUMNS: ColumnSpec[] = [
  { label: 'ល.រ', align: 'center', minWidth: 50, weight: 0.45 },
  { label: 'កូដ', align: 'left', minWidth: 92, weight: 0.85 },
  { label: 'ឈ្មោះបុគ្គលិក', align: 'left', minWidth: 180, weight: 1.78 },
  { label: 'តួនាទី / មុខតំណែង', align: 'left', minWidth: 140, weight: 1.38 },
  { label: 'ថ្ងៃធ្វើការ', align: 'center', minWidth: 84, weight: 0.8 },
  { label: 'ប្រាក់បៀវត្សរ៍គោល', align: 'right', minWidth: 142, weight: 1.28 },
  { label: 'ប្រាក់បន្ថែម / OT', align: 'right', minWidth: 132, weight: 1.15 },
  { label: 'ការកាត់ប្រាក់', align: 'right', minWidth: 124, weight: 1.1 },
  { label: 'ប្រាក់ខែសរុប (Gross)', align: 'right', minWidth: 148, weight: 1.32 },
  { label: 'ប្រាក់ខែសុទ្ធ (Net)', align: 'right', minWidth: 152, weight: 1.38 },
];

function fitTextWithWrapCheck(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  const clean = String(text ?? '');
  if (ctx.measureText(clean).width <= maxWidth) return clean;
  let out = clean;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

/**
 * Automatically selects Portrait vs Landscape based on column count and measured cell widths
 * when the user leaves orientation on 'auto'.
 */
function resolveAutoOrientation(
  measureCtx: CanvasRenderingContext2D,
  rows: AccountingPayrollReportRow[],
  fontBody: string
): 'portrait' | 'landscape' {
  const PORTRAIT_CONTENT_W = 1128;

  let requiredWidth = 0;
  REPORT_COLUMNS.forEach((col, colIdx) => {
    measureCtx.font = `700 14px ${fontBody}`;
    let maxColW = Math.max(col.minWidth, measureCtx.measureText(col.label).width + 20);

    measureCtx.font = `500 14px ${fontBody}`;
    rows.slice(0, 60).forEach((r, rowIdx) => {
      let cellText = '';
      switch (colIdx) {
        case 0:
          cellText = String(rowIdx + 1);
          break;
        case 1:
          cellText = r.emp_id;
          break;
        case 2:
          cellText = r.emp_name;
          break;
        case 3:
          cellText = r.position;
          break;
        case 4:
          cellText = `${r.days_worked}/${r.days_in_month}`;
          break;
        case 5:
          cellText = formatMoney(r.base_salary);
          break;
        case 6:
          cellText = `+${formatMoney(r.allowances_ot)}`;
          break;
        case 7:
          cellText = `-${formatMoney(r.deductions_total)}`;
          break;
        case 8:
          cellText = formatMoney(r.gross_salary);
          break;
        case 9:
          cellText = formatMoney(r.net_salary);
          break;
      }
      const w = measureCtx.measureText(cellText).width + 18;
      if (w > maxColW) maxColW = Math.min(w, 260);
    });
    requiredWidth += maxColW;
  });

  if (REPORT_COLUMNS.length > 7 || requiredWidth > PORTRAIT_CONTENT_W - 20) {
    return 'landscape';
  }
  return 'portrait';
}

function measureAndFitPayrollColumns(
  ctx: CanvasRenderingContext2D,
  payload: AccountingPayrollPdfPayload,
  contentWidth: number,
  isLandscape: boolean,
  thFontSize: number,
  tdKhmerSize: number,
  tdMonoSize: number,
  totalNumSize: number,
  cellPad: number,
  fontSiemreap: string,
  fontMono: string
): number[] {
  const padTotal = cellPad * 2 + 4;
  const monthDays = payload.daysInMonth || getDaysInMonth(payload.monthYear);
  const totalBase =
    payload.totalBase ?? payload.rows.reduce((sum, r) => sum + r.base_salary, 0);
  const totalAllowancesOt =
    payload.totalAllowancesOt ??
    payload.rows.reduce((sum, r) => sum + r.allowances_ot, 0);

  const measured = REPORT_COLUMNS.map((col) => {
    ctx.font = `700 ${thFontSize}px ${fontSiemreap}`;
    return Math.max(col.minWidth, ctx.measureText(col.label).width + padTotal);
  });

  payload.rows.forEach((r, idx) => {
    const rowMonthDays = r.days_in_month || monthDays;
    const vals: Array<{ text: string; font: string }> = [
      { text: String(idx + 1), font: `600 ${tdMonoSize}px ${fontMono}` },
      { text: r.emp_id, font: `700 ${tdMonoSize}px ${fontMono}` },
      { text: r.emp_name, font: `600 ${tdKhmerSize}px ${fontSiemreap}` },
      { text: r.position || r.department || '—', font: `500 ${tdKhmerSize}px ${fontSiemreap}` },
      { text: `${r.days_worked}/${rowMonthDays}`, font: `600 ${tdMonoSize}px ${fontMono}` },
      { text: formatMoney(r.base_salary), font: `500 ${tdMonoSize}px ${fontMono}` },
      {
        text: r.allowances_ot > 0 ? `+${formatMoney(r.allowances_ot)}` : formatMoney(0),
        font: `500 ${tdMonoSize}px ${fontMono}`,
      },
      {
        text: r.deductions_total > 0 ? `-${formatMoney(r.deductions_total)}` : formatMoney(0),
        font: `500 ${tdMonoSize}px ${fontMono}`,
      },
      { text: formatMoney(r.gross_salary), font: `600 ${tdMonoSize}px ${fontMono}` },
      { text: formatMoney(r.net_salary), font: `700 ${tdMonoSize + 0.5}px ${fontMono}` },
    ];
    vals.forEach((v, cIdx) => {
      ctx.font = v.font;
      const w = ctx.measureText(v.text).width + padTotal;
      if (w > measured[cIdx]) measured[cIdx] = w;
    });
  });

  const totalSamples: Array<{ idx: number; text: string }> = [
    { idx: 5, text: formatMoney(totalBase) },
    { idx: 6, text: `+${formatMoney(totalAllowancesOt)}` },
    { idx: 7, text: `-${formatMoney(payload.totalDeductions)}` },
    { idx: 8, text: formatMoney(payload.totalGross) },
    { idx: 9, text: formatMoney(payload.totalNet) },
  ];
  ctx.font = `700 ${totalNumSize + 1}px ${fontMono}`;
  totalSamples.forEach((s) => {
    const w = ctx.measureText(s.text).width + padTotal;
    if (w > measured[s.idx]) measured[s.idx] = w;
  });

  const maxCaps = isLandscape
    ? [68, 134, 320, 260, 124, 210, 200, 190, 215, 225]
    : [52, 102, 210, 170, 92, 145, 138, 132, 152, 158];

  const specs: MeasuredPdfColumnSpec[] = REPORT_COLUMNS.map((col, idx) => ({
    minWidth: isLandscape ? col.minWidth : Math.round(col.minWidth * 0.72),
    maxWidth: maxCaps[idx],
    measuredWidth: measured[idx],
    preferredWeight: col.weight,
  }));

  return fitMeasuredColumnWidths(contentWidth, specs);
}

export interface RenderedAccountingPayrollPdfBundle {
  pageDataUrls: string[];
  pdf: jsPDF;
  blob: Blob;
  filename: string;
  orientation: 'portrait' | 'landscape';
}

async function renderAccountingPayrollPdf(
  payload: AccountingPayrollPdfPayload
): Promise<RenderedAccountingPayrollPdfBundle> {
  await preloadPdfFonts();

  const fontMoul = PDF_FONTS.heading;
  const fontSiemreap = PDF_FONTS.khmer;
  const fontMono = PDF_FONTS.mono;

  const probeCanvas = document.createElement('canvas');
  const probeCtx = probeCanvas.getContext('2d');
  if (!probeCtx) throw new Error('Canvas 2D context unavailable');

  const orientation: 'portrait' | 'landscape' =
    payload.orientation === 'portrait' || payload.orientation === 'landscape'
      ? payload.orientation
      : resolveAutoOrientation(probeCtx, payload.rows, fontSiemreap);

  const isLandscape = orientation === 'landscape';
  const spec = getPdfPageSpec(orientation, isLandscape ? 52 : 44);
  const scale = getPdfFontScale(orientation);

  // 150 DPI A4 dimensions
  const PAGE_W = spec.canvasWidth;
  const PAGE_H = spec.canvasHeight;
  const MARGIN = spec.margin;
  const CONTENT_W = spec.contentWidth;
  const HEADER_ROW_H = isLandscape ? 64 : 56;
  const DATA_ROW_H = isLandscape ? 58 : 52;
  const FOOTER_Y = spec.footerY;

  // Enlarged, high-legibility font scale adapted per orientation
  const titleFontSize = scale.reportTitle + 2;
  const nextPageTitleSize = scale.nextPageTitle + 1;
  const storeFontSize = isLandscape ? 18 : 16.5;
  const metaFontSize = scale.bodyMeta + 1;
  const kpiLabelSize = scale.cardLabel + 0.5;
  const kpiValueSize = scale.cardValue + 1;
  const thFontSize = isLandscape ? 18 : 14.8;
  const tdKhmerSize = isLandscape ? 17.5 : 14.4;
  const tdMonoSize = isLandscape ? 17 : 14;
  const totalLabelSize = isLandscape ? 18 : 15;
  const totalNumSize = isLandscape ? 17.5 : 14.4;
  const cellPad = isLandscape ? 11 : 7;

  const colWidths = measureAndFitPayrollColumns(
    probeCtx,
    payload,
    CONTENT_W,
    isLandscape,
    thFontSize,
    tdKhmerSize,
    tdMonoSize,
    totalNumSize,
    cellPad,
    fontSiemreap,
    fontMono
  );

  const totalBase =
    payload.totalBase ?? payload.rows.reduce((sum, r) => sum + r.base_salary, 0);
  const totalAllowancesOt =
    payload.totalAllowancesOt ??
    payload.rows.reduce((sum, r) => sum + r.allowances_ot, 0);

  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({
    orientation,
    unit: 'mm',
    format: 'a4',
    compress: true,
  });
  const pageWidthMm = pdf.internal.pageSize.getWidth();
  const pageHeightMm = pdf.internal.pageSize.getHeight();

  const createCanvas = () => {
    const canvas = document.createElement('canvas');
    canvas.width = PAGE_W;
    canvas.height = PAGE_H;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);
    return { canvas, ctx };
  };

  const drawTableHeader = (ctx: CanvasRenderingContext2D, y: number) => {
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.roundRect(MARGIN, y, CONTENT_W, HEADER_ROW_H, 8);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${thFontSize}px ${fontSiemreap}`;
    ctx.textBaseline = 'middle';

    let cx = MARGIN;
    REPORT_COLUMNS.forEach((col, idx) => {
      const w = colWidths[idx];
      ctx.textAlign = col.align;
      const tx =
        col.align === 'right'
          ? cx + w - cellPad
          : col.align === 'center'
            ? cx + w / 2
            : cx + cellPad;
      ctx.fillText(
        fitTextWithWrapCheck(ctx, col.label, w - cellPad * 1.6),
        tx,
        y + HEADER_ROW_H / 2 + 0.5
      );
      cx += w;
    });

    return y + HEADER_ROW_H;
  };

  const drawPageFooter = (
    ctx: CanvasRenderingContext2D,
    pageNum: number,
    totalPages: number
  ) => {
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(MARGIN, FOOTER_Y - 18);
    ctx.lineTo(PAGE_W - MARGIN, FOOTER_Y - 18);
    ctx.stroke();

    ctx.fillStyle = '#475569';
    ctx.font = `500 13.5px ${fontSiemreap}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(
      `${payload.storeName || 'VK STORE PHNOM PENH'} · របាយការណ៍ប្រាក់បៀវត្សរ៍ ${payload.monthYear}`,
      MARGIN,
      FOOTER_Y
    );

    ctx.textAlign = 'right';
    ctx.font = `600 13px ${fontMono}`;
    ctx.fillText(`Page ${pageNum} / ${totalPages}`, PAGE_W - MARGIN, FOOTER_Y);
  };

  const drawSignatures = (ctx: CanvasRenderingContext2D, startY: number) => {
    const gap = 24;
    const boxW = (CONTENT_W - gap * 2) / 3;
    const labels = [
      { title: 'រៀបចំដោយ (Prepared By)', role: 'ធនធានមនុស្ស / HR Admin' },
      { title: 'ត្រួតពិនិត្យដោយ (Verified By)', role: 'គណនេយ្យ / Accounting' },
      { title: 'អនុម័តដោយ (Approved By)', role: 'នាយកគ្រប់គ្រង / Management' },
    ];

    labels.forEach((sig, i) => {
      const sx = MARGIN + i * (boxW + gap);
      ctx.fillStyle = '#F8FAFC';
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(sx, startY, boxW, 138, 12);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#0F172A';
      ctx.font = `700 ${isLandscape ? 15 : 13.5}px ${fontSiemreap}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(sig.title, sx + boxW / 2, startY + 16);

      ctx.strokeStyle = '#CBD5E1';
      ctx.beginPath();
      ctx.moveTo(sx + 28, startY + 94);
      ctx.lineTo(sx + boxW - 28, startY + 94);
      ctx.stroke();

      ctx.fillStyle = '#475569';
      ctx.font = `500 ${isLandscape ? 14 : 12.5}px ${fontSiemreap}`;
      ctx.fillText(sig.role, sx + boxW / 2, startY + 104);
    });
  };

  const FIRST_PAGE_START_Y = MARGIN + 292;
  const NEXT_PAGE_START_Y = MARGIN + 68;
  const SIGNATURE_BLOCK_H = 162;
  const GRAND_TOTAL_RESERVE_H = 64;
  const TABLE_BOTTOM_LIMIT = FOOTER_Y - 34;

  const firstPageRowsCapacity = Math.max(
    4,
    Math.floor(
      (TABLE_BOTTOM_LIMIT - FIRST_PAGE_START_Y - HEADER_ROW_H - GRAND_TOTAL_RESERVE_H) /
        DATA_ROW_H
    )
  );
  const nextPageRowsCapacity = Math.max(
    6,
    Math.floor(
      (TABLE_BOTTOM_LIMIT - NEXT_PAGE_START_Y - HEADER_ROW_H - GRAND_TOTAL_RESERVE_H) /
        DATA_ROW_H
    )
  );

  const chunks: AccountingPayrollReportRow[][] = [];
  if (payload.rows.length === 0) {
    chunks.push([]);
  } else {
    chunks.push(payload.rows.slice(0, firstPageRowsCapacity));
    let offset = firstPageRowsCapacity;
    while (offset < payload.rows.length) {
      chunks.push(payload.rows.slice(offset, offset + nextPageRowsCapacity));
      offset += nextPageRowsCapacity;
    }
  }

  const lastChunk = chunks[chunks.length - 1];
  const lastTableStartY = chunks.length === 1 ? FIRST_PAGE_START_Y : NEXT_PAGE_START_Y;
  const lastPageUsedBottom =
    lastTableStartY + HEADER_ROW_H + lastChunk.length * DATA_ROW_H + 58;
  const needsExtraSignaturePage =
    lastPageUsedBottom + SIGNATURE_BLOCK_H > TABLE_BOTTOM_LIMIT;
  const totalPages = chunks.length + (needsExtraSignaturePage ? 1 : 0);

  const nowStr = formatDateTime12h(new Date());
  const monthDays = payload.daysInMonth || getDaysInMonth(payload.monthYear);

  let runningRowNumber = 0;

  const pageDataUrls: string[] = [];

  chunks.forEach((rows, pageIdx) => {
    const pageNum = pageIdx + 1;
    if (pageIdx > 0) pdf.addPage(undefined, orientation);
    const { canvas, ctx } = createCanvas();

    if (pageIdx === 0) {
      // Top Official Masthead
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.roundRect(MARGIN, MARGIN, CONTENT_W, 148, 16);
      ctx.fill();

      // Store / Company Name
      ctx.fillStyle = '#CBD5E1';
      ctx.font = `600 ${storeFontSize}px ${fontSiemreap}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(
        payload.storeName || 'VK STORE PHNOM PENH',
        MARGIN + 28,
        MARGIN + 20
      );

      // Official Report Title in Khmer OS Muol Light
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `400 ${titleFontSize}px ${fontMoul}`;
      ctx.fillText(
        `របាយការណ៍ប្រាក់បៀវត្សរ៍ ${payload.monthYear}`,
        MARGIN + 28,
        MARGIN + 50
      );

      // Month / Year & Metadata in Khmer OS Siemreap
      ctx.fillStyle = '#E2E8F0';
      ctx.font = `500 ${metaFontSize}px ${fontSiemreap}`;
      ctx.fillText(
        `ខែ-ឆ្នាំបើកប្រាក់ខែ៖ ${payload.monthYear} (${monthDays} ថ្ងៃ)  ·  រៀបចំដោយ៖ ${payload.generatedBy}  ·  ${nowStr}`,
        MARGIN + 28,
        MARGIN + 106
      );

      // Status Pill top right
      const statusText = payload.isPeriodClosed
        ? 'បិទបញ្ជីរួច (Finalized)'
        : 'សេចក្តីព្រាង (Draft)';
      const badgeW = isLandscape ? 236 : 210;
      ctx.fillStyle = payload.isPeriodClosed ? '#065F46' : '#92400E';
      ctx.beginPath();
      ctx.roundRect(MARGIN + CONTENT_W - badgeW - 24, MARGIN + 22, badgeW, 38, 10);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 ${isLandscape ? 14 : 13}px ${fontSiemreap}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(statusText, MARGIN + CONTENT_W - badgeW / 2 - 24, MARGIN + 41);

      // 4-Card KPI Strip
      const kpiY = MARGIN + 168;
      const kpiGap = 16;
      const kpiW = (CONTENT_W - kpiGap * 3) / 4;
      const kpis = [
        {
          label: 'បុគ្គលិកសរុប',
          value: `${payload.rows.length} នាក់`,
          color: '#0F172A',
        },
        {
          label: 'ប្រាក់ខែសរុប (Gross Salary)',
          value: formatMoney(payload.totalGross),
          color: '#1E293B',
        },
        {
          label: 'ការកាត់ប្រាក់សរុប',
          value: `- ${formatMoney(payload.totalDeductions)}`,
          color: '#DC2626',
        },
        {
          label: 'សរុបសុទ្ធត្រូវបើក (Net Payable)',
          value: formatMoney(payload.totalNet),
          color: '#059669',
        },
      ];

      kpis.forEach((k, i) => {
        const kx = MARGIN + i * (kpiW + kpiGap);
        ctx.fillStyle = '#F8FAFC';
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(kx, kpiY, kpiW, 106, 14);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#475569';
        ctx.font = `600 ${kpiLabelSize}px ${fontSiemreap}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(fitTextWithWrapCheck(ctx, k.label, kpiW - 28), kx + 16, kpiY + 18);

        ctx.fillStyle = k.color;
        ctx.font = `700 ${kpiValueSize}px ${fontMono}`;
        ctx.fillText(fitTextWithWrapCheck(ctx, k.value, kpiW - 28), kx + 16, kpiY + 54);
      });
    } else {
      ctx.fillStyle = '#0F172A';
      ctx.font = `400 ${nextPageTitleSize}px ${fontMoul}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(
        `${payload.storeName || 'VK STORE PHNOM PENH'} — របាយការណ៍ប្រាក់បៀវត្សរ៍ ${payload.monthYear}`,
        MARGIN,
        MARGIN
      );
    }

    const tableStartY = pageIdx === 0 ? FIRST_PAGE_START_Y : NEXT_PAGE_START_Y;
    let cy = drawTableHeader(ctx, tableStartY);

    rows.forEach((r, idx) => {
      runningRowNumber += 1;
      if (idx % 2 === 1) {
        ctx.fillStyle = '#F8FAFC';
        ctx.fillRect(MARGIN, cy, CONTENT_W, DATA_ROW_H);
      }

      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(MARGIN, cy + DATA_ROW_H);
      ctx.lineTo(MARGIN + CONTENT_W, cy + DATA_ROW_H);
      ctx.stroke();

      const midY = cy + DATA_ROW_H / 2 + 0.5;
      ctx.textBaseline = 'middle';

      let cx = MARGIN;

      // 0: No.
      ctx.fillStyle = '#475569';
      ctx.font = `600 ${tdMonoSize}px ${fontMono}`;
      ctx.textAlign = 'center';
      ctx.fillText(String(runningRowNumber), cx + colWidths[0] / 2, midY);
      cx += colWidths[0];

      // 1: Employee ID
      ctx.fillStyle = '#4338CA';
      ctx.font = `700 ${tdMonoSize}px ${fontMono}`;
      ctx.textAlign = 'left';
      ctx.fillText(
        fitTextWithWrapCheck(ctx, r.emp_id, colWidths[1] - cellPad * 1.4),
        cx + cellPad,
        midY
      );
      cx += colWidths[1];

      // 2: Employee Name
      ctx.fillStyle = '#0F172A';
      ctx.font = `600 ${tdKhmerSize}px ${fontSiemreap}`;
      ctx.fillText(
        fitTextWithWrapCheck(ctx, r.emp_name, colWidths[2] - cellPad * 1.4),
        cx + cellPad,
        midY
      );
      cx += colWidths[2];

      // 3: Position / Role
      ctx.fillStyle = '#334155';
      ctx.font = `500 ${tdKhmerSize}px ${fontSiemreap}`;
      ctx.fillText(
        fitTextWithWrapCheck(
          ctx,
          r.position || r.department || '—',
          colWidths[3] - cellPad * 1.4
        ),
        cx + cellPad,
        midY
      );
      cx += colWidths[3];

      // 4: Days Worked
      const rowMonthDays = r.days_in_month || monthDays;
      ctx.fillStyle = '#0F172A';
      ctx.font = `600 ${tdMonoSize}px ${fontMono}`;
      ctx.textAlign = 'center';
      ctx.fillText(`${r.days_worked}/${rowMonthDays}`, cx + colWidths[4] / 2, midY);
      cx += colWidths[4];

      // 5: Base Salary
      ctx.fillStyle = '#1E293B';
      ctx.font = `500 ${tdMonoSize}px ${fontMono}`;
      ctx.textAlign = 'right';
      ctx.fillText(
        fitTextWithWrapCheck(ctx, formatMoney(r.base_salary), colWidths[5] - cellPad * 1.4),
        cx + colWidths[5] - cellPad,
        midY
      );
      cx += colWidths[5];

      // 6: Allowances & Additions
      ctx.fillStyle = r.allowances_ot > 0 ? '#047857' : '#64748B';
      ctx.font = `500 ${tdMonoSize}px ${fontMono}`;
      ctx.fillText(
        fitTextWithWrapCheck(
          ctx,
          r.allowances_ot > 0 ? `+${formatMoney(r.allowances_ot)}` : formatMoney(0),
          colWidths[6] - cellPad * 1.4
        ),
        cx + colWidths[6] - cellPad,
        midY
      );
      cx += colWidths[6];

      // 7: Deductions
      ctx.fillStyle = r.deductions_total > 0 ? '#B91C1C' : '#64748B';
      ctx.font = `500 ${tdMonoSize}px ${fontMono}`;
      ctx.fillText(
        fitTextWithWrapCheck(
          ctx,
          r.deductions_total > 0 ? `-${formatMoney(r.deductions_total)}` : formatMoney(0),
          colWidths[7] - cellPad * 1.4
        ),
        cx + colWidths[7] - cellPad,
        midY
      );
      cx += colWidths[7];

      // 8: Gross Salary
      ctx.fillStyle = '#0F172A';
      ctx.font = `600 ${tdMonoSize}px ${fontMono}`;
      ctx.fillText(
        fitTextWithWrapCheck(ctx, formatMoney(r.gross_salary), colWidths[8] - cellPad * 1.4),
        cx + colWidths[8] - cellPad,
        midY
      );
      cx += colWidths[8];

      // 9: Net Salary
      ctx.fillStyle = '#059669';
      ctx.font = `700 ${tdMonoSize + 0.5}px ${fontMono}`;
      ctx.fillText(
        fitTextWithWrapCheck(ctx, formatMoney(r.net_salary), colWidths[9] - cellPad * 1.4),
        cx + colWidths[9] - cellPad,
        midY
      );

      cy += DATA_ROW_H;
    });

    // Grand Total Row on the final data chunk
    if (pageIdx === chunks.length - 1) {
      ctx.fillStyle = '#ECFDF5';
      ctx.fillRect(MARGIN, cy, CONTENT_W, 56);
      ctx.strokeStyle = '#6EE7B7';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(MARGIN, cy, CONTENT_W, 56);

      const midY = cy + 28;
      ctx.textBaseline = 'middle';

      const labelSpanW = colWidths.slice(0, 5).reduce((s, w) => s + w, 0);
      ctx.fillStyle = '#065F46';
      ctx.font = `700 ${totalLabelSize}px ${fontSiemreap}`;
      ctx.textAlign = 'left';
      ctx.fillText(
        fitTextWithWrapCheck(
          ctx,
          `សរុបរួម (${payload.rows.length} នាក់)`,
          labelSpanW - 14
        ),
        MARGIN + cellPad,
        midY
      );

      let tx = MARGIN + labelSpanW;
      ctx.textAlign = 'right';
      ctx.font = `700 ${totalNumSize}px ${fontMono}`;

      // Total Base
      ctx.fillStyle = '#0F172A';
      ctx.fillText(
        fitTextWithWrapCheck(ctx, formatMoney(totalBase), colWidths[5] - cellPad * 1.4),
        tx + colWidths[5] - cellPad,
        midY
      );
      tx += colWidths[5];

      // Total Allowances/OT
      ctx.fillStyle = '#047857';
      ctx.fillText(
        fitTextWithWrapCheck(
          ctx,
          `+${formatMoney(totalAllowancesOt)}`,
          colWidths[6] - cellPad * 1.4
        ),
        tx + colWidths[6] - cellPad,
        midY
      );
      tx += colWidths[6];

      // Total Deductions
      ctx.fillStyle = '#B91C1C';
      ctx.fillText(
        fitTextWithWrapCheck(
          ctx,
          `-${formatMoney(payload.totalDeductions)}`,
          colWidths[7] - cellPad * 1.4
        ),
        tx + colWidths[7] - cellPad,
        midY
      );
      tx += colWidths[7];

      // Total Gross
      ctx.fillStyle = '#0F172A';
      ctx.fillText(
        fitTextWithWrapCheck(
          ctx,
          formatMoney(payload.totalGross),
          colWidths[8] - cellPad * 1.4
        ),
        tx + colWidths[8] - cellPad,
        midY
      );
      tx += colWidths[8];

      // Grand Total Net Payable
      ctx.fillStyle = '#065F46';
      ctx.font = `700 ${totalNumSize + 1}px ${fontMono}`;
      ctx.fillText(
        fitTextWithWrapCheck(ctx, formatMoney(payload.totalNet), colWidths[9] - cellPad * 1.4),
        tx + colWidths[9] - cellPad,
        midY
      );

      cy += 74;

      if (!needsExtraSignaturePage) {
        drawSignatures(ctx, cy);
      }
    }

    drawPageFooter(ctx, pageNum, totalPages);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.94);
    pageDataUrls.push(dataUrl);
    pdf.addImage(dataUrl, 'JPEG', 0, 0, pageWidthMm, pageHeightMm);
  });

  if (needsExtraSignaturePage) {
    pdf.addPage(undefined, orientation);
    const { canvas, ctx } = createCanvas();
    ctx.fillStyle = '#0F172A';
    ctx.font = `400 ${nextPageTitleSize}px ${fontMoul}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(
      `ការបញ្ជាក់ និងហត្ថលេខាអនុម័ត — របាយការណ៍ប្រាក់បៀវត្សរ៍ ${payload.monthYear}`,
      MARGIN,
      MARGIN
    );
    drawSignatures(ctx, MARGIN + 56);
    drawPageFooter(ctx, totalPages, totalPages);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.94);
    pageDataUrls.push(dataUrl);
    pdf.addImage(dataUrl, 'JPEG', 0, 0, pageWidthMm, pageHeightMm);
  }

  const filename = `Payroll-Report-${payload.monthYear}.pdf`;
  return {
    pageDataUrls,
    pdf,
    blob: pdf.output('blob'),
    filename,
    orientation,
  };
}

export async function generateBrowserAccountingPayrollPdfBlob(
  payload: AccountingPayrollPdfPayload
): Promise<{
  pageDataUrls: string[];
  blob: Blob;
  filename: string;
  orientation: 'portrait' | 'landscape';
}> {
  const rendered = await renderAccountingPayrollPdf(payload);
  return {
    pageDataUrls: rendered.pageDataUrls,
    blob: rendered.blob,
    filename: rendered.filename,
    orientation: rendered.orientation,
  };
}

export async function downloadAccountingPayrollPdf(
  payload: AccountingPayrollPdfPayload
): Promise<AccountingPayrollPdfResult> {
  const rendered = await renderAccountingPayrollPdf(payload);
  const saveResult = await saveBlobWithPicker(rendered.blob, {
    suggestedName: rendered.filename,
    description: 'PDF Document (*.pdf)',
    mimeType: 'application/pdf',
    extensions: ['.pdf'],
  });

  return {
    ...saveResult,
    orientation: rendered.orientation,
  };
}
