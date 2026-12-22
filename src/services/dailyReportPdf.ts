import type { jsPDF } from 'jspdf';
import type {
  ExecutiveAttendanceRow,
  ExecutiveDailyReportData,
  ExecutiveRowStatusKey,
} from './dailyReport.ts';
import {
  distributeWeightedWidths,
  fitPdfText,
  getPdfFontScale,
  getPdfPageSpec,
  PDF_FONTS,
  preloadPdfFonts,
  type PdfOrientation,
} from '../utils/pdfConfig.ts';

export interface CanvasSurface {
  ctx: CanvasRenderingContext2D;
  toJpegDataUrl: (quality?: number) => string;
}

export type CanvasSurfaceFactory = (width: number, height: number) => CanvasSurface;

export interface ExecutivePdfRenderOptions {
  orientation?: PdfOrientation;
  fontFamilyHeading?: string;
  fontFamilyKhmer?: string;
  fontFamilyMono?: string;
}

export interface RenderedExecutivePdfResult {
  pageDataUrls: string[];
  pdf: jsPDF;
  filename: string;
  orientation: PdfOrientation;
}

function drawStatusIndicator(
  ctx: CanvasRenderingContext2D,
  x: number,
  cy: number,
  width: number,
  row: ExecutiveAttendanceRow,
  fontKhmer: string,
  badgeFontSize: number
) {
  const palette: Record<
    ExecutiveRowStatusKey,
    { bg: string; border: string; fg: string; dot: string }
  > = {
    Present: {
      bg: '#ECFDF5',
      border: '#A7F3D0',
      fg: '#047857',
      dot: '#059669',
    },
    Late: {
      bg: '#FFFBEB',
      border: '#FDE68A',
      fg: '#B45309',
      dot: '#D97706',
    },
    OnLeave: {
      bg: '#EEF2FF',
      border: '#C7D2FE',
      fg: '#4338CA',
      dot: '#4F46E5',
    },
    DayOff: {
      bg: '#F0F9FF',
      border: '#BAE6FD',
      fg: '#0369A1',
      dot: '#0284C7',
    },
    Absent: {
      bg: '#FEF2F2',
      border: '#FECACA',
      fg: '#B91C1C',
      dot: '#DC2626',
    },
  };

  const style = palette[row.statusKey] || palette.Absent;
  const pillH = 28;
  const pillW = Math.min(width - 10, 178);
  const pillY = cy - pillH / 2;

  ctx.fillStyle = style.bg;
  ctx.strokeStyle = style.border;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x, pillY, pillW, pillH, 6);
  ctx.fill();
  ctx.stroke();

  const iconX = x + 12;
  ctx.fillStyle = style.dot;
  ctx.beginPath();
  ctx.arc(iconX, cy, 4, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = style.fg;
  ctx.font = `700 ${badgeFontSize}px ${fontKhmer}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(fitPdfText(ctx, row.statusLabel, pillW - 28), x + 23, cy + 0.5);
}

/**
 * Renders multi-page Executive A4 PDF pages on any Canvas2D backend (Browser Canvas or @napi-rs/canvas)
 * in either Portrait or Landscape orientation with enlarged readable typography.
 */
export async function renderExecutiveDailyPdfPages(
  data: ExecutiveDailyReportData,
  createSurface: CanvasSurfaceFactory,
  options: ExecutivePdfRenderOptions = {}
): Promise<RenderedExecutivePdfResult> {
  const orientation: PdfOrientation = options.orientation || 'portrait';
  const spec = getPdfPageSpec(orientation, orientation === 'landscape' ? 54 : 56);
  const scale = getPdfFontScale(orientation);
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

  const firstPageTableTop = orientation === 'landscape' ? 404 : 426;
  const nextPageTableTop = 166;

  const firstPageRowsCap = Math.max(
    1,
    Math.floor((FOOTER_Y - 34 - (firstPageTableTop + HEADER_ROW_H)) / DATA_ROW_H)
  );
  const nextPageRowsCap = Math.max(
    1,
    Math.floor((FOOTER_Y - 34 - (nextPageTableTop + HEADER_ROW_H)) / DATA_ROW_H)
  );

  const pages: ExecutiveAttendanceRow[][] = [];
  if (data.rows.length === 0) {
    pages.push([]);
  } else {
    pages.push(data.rows.slice(0, firstPageRowsCap));
    let offset = firstPageRowsCap;
    while (offset < data.rows.length) {
      pages.push(data.rows.slice(offset, offset + nextPageRowsCap));
      offset += nextPageRowsCap;
    }
  }

  const totalPages = pages.length;
  const colWeights = [0.45, 1.05, 2.25, 1.85, 1.3, 1.3, 1.15, 1.85];
  const colWidths = distributeWeightedWidths(CONTENT_W - 12, colWeights);
  const cols = [
    { label: '#', width: colWidths[0] },
    { label: 'កូដ', width: colWidths[1] },
    { label: 'ឈ្មោះបុគ្គលិក', width: colWidths[2] },
    { label: 'នាយកដ្ឋាន', width: colWidths[3] },
    { label: 'ម៉ោងចូល', width: colWidths[4] },
    { label: 'ម៉ោងចេញ', width: colWidths[5] },
    { label: 'ម៉ោងការងារ', width: colWidths[6] },
    { label: 'ស្ថានភាព', width: colWidths[7] },
  ];

  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ orientation, unit: 'pt', format: 'a4' });
  const surface = createSurface(PAGE_W, PAGE_H);
  const { ctx } = surface;
  const pageDataUrls: string[] = [];

  let globalRowIndex = 0;

  pages.forEach((pageRows, pageIndex) => {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);

    // Executive top bar accent
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(0, 0, PAGE_W, 10);
    ctx.fillStyle = '#059669';
    ctx.fillRect(0, 0, Math.round(PAGE_W * 0.26), 10);

    // Header masthead
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#0F172A';
    ctx.font = `400 ${scale.reportTitle}px ${fontHeading}`;
    ctx.fillText(fitPdfText(ctx, data.storeName, CONTENT_W * 0.62), MARGIN, 42);

    ctx.fillStyle = '#334155';
    ctx.font = `600 ${scale.subtitle}px ${fontKhmer}`;
    ctx.fillText(
      'របាយការណ៍វត្តមានបុគ្គលិកប្រចាំថ្ងៃ · Executive Attendance Report',
      MARGIN,
      86
    );

    // Right-aligned date & time metadata
    ctx.textAlign = 'right';
    ctx.fillStyle = '#0F172A';
    ctx.font = `700 ${scale.sectionHeading}px ${fontKhmer}`;
    ctx.fillText(fitPdfText(ctx, data.khmerDateLabel, CONTENT_W * 0.36), PAGE_W - MARGIN, 46);

    ctx.fillStyle = '#64748B';
    ctx.font = `500 ${scale.bodyMeta}px ${fontMono}`;
    ctx.fillText(
      `${data.dateStr}  |  ${data.reportTimeStr} GMT+7`,
      PAGE_W - MARGIN,
      82
    );
    ctx.textAlign = 'left';

    // Hairline divider
    ctx.fillStyle = '#E2E8F0';
    ctx.fillRect(MARGIN, 134, CONTENT_W, 1.5);

    let tableTop = nextPageTableTop;

    if (pageIndex === 0) {
      // 4-Column Executive KPI Strip
      const cardGap = 16;
      const cardW = (CONTENT_W - cardGap * 3) / 4;
      const cardY = 152;
      const cardH = 124;

      const kpis = [
        {
          label: 'បុគ្គលិកសកម្មសរុប',
          value: String(data.summary.activeStaff),
          sub: 'នាក់ក្នុងបញ្ជីសកម្ម',
          color: '#0F172A',
        },
        {
          label: 'មកធ្វើការសរុប',
          value: `${data.summary.checkedIn} (${data.summary.attendanceRate}%)`,
          sub: `ទាន់ម៉ោង ${data.summary.onTime} · ចេញ ${data.summary.checkedOut}`,
          color: '#059669',
        },
        {
          label: 'Day Off / សុំច្បាប់',
          value: `${data.summary.dayOff} / ${data.summary.onLeave}`,
          sub: `Day Off ${data.summary.dayOff} · ច្បាប់ ${data.summary.onLeave} នាក់`,
          color: '#0284C7',
        },
        {
          label: 'យឺត / អវត្តមាន',
          value: `${data.summary.late} / ${data.summary.absent}`,
          sub:
            data.summary.absent === 0
              ? `យឺត ${data.summary.late} · វត្តមានពេញលេញ`
              : `យឺត ${data.summary.late} · អវត្តមាន ${data.summary.absent}`,
          color: data.summary.absent > 0 ? '#DC2626' : '#D97706',
        },
      ];

      kpis.forEach((kpi, idx) => {
        const x = MARGIN + idx * (cardW + cardGap);
        ctx.fillStyle = '#F8FAFC';
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(x, cardY, cardW, cardH, 12);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#475569';
        ctx.font = `600 ${scale.cardLabel}px ${fontKhmer}`;
        ctx.textBaseline = 'top';
        ctx.fillText(fitPdfText(ctx, kpi.label, cardW - 32), x + 16, cardY + 16);

        ctx.fillStyle = kpi.color;
        ctx.font = `700 ${orientation === 'landscape' ? 31 : 28}px ${fontMono}`;
        ctx.fillText(fitPdfText(ctx, kpi.value, cardW - 32), x + 16, cardY + 46);

        ctx.fillStyle = '#64748B';
        ctx.font = `500 ${scale.cardSub}px ${fontKhmer}`;
        ctx.fillText(fitPdfText(ctx, kpi.sub, cardW - 32), x + 16, cardY + 90);
      });

      // Row 2: Attendance Composition Bar
      const barBoxY = 292;
      const barBoxH = 92;
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(MARGIN, barBoxY, CONTENT_W, barBoxH, 12);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#0F172A';
      ctx.font = `700 ${scale.sectionHeading}px ${fontKhmer}`;
      ctx.textBaseline = 'top';
      ctx.fillText('សមាមាត្រស្ថានភាពវត្តមានប្រចាំថ្ងៃ', MARGIN + 20, barBoxY + 15);

      const legendItems = [
        { label: `ទាន់ម៉ោង (${data.summary.onTime})`, color: '#059669' },
        { label: `មកយឺត (${data.summary.late})`, color: '#D97706' },
        { label: `Day Off (${data.summary.dayOff})`, color: '#0284C7' },
        { label: `សុំច្បាប់ (${data.summary.onLeave})`, color: '#4F46E5' },
        { label: `អវត្តមាន (${data.summary.absent})`, color: '#DC2626' },
      ];
      ctx.font = `600 ${orientation === 'landscape' ? 14 : 13}px ${fontKhmer}`;
      let legX = PAGE_W - MARGIN - 20;
      for (let i = legendItems.length - 1; i >= 0; i -= 1) {
        const item = legendItems[i];
        const textW = ctx.measureText(item.label).width;
        ctx.fillStyle = '#334155';
        ctx.textAlign = 'right';
        ctx.fillText(item.label, legX, barBoxY + 17);
        const dotX = legX - textW - 14;
        ctx.fillStyle = item.color;
        ctx.beginPath();
        ctx.roundRect(dotX, barBoxY + 19, 10, 10, 3);
        ctx.fill();
        legX = dotX - 18;
      }
      ctx.textAlign = 'left';

      const trackX = MARGIN + 20;
      const trackY = barBoxY + 54;
      const trackW = CONTENT_W - 40;
      const trackH = 16;

      ctx.fillStyle = '#E2E8F0';
      ctx.beginPath();
      ctx.roundRect(trackX, trackY, trackW, trackH, 8);
      ctx.fill();

      const totalUnits = Math.max(
        1,
        data.summary.onTime +
          data.summary.late +
          data.summary.dayOff +
          data.summary.onLeave +
          data.summary.absent
      );

      const segments = [
        { count: data.summary.onTime, color: '#059669' },
        { count: data.summary.late, color: '#F59E0B' },
        { count: data.summary.dayOff, color: '#0284C7' },
        { count: data.summary.onLeave, color: '#4F46E5' },
        { count: data.summary.absent, color: '#EF4444' },
      ].filter((s) => s.count > 0);

      if (segments.length > 0 && data.rows.length > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(trackX, trackY, trackW, trackH, 8);
        ctx.clip();

        let segX = trackX;
        segments.forEach((seg, idx) => {
          const segW =
            idx === segments.length - 1
              ? trackX + trackW - segX
              : Math.round((seg.count / totalUnits) * trackW);
          ctx.fillStyle = seg.color;
          ctx.fillRect(segX, trackY, Math.max(0, segW), trackH);
          segX += segW;
        });
        ctx.restore();
      }

      tableTop = firstPageTableTop;
    } else {
      tableTop = nextPageTableTop;
    }

    // Table Header Bar
    ctx.fillStyle = '#F1F5F9';
    ctx.fillRect(MARGIN, tableTop, CONTENT_W, HEADER_ROW_H);

    ctx.fillStyle = '#1E293B';
    ctx.font = `700 ${scale.tableHeader}px ${fontKhmer}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';

    let colX = MARGIN + 12;
    cols.forEach((col) => {
      ctx.fillText(fitPdfText(ctx, col.label, col.width - 8), colX, tableTop + HEADER_ROW_H / 2);
      colX += col.width;
    });

    ctx.fillStyle = '#CBD5E1';
    ctx.fillRect(MARGIN, tableTop + HEADER_ROW_H, CONTENT_W, 1.5);

    if (pageRows.length === 0) {
      ctx.fillStyle = '#64748B';
      ctx.font = `500 ${scale.sectionHeading}px ${fontKhmer}`;
      ctx.textAlign = 'center';
      ctx.fillText(
        'មិនមានទិន្នន័យបុគ្គលិក ឬកំណត់ត្រាវត្តមានសម្រាប់ថ្ងៃនេះទេ',
        PAGE_W / 2,
        tableTop + HEADER_ROW_H + 84
      );
      ctx.textAlign = 'left';
    } else {
      pageRows.forEach((row, idx) => {
        globalRowIndex += 1;
        const rowY = tableTop + HEADER_ROW_H + idx * DATA_ROW_H;

        if (idx % 2 === 1) {
          ctx.fillStyle = '#F8FAFC';
          ctx.fillRect(MARGIN, rowY, CONTENT_W, DATA_ROW_H);
        }

        ctx.fillStyle = '#F1F5F9';
        ctx.fillRect(MARGIN, rowY + DATA_ROW_H - 1, CONTENT_W, 1);

        let x = MARGIN + 12;
        const cy = rowY + DATA_ROW_H / 2;
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'left';

        // #
        ctx.fillStyle = '#64748B';
        ctx.font = `600 ${scale.tableBodyMono}px ${fontMono}`;
        ctx.fillText(String(globalRowIndex), x, cy);
        x += cols[0].width;

        // Emp ID
        ctx.fillStyle = '#4F46E5';
        ctx.font = `700 ${scale.tableBodyMono}px ${fontMono}`;
        ctx.fillText(fitPdfText(ctx, row.empId, cols[1].width - 12), x, cy);
        x += cols[1].width;

        // Emp Name
        ctx.fillStyle = '#0F172A';
        ctx.font = `600 ${scale.tableBodyKhmer + 0.5}px ${fontKhmer}`;
        ctx.fillText(fitPdfText(ctx, row.empName, cols[2].width - 14), x, cy);
        x += cols[2].width;

        // Department
        ctx.fillStyle = '#475569';
        ctx.font = `500 ${scale.tableBodyKhmer}px ${fontKhmer}`;
        ctx.fillText(fitPdfText(ctx, row.department, cols[3].width - 14), x, cy);
        x += cols[3].width;

        // Check In
        ctx.fillStyle = row.checkIn === '—' ? '#94A3B8' : '#0F172A';
        ctx.font = `500 ${scale.tableBodyMono}px ${fontMono}`;
        ctx.fillText(fitPdfText(ctx, row.checkIn, cols[4].width - 12), x, cy);
        x += cols[4].width;

        // Check Out
        ctx.fillStyle = row.checkOut === '—' ? '#94A3B8' : '#334155';
        ctx.font = `500 ${scale.tableBodyMono}px ${fontMono}`;
        ctx.fillText(fitPdfText(ctx, row.checkOut, cols[5].width - 12), x, cy);
        x += cols[5].width;

        // Work Hours
        ctx.fillStyle = row.workHours === '—' ? '#94A3B8' : '#0F172A';
        ctx.font = `600 ${scale.tableBodyMono}px ${fontMono}`;
        ctx.fillText(fitPdfText(ctx, row.workHours, cols[6].width - 12), x, cy);
        x += cols[6].width;

        // Status Pill Badge
        drawStatusIndicator(ctx, x, cy, cols[7].width, row, fontKhmer, scale.tableBadge);
      });
    }

    // Footer
    ctx.fillStyle = '#E2E8F0';
    ctx.fillRect(MARGIN, FOOTER_Y - 18, CONTENT_W, 1);

    ctx.fillStyle = '#64748B';
    ctx.font = `500 ${scale.footer}px ${fontKhmer}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(
      'ប្រព័ន្ធគ្រប់គ្រងវត្តមាន និងធនធានមនុស្ស · របាយការណ៍ប្រចាំថ្ងៃ Telegram',
      MARGIN,
      FOOTER_Y + 4
    );

    ctx.textAlign = 'right';
    ctx.font = `600 ${scale.footer}px ${fontMono}`;
    ctx.fillText(`Page ${pageIndex + 1} / ${totalPages}`, PAGE_W - MARGIN, FOOTER_Y + 4);
    ctx.textAlign = 'left';

    const imgData = surface.toJpegDataUrl(0.92);
    pageDataUrls.push(imgData);

    if (pageIndex > 0) {
      pdf.addPage(undefined, orientation);
    }
    pdf.addImage(imgData, 'JPEG', 0, 0, spec.ptWidth, spec.ptHeight);
  });

  return {
    pageDataUrls,
    pdf,
    filename: `Daily-Attendance-${data.dateStr}.pdf`,
    orientation,
  };
}

/**
 * Browser-side helper: renders Executive Daily PDF pages + returns Blob & preview Data URLs.
 */
export async function generateBrowserExecutiveDailyPdf(
  data: ExecutiveDailyReportData,
  orientation: PdfOrientation = 'portrait'
): Promise<{
  pageDataUrls: string[];
  blob: Blob;
  filename: string;
  pdf: jsPDF;
  orientation: PdfOrientation;
}> {
  await preloadPdfFonts();

  const surfaceFactory: CanvasSurfaceFactory = (width, height) => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable');
    }
    return {
      ctx,
      toJpegDataUrl: (quality = 0.92) => canvas.toDataURL('image/jpeg', quality),
    };
  };

  const rendered = await renderExecutiveDailyPdfPages(data, surfaceFactory, {
    orientation,
    fontFamilyHeading: PDF_FONTS.heading,
    fontFamilyKhmer: PDF_FONTS.khmer,
    fontFamilyMono: PDF_FONTS.mono,
  });

  const blob = rendered.pdf.output('blob');
  return {
    pageDataUrls: rendered.pageDataUrls,
    blob,
    filename: rendered.filename,
    pdf: rendered.pdf,
    orientation: rendered.orientation,
  };
}
