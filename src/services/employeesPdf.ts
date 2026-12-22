import type { jsPDF } from 'jspdf';
import type { CompanyShiftConfig, Employee, EmployeeWeeklySchedule } from '../types/index.ts';
import type { CanvasSurfaceFactory } from './dailyReportPdf.ts';
import { formatShiftModeSummary, resolveEmployeeShiftMode } from './shifts.ts';
import {
  distributeWeightedWidths,
  fitPdfText,
  getPdfFontScale,
  getPdfPageSpec,
  PDF_FONTS,
  preloadPdfFonts,
  savePdfWithDialog,
  type PdfOrientation,
} from '../utils/pdfConfig.ts';

export interface EmployeesPdfPayload {
  storeName: string;
  generatedBy: string;
  deptFilterLabel: string;
  statusFilterLabel: string;
  shiftConfig: CompanyShiftConfig;
  weeklySchedules?: Record<string, EmployeeWeeklySchedule>;
  employees: Employee[];
}

export interface EmployeesPdfRenderOptions {
  orientation?: PdfOrientation;
  fontFamilyHeading?: string;
  fontFamilyKhmer?: string;
  fontFamilyMono?: string;
}

export interface RenderedEmployeesPdfResult {
  pageDataUrls: string[];
  pdf: jsPDF;
  filename: string;
  orientation: PdfOrientation;
}

function formatKhr(amount: number): string {
  return `${Math.round(Number(amount) || 0).toLocaleString('en-US')} ៛`;
}

