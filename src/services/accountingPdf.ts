import type { jsPDF } from 'jspdf';
import type { AccountingDivisionId, AccountingEntry } from '../types/index.ts';
import type { CanvasSurfaceFactory } from './dailyReportPdf.ts';
import {
  type AccountingDivisionSummary,
  type AccountingPdfPayload,
  evaluateIncomeVerification,
  formatAccountingKhr,
  formatAccountingNativeAmount,
  formatAccountingUsdFromKhr,
} from './accountingReport.ts';
import {
  fitMeasuredColumnWidths,
  fitPdfText,
  getPdfFontScale,
  getPdfPageSpec,
  PDF_FONTS,
  preloadPdfFonts,
  savePdfWithDialog,
  type MeasuredPdfColumnSpec,
  type PdfOrientation,
} from '../utils/pdfConfig.ts';

export type { AccountingDivisionSummary, AccountingPdfPayload };

export interface AccountingPdfRenderOptions {
  orientation?: PdfOrientation;
  fontFamilyHeading?: string;
  fontFamilyKhmer?: string;
  fontFamilyMono?: string;
}

export interface RenderedAccountingPdfResult {
  pageDataUrls: string[];
  pdf: jsPDF;
  filename: string;
  orientation: PdfOrientation;
}

function resolveDiv(entry: AccountingEntry): AccountingDivisionId {
  if (entry.division === 'div2' || entry.division === 'div3') return entry.division;
  return 'div1';
}