export async function renderEmployeesPdfPages(
  payload: EmployeesPdfPayload,
  createSurface: CanvasSurfaceFactory,
  options: EmployeesPdfRenderOptions = {}
): Promise<RenderedEmployeesPdfResult> {
  const orientation: PdfOrientation = options.orientation || 'landscape';
  const spec = getPdfPageSpec(orientation, orientation === 'landscape' ? 54 : 46);
  const scale = getPdfFontScale(orientation);
  const isLandscape = orientation === 'landscape';

  const PAGE_W = spec.canvasWidth;
  const PAGE_H = spec.canvasHeight;
  const MARGIN = spec.margin;
  const CONTENT_W = spec.contentWidth;
  const HEADER_ROW_H = scale.headerRowH;
  const DATA_ROW_H = scale.dataRowH;
  const FOOTER_Y = spec.footerY;

  const fontHeading = options.fontFamilyHeading || PDF_FONTS.heading;
  const fontKhmer = options.fontFamilyKhmer || PDF_FONTS.khmer;
  const fontMono = options.fontFamilyMono || PDF_FONTS.mono;

  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({
    orientation,
    unit: 'mm',
    format: 'a4',
    compress: true,
  });
  const pageWidthMm = pdf.internal.pageSize.getWidth();
  const pageHeightMm = pdf.internal.pageSize.getHeight();

  // Proportional column widths automatically fit both Portrait (1148px) and Landscape (1646px)
  const colWeights = [0.48, 0.9, 1.85, 0.6, 1.15, 1.48, 1.32, 1.38, 0.72, 1.3, 0.82];
  const colWidths = distributeWeightedWidths(CONTENT_W, colWeights);
  const cellPad = scale.cellPad;

  const headers: Array<{ text: string; align: CanvasTextAlign }> = [
    { text: 'ល.រ', align: 'center' },
    { text: 'កូដ', align: 'left' },
    { text: 'ឈ្មោះបុគ្គលិក', align: 'left' },
    { text: 'ភេទ', align: 'center' },
    { text: 'លេខទូរស័ព្ទ', align: 'left' },
    { text: 'នាយកដ្ឋាន', align: 'left' },
    { text: 'មុខតំណែង', align: 'left' },
    { text: 'វេនធ្វើការ', align: 'left' },
    { text: 'សិទ្ធិ', align: 'center' },
    { text: 'ប្រាក់ខែមូលដ្ឋាន', align: 'right' },
    { text: 'ស្ថានភាព', align: 'center' },
  ];

  const drawTableHeader = (ctx: CanvasRenderingContext2D, y: number): number => {
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.roundRect(MARGIN, y, CONTENT_W, HEADER_ROW_H, 8);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${isLandscape ? scale.tableHeader : 12.5}px ${fontKhmer}`;
    ctx.textBaseline = 'middle';

    let cx = MARGIN;
    headers.forEach((h, idx) => {
      const w = colWidths[idx];
      ctx.textAlign = h.align;
      const tx =
        h.align === 'right'
          ? cx + w - cellPad
          : h.align === 'center'
            ? cx + w / 2
            : cx + cellPad;
      ctx.fillText(
        fitPdfText(ctx, h.text, w - cellPad * 1.6),
        tx,
        y + HEADER_ROW_H / 2 + 0.5
      );
      cx += w;
    });

    return y + HEADER_ROW_H;
  };

  const drawPageFooter = (ctx: CanvasRenderingContext2D, pageNum: number, totalPages: number) => {
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(MARGIN, FOOTER_Y - 18);
    ctx.lineTo(PAGE_W - MARGIN, FOOTER_Y - 18);
    ctx.stroke();

    ctx.fillStyle = '#64748B';
    ctx.font = `500 ${scale.footer}px ${fontKhmer}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(
      `បង្កើតដោយ៖ ${payload.generatedBy} · ${payload.storeName}`,
      MARGIN,
      FOOTER_Y
    );

    ctx.textAlign = 'right';
    ctx.font = `600 ${scale.footer}px ${fontMono}`;
    ctx.fillText(`ទំព័រ ${pageNum} / ${totalPages}`, PAGE_W - MARGIN, FOOTER_Y);
  };

  const totalCount = payload.employees.length;
  const activeCount = payload.employees.filter((e) => e.status === 'Active').length;
  const inactiveCount = totalCount - activeCount;
  const totalBaseSalaryKhr = payload.employees
    .filter((e) => e.status === 'Active')
    .reduce((acc, e) => acc + (Number(e.base_salary) || 0), 0);

  const firstPageTableTopY = 256;
  const laterPageTableTopY = 108;
  const maxRowsFirstPage = Math.max(
    1,
    Math.floor((FOOTER_Y - 56 - (firstPageTableTopY + HEADER_ROW_H)) / DATA_ROW_H)
  );
  const maxRowsLaterPage = Math.max(
    1,
    Math.floor((FOOTER_Y - 56 - (laterPageTableTopY + HEADER_ROW_H)) / DATA_ROW_H)
  );

  const pages: Array<{ rows: Employee[]; startIndex: number }> = [];
  if (payload.employees.length === 0) {
    pages.push({ rows: [], startIndex: 0 });
  } else {
    pages.push({ rows: payload.employees.slice(0, maxRowsFirstPage), startIndex: 0 });
    let cursor = maxRowsFirstPage;
    while (cursor < payload.employees.length) {
      pages.push({
        rows: payload.employees.slice(cursor, cursor + maxRowsLaterPage),
        startIndex: cursor,
      });
      cursor += maxRowsLaterPage;
    }
  }

  const totalPages = pages.length;
  const pageDataUrls: string[] = [];

  pages.forEach((page, pageIdx) => {
    const surface = createSurface(PAGE_W, PAGE_H);
    const { ctx } = surface;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);

    let y = MARGIN;

    if (pageIdx === 0) {
      ctx.fillStyle = '#0F172A';
      ctx.font = `400 ${scale.reportTitle}px ${fontHeading}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText('បញ្ជីរាយនាមបុគ្គលិក (Employee Directory)', MARGIN, y);

      ctx.fillStyle = '#475569';
      ctx.font = `500 ${scale.bodyMeta}px ${fontKhmer}`;
      ctx.fillText(
        fitPdfText(
          ctx,
          `${payload.storeName} · នាយកដ្ឋាន៖ ${payload.deptFilterLabel} · ស្ថានភាព៖ ${payload.statusFilterLabel}`,
          CONTENT_W - 140
        ),
        MARGIN,
        y + 44
      );

      ctx.fillStyle = '#64748B';
      ctx.font = `500 ${scale.bodyMeta - 1}px ${fontMono}`;
      ctx.textAlign = 'right';
      ctx.fillText(new Date().toISOString().slice(0, 10), PAGE_W - MARGIN, y + 8);
      y += 84;

      const cardGap = 16;
      const cardW = (CONTENT_W - cardGap * 2) / 3;
      const cardH = 98;

      const summaryCards = [
        {
          title: 'បុគ្គលិកសរុប (Filtered)',
          value: `${totalCount} នាក់`,
          sub: `សកម្ម ${activeCount} · អសកម្ម ${inactiveCount}`,
          accent: '#4338CA',
          bg: '#EEF2FF',
          border: '#C7D2FE',
        },
        {
          title: 'បុគ្គលិកសកម្ម (Active)',
          value: `${activeCount} នាក់`,
          sub: totalCount > 0 ? `${Math.round((activeCount / totalCount) * 100)}% នៃបញ្ជី` : '0%',
          accent: '#047857',
          bg: '#ECFDF5',
          border: '#A7F3D0',
        },
        {
          title: 'សរុបប្រាក់ខែមូលដ្ឋាន (Active)',
          value: formatKhr(totalBaseSalaryKhr),
          sub: 'គិតជាប្រាក់រៀល (KHR)',
          accent: '#0F172A',
          bg: '#F8FAFC',
          border: '#CBD5E1',
        },
      ];

      summaryCards.forEach((card, idx) => {
        const cx = MARGIN + idx * (cardW + cardGap);
        ctx.fillStyle = card.bg;
        ctx.strokeStyle = card.border;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(cx, y, cardW, cardH, 12);
        ctx.fill();
        ctx.stroke();

        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#475569';
        ctx.font = `600 ${scale.cardLabel}px ${fontKhmer}`;
        ctx.fillText(fitPdfText(ctx, card.title, cardW - 32), cx + 16, y + 14);

        ctx.fillStyle = card.accent;
        ctx.font = `700 ${scale.cardValue}px ${fontMono}`;
        ctx.fillText(fitPdfText(ctx, card.value, cardW - 32), cx + 16, y + 40);

        ctx.fillStyle = '#64748B';
        ctx.font = `500 ${scale.cardSub}px ${fontKhmer}`;
        ctx.fillText(fitPdfText(ctx, card.sub, cardW - 32), cx + 16, y + 72);
      });

      y = firstPageTableTopY;
    } else {
      ctx.fillStyle = '#0F172A';
      ctx.font = `400 ${scale.nextPageTitle}px ${fontHeading}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText('បញ្ជីរាយនាមបុគ្គលិក (ត)', MARGIN, y);
      y = laterPageTableTopY;
    }

    y = drawTableHeader(ctx, y);

    if (page.rows.length === 0) {
      ctx.fillStyle = '#64748B';
      ctx.font = `500 ${scale.sectionHeading}px ${fontKhmer}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('មិនមានទិន្នន័យបុគ្គលិកសម្រាប់តម្រងនេះទេ', PAGE_W / 2, y + 60);
    } else {
      const tdKhmer = isLandscape ? scale.tableBodyKhmer : 12;
      const tdMono = isLandscape ? scale.tableBodyMono : 11.5;

      page.rows.forEach((emp, idx) => {
        const ry = y + idx * DATA_ROW_H;
        const rowNumber = page.startIndex + idx + 1;

        if (idx % 2 === 1) {
          ctx.fillStyle = '#F8FAFC';
          ctx.fillRect(MARGIN, ry, CONTENT_W, DATA_ROW_H);
        }

        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(MARGIN, ry + DATA_ROW_H);
        ctx.lineTo(PAGE_W - MARGIN, ry + DATA_ROW_H);
        ctx.stroke();

        const shiftSummary = formatShiftModeSummary(
          resolveEmployeeShiftMode(emp),
          payload.shiftConfig,
          payload.weeklySchedules?.[emp.emp_id]
        );
        const genderLabel =
          emp.gender === 'Female' ? 'ស្រី' : emp.gender === 'Male' ? 'ប្រុស' : 'ផ្សេងៗ';
        const isActive = emp.status === 'Active';

        const cells: Array<{
          text: string;
          color: string;
          font: string;
          align: CanvasTextAlign;
        }> = [
          {
            text: String(rowNumber),
            color: '#64748B',
            font: `600 ${tdMono}px ${fontMono}`,
            align: 'center',
          },
          {
            text: emp.emp_id || '—',
            color: '#4338CA',
            font: `700 ${tdMono}px ${fontMono}`,
            align: 'left',
          },
          {
            text: emp.name || '—',
            color: '#0F172A',
            font: `600 ${tdKhmer + 0.5}px ${fontKhmer}`,
            align: 'left',
          },
          {
            text: genderLabel,
            color: '#475569',
            font: `500 ${tdKhmer}px ${fontKhmer}`,
            align: 'center',
          },
          {
            text: emp.phone || '—',
            color: '#334155',
            font: `500 ${tdMono}px ${fontMono}`,
            align: 'left',
          },
          {
            text: emp.department || '—',
            color: '#334155',
            font: `500 ${tdKhmer}px ${fontKhmer}`,
            align: 'left',
          },
          {
            text: emp.position || '—',
            color: '#475569',
            font: `500 ${tdKhmer}px ${fontKhmer}`,
            align: 'left',
          },
          {
            text: shiftSummary,
            color: '#475569',
            font: `500 ${Math.max(11, tdMono - 1)}px ${fontMono}`,
            align: 'left',
          },
          {
            text: emp.role || 'Staff',
            color: '#1E293B',
            font: `700 ${tdMono}px ${fontMono}`,
            align: 'center',
          },
          {
            text: formatKhr(emp.base_salary),
            color: '#0F172A',
            font: `700 ${tdMono}px ${fontMono}`,
            align: 'right',
          },
          {
            text: isActive ? 'Active' : 'Inactive',
            color: isActive ? '#047857' : '#BE123C',
            font: `700 ${tdMono}px ${fontMono}`,
            align: 'center',
          },
        ];

        ctx.textBaseline = 'middle';
        let cx = MARGIN;
        cells.forEach((cell, cIdx) => {
          const w = colWidths[cIdx];
          ctx.fillStyle = cell.color;
          ctx.font = cell.font;
          ctx.textAlign = cell.align;
          const tx =
            cell.align === 'right'
              ? cx + w - cellPad
              : cell.align === 'center'
                ? cx + w / 2
                : cx + cellPad;
          const clipped = fitPdfText(ctx, cell.text, w - cellPad * 1.6);
          ctx.fillText(clipped, tx, ry + DATA_ROW_H / 2 + 0.5);
          cx += w;
        });
      });
    }

    drawPageFooter(ctx, pageIdx + 1, totalPages);

    const dataUrl = surface.toJpegDataUrl(0.92);
    pageDataUrls.push(dataUrl);
    if (pageIdx > 0) pdf.addPage(undefined, orientation);
    pdf.addImage(dataUrl, 'JPEG', 0, 0, pageWidthMm, pageHeightMm);
  });

  const dateTag = new Date().toISOString().slice(0, 10);
  const filename = `Employees-Directory-${dateTag}.pdf`;
  return { pageDataUrls, pdf, filename, orientation };
}

function browserCanvasSurfaceFactory(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  return {
    ctx,
    toJpegDataUrl: (quality = 0.92) => canvas.toDataURL('image/jpeg', quality),
  };
}

export async function downloadEmployeesPdfReport(
  payload: EmployeesPdfPayload,
  orientation: PdfOrientation = 'landscape'
): Promise<{ filename: string; cancelled: boolean; orientation: PdfOrientation }> {
  await preloadPdfFonts();
  const rendered = await renderEmployeesPdfPages(payload, browserCanvasSurfaceFactory, {
    orientation,
    fontFamilyHeading: PDF_FONTS.heading,
    fontFamilyKhmer: PDF_FONTS.khmer,
    fontFamilyMono: PDF_FONTS.mono,
  });
  const saveResult = await savePdfWithDialog(rendered.pdf, rendered.filename);
  return {
    filename: saveResult.filename,
    cancelled: saveResult.cancelled,
    orientation: rendered.orientation,
  };
}