export async function renderAccountingPdfPages(
  payload: AccountingPdfPayload,
  createSurface: CanvasSurfaceFactory,
  options: AccountingPdfRenderOptions = {}
): Promise<RenderedAccountingPdfResult> {
  const orientation: PdfOrientation = options.orientation || 'portrait';
  const spec = getPdfPageSpec(orientation, orientation === 'landscape' ? 52 : 48);
  const scale = getPdfFontScale(orientation);
  const isLandscape = orientation === 'landscape';

  const PAGE_W = spec.canvasWidth;
  const PAGE_H = spec.canvasHeight;
  const MARGIN = spec.margin;
  const CONTENT_W = spec.contentWidth;
  const HEADER_ROW_H = isLandscape ? 62 : 54;
  const DATA_ROW_H = isLandscape ? 58 : 50;
  const FOOTER_Y = spec.footerY;
  const cellPad = isLandscape ? 11 : 7;
  const thFontSize = isLandscape ? 18 : 14.8;
  const tdKhmer = isLandscape ? 17.5 : 14.2;
  const tdMono = isLandscape ? 17 : 13.8;

  const fontHeading = options.fontFamilyHeading || PDF_FONTS.heading;
  const fontKhmer = options.fontFamilyKhmer || PDF_FONTS.khmer;
  const fontMono = options.fontFamilyMono || PDF_FONTS.mono;

  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ orientation, unit: 'mm', format: 'a4', compress: true });
  const pageWidthMm = pdf.internal.pageSize.getWidth();
  const pageHeightMm = pdf.internal.pageSize.getHeight();

  const isSingleDivision = Boolean(
    payload.selectedDivision && payload.selectedDivision !== 'all'
  );
  const hasDivBreakdown = !isSingleDivision && payload.divisions.length > 1;
  const amountHeaderText =
    payload.selectedType === 'expense'
      ? 'ចំណាយសរុប'
      : payload.selectedType === 'income'
        ? 'ចំណូលសរុប'
        : 'ចំណូល / ចំណាយ';

  const toKhr = (amount: number, currency: 'KHR' | 'USD') =>
    currency === 'USD'
      ? Math.round((Number(amount) || 0) * payload.exchangeRate)
      : Math.round(Number(amount) || 0);

  const headers: Array<{ text: string; align: CanvasTextAlign }> = [
    { text: 'កូដ', align: 'left' },
    { text: 'ផ្នែក', align: 'left' },
    { text: 'ប្រភេទ', align: 'left' },
    { text: 'កាលបរិច្ឆេទ', align: 'left' },
    { text: 'ប្រភេទ / ចំណាត់ថ្នាក់', align: 'left' },
    { text: amountHeaderText, align: 'right' },
    { text: 'ប្រាក់ជាក់ស្តែង', align: 'right' },
    { text: 'បាញ់ QR (KHR)', align: 'right' },
    { text: 'ផ្ទៀងផ្ទាត់', align: 'left' },
    { text: 'ស្ថានភាព', align: 'center' },
  ];

  // Dynamically measure header + row strings so every column fits its actual text cleanly
  const probeSurface = createSurface(100, 100);
  const probeCtx = probeSurface.ctx;
  const padTotal = cellPad * 2 + 4;
  const measuredWidths = headers.map((h) => {
    probeCtx.font = `700 ${thFontSize}px ${fontKhmer}`;
    return probeCtx.measureText(h.text).width + padTotal;
  });

  payload.entries.slice(0, 200).forEach((entry) => {
    const divId = resolveDiv(entry);
    const khrVal = toKhr(entry.amount, entry.currency);
    const qrKhr =
      entry.type === 'income' ? Math.max(0, Math.round(Number(entry.qr_amount) || 0)) : 0;
    const hasCashBreakdown =
      entry.type === 'income' && (entry.actual_cash_amount != null || qrKhr > 0);
    const cashVal = hasCashBreakdown ? Math.max(0, Number(entry.actual_cash_amount) || 0) : 0;
    const cashKhr = hasCashBreakdown ? toKhr(cashVal, entry.currency) : 0;
    const rowVer =
      entry.type === 'income'
        ? evaluateIncomeVerification({
            totalIncomeKhr: khrVal,
            actualCashKhr: cashKhr,
            qrKhr,
            hasBreakdown: hasCashBreakdown,
          })
        : null;

    const samples = [
      { text: entry.entry_id, font: `700 ${tdMono}px ${fontMono}` },
      { text: payload.divisionLabels[divId] || 'VK', font: `600 ${tdKhmer}px ${fontKhmer}` },
      {
        text: entry.type === 'income' ? '+ ចំណូល' : '- ចំណាយ',
        font: `700 ${tdKhmer}px ${fontKhmer}`,
      },
      { text: entry.date, font: `500 ${tdMono}px ${fontMono}` },
      { text: entry.category || '—', font: `600 ${tdKhmer}px ${fontKhmer}` },
      {
        text:
          entry.currency === 'USD'
            ? `${formatAccountingNativeAmount(entry.amount, entry.currency)} (${formatAccountingKhr(khrVal)})`
            : formatAccountingKhr(khrVal),
        font: `700 ${tdMono}px ${fontMono}`,
      },
      {
        text: hasCashBreakdown ? formatAccountingKhr(cashKhr) : '—',
        font: `600 ${tdMono}px ${fontMono}`,
      },
      {
        text: hasCashBreakdown ? formatAccountingKhr(qrKhr) : '—',
        font: `600 ${tdMono}px ${fontMono}`,
      },
      { text: rowVer ? rowVer.label : '—', font: `700 ${tdKhmer}px ${fontKhmer}` },
      { text: entry.status, font: `600 ${tdMono}px ${fontMono}` },
    ];

    samples.forEach((s, idx) => {
      probeCtx.font = s.font;
      const w = probeCtx.measureText(s.text).width + padTotal;
      if (w > measuredWidths[idx]) measuredWidths[idx] = w;
    });
  });

  const colBounds: Array<{ min: number; max: number; weight: number }> = isLandscape
    ? [
        { min: 92, max: 145, weight: 0.4 },
        { min: 82, max: 140, weight: 0.5 },
        { min: 86, max: 128, weight: 0.4 },
        { min: 112, max: 145, weight: 0.4 },
        { min: 170, max: 320, weight: 1.8 },
        { min: 150, max: 280, weight: 1.4 },
        { min: 132, max: 210, weight: 1.0 },
        { min: 132, max: 210, weight: 1.0 },
        { min: 165, max: 300, weight: 1.6 },
        { min: 88, max: 126, weight: 0.3 },
      ]
    : [
        { min: 68, max: 108, weight: 0.4 },
        { min: 64, max: 105, weight: 0.5 },
        { min: 68, max: 96, weight: 0.4 },
        { min: 86, max: 110, weight: 0.4 },
        { min: 116, max: 210, weight: 1.8 },
        { min: 108, max: 185, weight: 1.4 },
        { min: 96, max: 148, weight: 1.0 },
        { min: 96, max: 148, weight: 1.0 },
        { min: 116, max: 205, weight: 1.6 },
        { min: 68, max: 94, weight: 0.3 },
      ];

  const colSpecs: MeasuredPdfColumnSpec[] = headers.map((_, idx) => ({
    minWidth: colBounds[idx].min,
    maxWidth: colBounds[idx].max,
    measuredWidth: measuredWidths[idx],
    preferredWeight: colBounds[idx].weight,
  }));
  const colWidths = fitMeasuredColumnWidths(CONTENT_W, colSpecs);

  const drawTableHeader = (ctx: CanvasRenderingContext2D, y: number): number => {
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.roundRect(MARGIN, y, CONTENT_W, HEADER_ROW_H, 8);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${thFontSize}px ${fontKhmer}`;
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
        fitPdfText(ctx, h.text, w - cellPad * 1.4),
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
      `បង្កើតដោយ៖ ${payload.generatedBy} · អត្រា 1$ = ${payload.exchangeRate.toLocaleString('en-US')}៛`,
      MARGIN,
      FOOTER_Y
    );

    ctx.textAlign = 'right';
    ctx.font = `600 ${scale.footer}px ${fontMono}`;
    ctx.fillText(`ទំព័រ ${pageNum} / ${totalPages}`, PAGE_W - MARGIN, FOOTER_Y);
  };

  let filteredIncomeKhr = 0;
  let filteredExpenseKhr = 0;
  for (const e of payload.entries) {
    if (e.status !== 'Active') continue;
    const khr = toKhr(e.amount, e.currency);
    if (e.type === 'income') filteredIncomeKhr += khr;
    else filteredExpenseKhr += khr;
  }
  const filteredNetKhr = filteredIncomeKhr - filteredExpenseKhr;

  // Compute exact Page 1 vertical geometry so rows & subtotal never collide with footer
  const headerMastheadH = 84;
  const grandCardH = isLandscape ? 104 : 112;
  const divCardH = isLandscape ? 180 : 190;
  const firstPageTableTopY =
    MARGIN +
    headerMastheadH +
    grandCardH +
    18 +
    (hasDivBreakdown ? divCardH + 20 : 0) +
    30;
  const laterPageTableTopY = MARGIN + 44;

  const TABLE_BOTTOM_LIMIT = FOOTER_Y - 96;
  const maxRowsFirstPage = Math.max(
    1,
    Math.floor((TABLE_BOTTOM_LIMIT - (firstPageTableTopY + HEADER_ROW_H)) / DATA_ROW_H)
  );
  const maxRowsLaterPage = Math.max(
    1,
    Math.floor((TABLE_BOTTOM_LIMIT - (laterPageTableTopY + HEADER_ROW_H)) / DATA_ROW_H)
  );

  const pages: AccountingEntry[][] = [];
  if (payload.entries.length === 0) {
    pages.push([]);
  } else {
    pages.push(payload.entries.slice(0, maxRowsFirstPage));
    let cursor = maxRowsFirstPage;
    while (cursor < payload.entries.length) {
      pages.push(payload.entries.slice(cursor, cursor + maxRowsLaterPage));
      cursor += maxRowsLaterPage;
    }
  }

  const totalPages = pages.length;
  const pageDataUrls: string[] = [];

  pages.forEach((pageRows, pageIdx) => {
    const surface = createSurface(PAGE_W, PAGE_H);
    const { ctx } = surface;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);

    let y = MARGIN;

    if (pageIdx === 0) {
      // Top Executive Header
      ctx.fillStyle = '#0F172A';
      ctx.font = `400 ${scale.reportTitle}px ${fontHeading}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(
        fitPdfText(
          ctx,
          isSingleDivision
            ? `របាយការណ៍ចំណូល-ចំណាយ · ${payload.divisionFilterLabel}`
            : 'របាយការណ៍ចំណូល-ចំណាយគណនេយ្យ',
          CONTENT_W - 150
        ),
        MARGIN,
        y
      );

      ctx.fillStyle = '#475569';
      ctx.font = `500 ${scale.bodyMeta}px ${fontKhmer}`;
      ctx.fillText(
        fitPdfText(
          ctx,
          `${payload.storeName} · ផ្នែក៖ ${payload.divisionFilterLabel} · ប្រភេទ៖ ${payload.typeFilterLabel} · កាលបរិច្ឆេទ៖ ${payload.monthFilterLabel}`,
          CONTENT_W - 40
        ),
        MARGIN,
        y + 44
      );

      ctx.fillStyle = '#64748B';
      ctx.font = `500 ${scale.bodyMeta - 1}px ${fontMono}`;
      ctx.textAlign = 'right';
      ctx.fillText(new Date().toISOString().slice(0, 10), PAGE_W - MARGIN, y + 8);
      y += headerMastheadH;

      // Combined Grand Total 3-card strip
      const cardGap = 16;
      const cardW = (CONTENT_W - cardGap * 2) / 3;

      const grandVerification = evaluateIncomeVerification({
        totalIncomeKhr: payload.totalIncomeKhr,
        actualCashKhr: payload.totalActualCashKhr || 0,
        qrKhr: payload.totalQrIncomeKhr || 0,
        hasBreakdown: Boolean(payload.hasIncomeVerification),
      });

      const summaryCards = [
        {
          title: isSingleDivision
            ? `សរុបចំណូល (${payload.divisionFilterLabel})`
            : 'សរុបចំណូលទាំង ៣ ផ្នែក',
          value: formatAccountingKhr(payload.totalIncomeKhr),
          sub: payload.hasIncomeVerification
            ? `ជាក់ស្តែង ${formatAccountingKhr(payload.totalActualCashKhr || 0)} + QR ${formatAccountingKhr(payload.totalQrIncomeKhr || 0)} · ${grandVerification.label}`
            : `≈ ${formatAccountingUsdFromKhr(payload.totalIncomeKhr, payload.exchangeRate)}`,
          accent: '#047857',
          bg: '#ECFDF5',
          border: '#A7F3D0',
        },
        {
          title: isSingleDivision
            ? `សរុបចំណាយ (${payload.divisionFilterLabel})`
            : 'សរុបចំណាយទាំង ៣ ផ្នែក',
          value: formatAccountingKhr(payload.totalExpenseKhr),
          sub: `≈ ${formatAccountingUsdFromKhr(payload.totalExpenseKhr, payload.exchangeRate)}`,
          accent: '#BE123C',
          bg: '#FFF1F2',
          border: '#FECDD3',
        },
        {
          title: isSingleDivision
            ? `សមតុល្យសុទ្ធ (${payload.divisionFilterLabel})`
            : 'សមតុល្យសុទ្ធរួម (Net)',
          value: `${payload.totalNetKhr < 0 ? '- ' : ''}${formatAccountingKhr(Math.abs(payload.totalNetKhr))}`,
          sub: `≈ ${payload.totalNetKhr < 0 ? '-' : ''}${formatAccountingUsdFromKhr(Math.abs(payload.totalNetKhr), payload.exchangeRate)}`,
          accent: payload.totalNetKhr >= 0 ? '#4338CA' : '#BE123C',
          bg: '#EEF2FF',
          border: '#C7D2FE',
        },
      ];

      summaryCards.forEach((card, i) => {
        const x = MARGIN + i * (cardW + cardGap);
        ctx.fillStyle = card.bg;
        ctx.strokeStyle = card.border;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(x, y, cardW, grandCardH, 12);
        ctx.fill();
        ctx.stroke();

        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#475569';
        ctx.font = `600 ${scale.cardLabel}px ${fontKhmer}`;
        ctx.fillText(fitPdfText(ctx, card.title, cardW - 32), x + 16, y + 14);

        ctx.fillStyle = card.accent;
        ctx.font = `700 ${scale.cardValue}px ${fontMono}`;
        ctx.fillText(fitPdfText(ctx, card.value, cardW - 32), x + 16, y + 42);

        ctx.fillStyle =
          i === 0 && payload.hasIncomeVerification
            ? grandVerification.status === 'matched'
              ? '#047857'
              : '#BE123C'
            : '#64748B';
        ctx.font = `600 ${scale.cardSub}px ${fontKhmer}`;
        ctx.fillText(fitPdfText(ctx, card.sub, cardW - 32), x + 16, y + (isLandscape ? 76 : 80));
      });
      y += grandCardH + 18;

      // 3-Division Breakdown Row (shown only when viewing all divisions)
      if (hasDivBreakdown) {
        const divW = (CONTENT_W - cardGap * 2) / 3;
        const divLabelSize = isLandscape ? 13.5 : 13;
        const divValueSize = isLandscape ? 13.5 : 13;

        payload.divisions.forEach((d, i) => {
          const x = MARGIN + i * (divW + cardGap);
          const dVer = evaluateIncomeVerification({
            totalIncomeKhr: d.incomeKhr,
            actualCashKhr: d.actualCashKhr || 0,
            qrKhr: d.qrIncomeKhr || 0,
            hasBreakdown: Boolean(d.hasIncomeVerification),
          });
          ctx.fillStyle = '#F8FAFC';
          ctx.strokeStyle = '#E2E8F0';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.roundRect(x, y, divW, divCardH, 12);
          ctx.fill();
          ctx.stroke();

          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.fillStyle = '#0F172A';
          ctx.font = `700 ${scale.sectionHeading - 1}px ${fontKhmer}`;
          ctx.fillText(fitPdfText(ctx, `${i + 1}. ${d.label}`, divW - 32), x + 16, y + 12);

          const rowStep = isLandscape ? 23 : 24;
          const baseRowY = y + 42;

          ctx.font = `500 ${divLabelSize}px ${fontKhmer}`;
          ctx.fillStyle = '#475569';
          ctx.fillText(`ចំណូលសរុប (${d.incomeCount})`, x + 16, baseRowY);
          ctx.fillText('ប្រាក់ជាក់ស្តែង', x + 16, baseRowY + rowStep);
          ctx.fillText('បាញ់ QR (KHR)', x + 16, baseRowY + rowStep * 2);
          ctx.fillText('ផ្ទៀងផ្ទាត់', x + 16, baseRowY + rowStep * 3);
          ctx.fillText(`ចំណាយ (${d.expenseCount})`, x + 16, baseRowY + rowStep * 4);
          ctx.fillStyle = '#0F172A';
          ctx.font = `700 ${divLabelSize}px ${fontKhmer}`;
          ctx.fillText('សុទ្ធ (Net)', x + 16, baseRowY + rowStep * 5);

          ctx.textAlign = 'right';
          ctx.font = `700 ${divValueSize}px ${fontMono}`;
          ctx.fillStyle = '#047857';
          ctx.fillText(`+${formatAccountingKhr(d.incomeKhr)}`, x + divW - 16, baseRowY);
          ctx.fillStyle = '#334155';
          ctx.fillText(
            d.hasIncomeVerification ? formatAccountingKhr(d.actualCashKhr || 0) : '—',
            x + divW - 16,
            baseRowY + rowStep
          );
          ctx.fillStyle = '#0369A1';
          ctx.fillText(
            d.hasIncomeVerification ? formatAccountingKhr(d.qrIncomeKhr || 0) : '—',
            x + divW - 16,
            baseRowY + rowStep * 2
          );
          ctx.font = `700 ${divLabelSize - 0.5}px ${fontKhmer}`;
          ctx.fillStyle =
            dVer.status === 'matched'
              ? '#047857'
              : dVer.status === 'over' || dVer.status === 'short'
                ? '#BE123C'
                : '#94A3B8';
          ctx.fillText(
            fitPdfText(ctx, dVer.label, divW * 0.56),
            x + divW - 16,
            baseRowY + rowStep * 3
          );

          ctx.font = `700 ${divValueSize}px ${fontMono}`;
          ctx.fillStyle = '#BE123C';
          ctx.fillText(
            `-${formatAccountingKhr(d.expenseKhr)}`,
            x + divW - 16,
            baseRowY + rowStep * 4
          );
          ctx.fillStyle = d.netKhr >= 0 ? '#4338CA' : '#BE123C';
          ctx.fillText(
            `${d.netKhr < 0 ? '-' : ''}${formatAccountingKhr(Math.abs(d.netKhr))}`,
            x + divW - 16,
            baseRowY + rowStep * 5
          );
        });
        y += divCardH + 20;
      }

      ctx.textAlign = 'left';
      ctx.fillStyle = '#0F172A';
      ctx.font = `700 ${scale.sectionHeading}px ${fontKhmer}`;
      ctx.fillText(`តារាងប្រតិបត្តិការ (${payload.entries.length} កំណត់ត្រា)`, MARGIN, y);
      y += 30;
    } else {
      ctx.fillStyle = '#0F172A';
      ctx.font = `400 ${scale.nextPageTitle}px ${fontHeading}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(
        fitPdfText(ctx, `របាយការណ៍ចំណូល-ចំណាយគណនេយ្យ (ត) — ${payload.storeName}`, CONTENT_W),
        MARGIN,
        y
      );
      y += 44;
    }

    y = drawTableHeader(ctx, y);

    if (pageRows.length === 0) {
      ctx.fillStyle = '#64748B';
      ctx.font = `500 ${scale.sectionHeading}px ${fontKhmer}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('គ្មានទិន្នន័យចំណូល-ចំណាយសម្រាប់តម្រងនេះទេ', PAGE_W / 2, y + 54);
    } else {
      pageRows.forEach((entry, idx) => {
        const rowY = y + idx * DATA_ROW_H;
        if (idx % 2 === 1) {
          ctx.fillStyle = '#F8FAFC';
          ctx.fillRect(MARGIN, rowY, CONTENT_W, DATA_ROW_H);
        }
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(MARGIN, rowY + DATA_ROW_H);
        ctx.lineTo(PAGE_W - MARGIN, rowY + DATA_ROW_H);
        ctx.stroke();

        const divId = resolveDiv(entry);
        const khrVal = toKhr(entry.amount, entry.currency);
        const qrKhr =
          entry.type === 'income' ? Math.max(0, Math.round(Number(entry.qr_amount) || 0)) : 0;
        const hasCashBreakdown =
          entry.type === 'income' && (entry.actual_cash_amount != null || qrKhr > 0);
        const cashVal = hasCashBreakdown ? Math.max(0, Number(entry.actual_cash_amount) || 0) : 0;
        const cashKhr = hasCashBreakdown ? toKhr(cashVal, entry.currency) : 0;
        const rowVer =
          entry.type === 'income'
            ? evaluateIncomeVerification({
                totalIncomeKhr: khrVal,
                actualCashKhr: cashKhr,
                qrKhr,
                hasBreakdown: hasCashBreakdown,
              })
            : null;
        const verColor =
          rowVer?.status === 'matched'
            ? '#047857'
            : rowVer?.status === 'over' || rowVer?.status === 'short'
              ? '#BE123C'
              : '#94A3B8';

        const cells = [
          {
            val: entry.entry_id,
            font: `700 ${tdMono}px ${fontMono}`,
            color: '#4338CA',
            align: 'left' as CanvasTextAlign,
          },
          {
            val: payload.divisionLabels[divId] || 'VK',
            font: `600 ${tdKhmer}px ${fontKhmer}`,
            color: '#1E293B',
            align: 'left' as CanvasTextAlign,
          },
          {
            val: entry.type === 'income' ? '+ ចំណូល' : '- ចំណាយ',
            font: `700 ${tdKhmer}px ${fontKhmer}`,
            color: entry.type === 'income' ? '#047857' : '#BE123C',
            align: 'left' as CanvasTextAlign,
          },
          {
            val: entry.date,
            font: `500 ${tdMono}px ${fontMono}`,
            color: '#475569',
            align: 'left' as CanvasTextAlign,
          },
          {
            val: entry.category || '—',
            font: `600 ${tdKhmer}px ${fontKhmer}`,
            color: '#0F172A',
            align: 'left' as CanvasTextAlign,
          },
          {
            val:
              entry.currency === 'USD'
                ? `${formatAccountingNativeAmount(entry.amount, entry.currency)} (${formatAccountingKhr(khrVal)})`
                : formatAccountingKhr(khrVal),
            font: `700 ${tdMono}px ${fontMono}`,
            color: entry.type === 'income' ? '#047857' : '#BE123C',
            align: 'right' as CanvasTextAlign,
          },
          {
            val: hasCashBreakdown ? formatAccountingKhr(cashKhr) : '—',
            font: `600 ${tdMono}px ${fontMono}`,
            color: hasCashBreakdown ? '#0F172A' : '#94A3B8',
            align: 'right' as CanvasTextAlign,
          },
          {
            val: hasCashBreakdown ? formatAccountingKhr(qrKhr) : '—',
            font: `600 ${tdMono}px ${fontMono}`,
            color: qrKhr > 0 ? '#0369A1' : '#94A3B8',
            align: 'right' as CanvasTextAlign,
          },
          {
            val: rowVer ? rowVer.label : '—',
            font: `700 ${tdKhmer}px ${fontKhmer}`,
            color: verColor,
            align: 'left' as CanvasTextAlign,
          },
          {
            val: entry.status,
            font: `600 ${tdMono}px ${fontMono}`,
            color: entry.status === 'Active' ? '#047857' : '#94A3B8',
            align: 'center' as CanvasTextAlign,
          },
        ];

        let cx = MARGIN;
        ctx.textBaseline = 'middle';
        cells.forEach((cell, cIdx) => {
          const w = colWidths[cIdx];
          ctx.font = cell.font;
          ctx.fillStyle = cell.color;
          ctx.textAlign = cell.align;
          const tx =
            cell.align === 'right'
              ? cx + w - cellPad
              : cell.align === 'center'
                ? cx + w / 2
                : cx + cellPad;
          ctx.fillText(
            fitPdfText(ctx, cell.val, w - cellPad * 1.5),
            tx,
            rowY + DATA_ROW_H / 2 + 0.5
          );
          cx += w;
        });
      });

      // Filtered subtotal bar on final page (measured dynamically so metrics never overlap)
      if (pageIdx === totalPages - 1) {
        const subY = y + pageRows.length * DATA_ROW_H + 14;
        ctx.fillStyle = '#F1F5F9';
        ctx.beginPath();
        ctx.roundRect(MARGIN, subY, CONTENT_W, 54, 10);
        ctx.fill();

        ctx.textBaseline = 'middle';
        ctx.textAlign = 'left';
        ctx.fillStyle = '#0F172A';
        ctx.font = `700 ${isLandscape ? 16.5 : 14.5}px ${fontKhmer}`;
        ctx.fillText('សរុបតាមតម្រង', MARGIN + 16, subY + 27);

        const metricItems = [
          {
            label: `សុទ្ធ ${filteredNetKhr < 0 ? '-' : ''}${formatAccountingKhr(Math.abs(filteredNetKhr))}`,
            color: filteredNetKhr >= 0 ? '#4338CA' : '#BE123C',
          },
          {
            label: `ចំណាយ -${formatAccountingKhr(filteredExpenseKhr)}`,
            color: '#BE123C',
          },
          {
            label: `ចំណូល +${formatAccountingKhr(filteredIncomeKhr)}`,
            color: '#047857',
          },
        ];

        ctx.textAlign = 'right';
        ctx.font = `700 ${isLandscape ? 16 : 14}px ${fontMono}`;
        let rightCursor = PAGE_W - MARGIN - 16;
        const metricGap = isLandscape ? 32 : 24;
        metricItems.forEach((m) => {
          ctx.fillStyle = m.color;
          ctx.fillText(m.label, rightCursor, subY + 27);
          rightCursor -= ctx.measureText(m.label).width + metricGap;
        });
      }
    }

    drawPageFooter(ctx, pageIdx + 1, totalPages);

    const dataUrl = surface.toJpegDataUrl(0.92);
    pageDataUrls.push(dataUrl);
    if (pageIdx > 0) pdf.addPage(undefined, orientation);
    pdf.addImage(dataUrl, 'JPEG', 0, 0, pageWidthMm, pageHeightMm);
  });

  const dateTag = new Date().toISOString().slice(0, 10);
  const divSlug = isSingleDivision
    ? `-${payload.divisionFilterLabel.replace(/\s+/g, '_')}`
    : '';
  const filename = `Accounting-Report${divSlug}-${dateTag}.pdf`;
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

export async function generateBrowserAccountingPdfBlob(
  payload: AccountingPdfPayload,
  orientation: PdfOrientation = 'portrait'
): Promise<{
  pageDataUrls: string[];
  blob: Blob;
  filename: string;
  orientation: PdfOrientation;
}> {
  await preloadPdfFonts();
  const rendered = await renderAccountingPdfPages(payload, browserCanvasSurfaceFactory, {
    orientation,
    fontFamilyHeading: PDF_FONTS.heading,
    fontFamilyKhmer: PDF_FONTS.khmer,
    fontFamilyMono: PDF_FONTS.mono,
  });
  return {
    pageDataUrls: rendered.pageDataUrls,
    blob: rendered.pdf.output('blob'),
    filename: rendered.filename,
    orientation: rendered.orientation,
  };
}

export async function downloadAccountingPdfReport(
  payload: AccountingPdfPayload,
  orientation: PdfOrientation = 'portrait'
): Promise<{ filename: string; cancelled: boolean; orientation: PdfOrientation }> {
  await preloadPdfFonts();
  const rendered = await renderAccountingPdfPages(payload, browserCanvasSurfaceFactory, {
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
