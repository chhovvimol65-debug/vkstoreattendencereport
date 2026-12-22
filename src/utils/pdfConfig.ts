import type { jsPDF } from 'jspdf';
import { saveBlobWithPicker, type SaveFileResult } from './fileSave.ts';

export type PdfOrientation = 'portrait' | 'landscape';
export type PdfOrientationPreference = 'auto' | PdfOrientation;

export const PDF_FONTS = {
  heading: '"Khmer OS Muol Light", "Khmer OS Muol", "Moul", "Noto Serif Khmer", serif',
  khmer: '"Khmer OS Siemreap", "Siemreap", "Kantumruy Pro", "Noto Sans Khmer", system-ui, sans-serif',
  mono: '"JetBrains Mono", "Khmer OS Siemreap", "Siemreap", ui-monospace, monospace',
} as const;

export interface PdfPageSpec {
  orientation: PdfOrientation;
  canvasWidth: number;
  canvasHeight: number;
  margin: number;
  contentWidth: number;
  footerY: number;
  ptWidth: number;
  ptHeight: number;
  mmWidth: number;
  mmHeight: number;
}

export interface PdfFontScale {
  reportTitle: number;
  nextPageTitle: number;
  subtitle: number;
  sectionHeading: number;
  bodyMeta: number;
  cardLabel: number;
  cardValue: number;
  cardSub: number;
  tableHeader: number;
  tableBodyKhmer: number;
  tableBodyMono: number;
  tableBadge: number;
  footer: number;
  headerRowH: number;
  dataRowH: number;
  cellPad: number;
}

/**
 * Shared A4 page geometry (150 DPI canvas + matching pt / mm dimensions).
 */
export function getPdfPageSpec(
  orientation: PdfOrientation = 'portrait',
  marginOverride?: number
): PdfPageSpec {
  const isLandscape = orientation === 'landscape';
  const canvasWidth = isLandscape ? 1754 : 1240;
  const canvasHeight = isLandscape ? 1240 : 1754;
  const margin = marginOverride ?? (isLandscape ? 54 : 50);
  return {
    orientation,
    canvasWidth,
    canvasHeight,
    margin,
    contentWidth: canvasWidth - margin * 2,
    footerY: canvasHeight - 40,
    ptWidth: isLandscape ? 841.89 : 595.28,
    ptHeight: isLandscape ? 595.28 : 841.89,
    mmWidth: isLandscape ? 297 : 210,
    mmHeight: isLandscape ? 210 : 297,
  };
}

/**
 * Shared readable typography scale across all PDF reports in the system.
 * Scales proportionally between Portrait and Landscape without text clipping or overlap.
 */
export function getPdfFontScale(orientation: PdfOrientation = 'portrait'): PdfFontScale {
  const isLandscape = orientation === 'landscape';
  return {
    reportTitle: isLandscape ? 30 : 28,
    nextPageTitle: isLandscape ? 22 : 20,
    subtitle: isLandscape ? 19 : 18,
    sectionHeading: isLandscape ? 17.5 : 16.5,
    bodyMeta: isLandscape ? 15.5 : 14.5,
    cardLabel: isLandscape ? 15 : 14,
    cardValue: isLandscape ? 26 : 23,
    cardSub: isLandscape ? 13.5 : 12.5,
    tableHeader: isLandscape ? 15 : 13.5,
    tableBodyKhmer: isLandscape ? 14.5 : 13,
    tableBodyMono: isLandscape ? 14 : 12.5,
    tableBadge: isLandscape ? 13.5 : 12.5,
    footer: isLandscape ? 13.5 : 13,
    headerRowH: isLandscape ? 52 : 48,
    dataRowH: isLandscape ? 48 : 45,
    cellPad: isLandscape ? 11 : 8,
  };
}

/**
 * Truncates text with an ellipsis so it never overflows its column or card width.
 */
export function fitPdfText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  const clean = String(text ?? '');
  if (maxWidth <= 4 || ctx.measureText(clean).width <= maxWidth) return clean;
  let out = clean;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

/**
 * Distributes exact pixel column widths to fill contentWidth proportionally.
 */
export function distributeWeightedWidths(contentWidth: number, weights: number[]): number[] {
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);
  if (totalWeight <= 0 || weights.length === 0) return [];
  const raw = weights.map((w) => Math.floor((w / totalWeight) * contentWidth));
  const diff = contentWidth - raw.reduce((sum, w) => sum + w, 0);
  raw[raw.length - 1] += diff;
  return raw;
}

export interface MeasuredPdfColumnSpec {
  minWidth: number;
  maxWidth: number;
  measuredWidth: number;
  preferredWeight?: number;
}

/**
 * Computes PDF column widths that fit measured header and cell text while guaranteeing
 * the columns sum cleanly to exact contentWidth without overflowing or wasting space.
 */
export function fitMeasuredColumnWidths(
  contentWidth: number,
  specs: MeasuredPdfColumnSpec[]
): number[] {
  if (specs.length === 0) return [];

  const mins = specs.map((s) => Math.max(24, Math.round(s.minWidth)));
  const maxs = specs.map((s, idx) => Math.max(mins[idx], Math.round(s.maxWidth)));
  const bases = specs.map((s, idx) =>
    Math.min(maxs[idx], Math.max(mins[idx], Math.ceil(s.measuredWidth)))
  );

  const totalBase = bases.reduce((sum, w) => sum + w, 0);
  const widths = [...bases];

  if (totalBase < contentWidth) {
    let remaining = contentWidth - totalBase;
    const weights = specs.map((s, idx) => {
      const headroom = Math.max(0, maxs[idx] - bases[idx]);
      return headroom > 0 ? Math.max(0.1, s.preferredWeight ?? 1) : 0;
    });
    const activeWeight = weights.reduce((sum, w) => sum + w, 0);

    if (activeWeight > 0) {
      specs.forEach((_, idx) => {
        if (weights[idx] <= 0) return;
        const share = Math.floor((weights[idx] / activeWeight) * remaining);
        const add = Math.min(maxs[idx] - widths[idx], share);
        widths[idx] += add;
      });
      remaining = contentWidth - widths.reduce((sum, w) => sum + w, 0);
    }

    if (remaining > 0) {
      const totalPref = specs.reduce((sum, s) => sum + Math.max(0.1, s.preferredWeight ?? 1), 0);
      specs.forEach((s, idx) => {
        const share = Math.floor((Math.max(0.1, s.preferredWeight ?? 1) / totalPref) * remaining);
        widths[idx] += share;
      });
    }
  } else if (totalBase > contentWidth) {
    let excess = totalBase - contentWidth;
    const shrinkable = widths.map((w, idx) => Math.max(0, w - mins[idx]));
    const totalShrinkable = shrinkable.reduce((sum, v) => sum + v, 0);

    if (totalShrinkable >= excess && totalShrinkable > 0) {
      shrinkable.forEach((room, idx) => {
        if (room <= 0) return;
        const cut = Math.min(room, Math.floor((room / totalShrinkable) * excess));
        widths[idx] -= cut;
      });
    } else {
      const scale = contentWidth / totalBase;
      for (let i = 0; i < widths.length; i += 1) {
        widths[i] = Math.max(20, Math.floor(widths[i] * scale));
      }
    }
  }

  const finalDiff = contentWidth - widths.reduce((sum, w) => sum + w, 0);
  if (finalDiff !== 0) {
    let targetIdx = 0;
    let bestScore = -1;
    specs.forEach((s, idx) => {
      const score = s.preferredWeight ?? 1;
      if (score > bestScore) {
        bestScore = score;
        targetIdx = idx;
      }
    });
    widths[targetIdx] = Math.max(20, widths[targetIdx] + finalDiff);
  }

  return widths;
}

/**
 * Preloads Khmer OS Muol Light and Khmer OS Siemreap fonts cleanly in the browser.
 */
export async function preloadPdfFonts(): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  try {
    await Promise.allSettled([
      document.fonts.load('20px "Khmer OS Muol Light"'),
      document.fonts.load('20px "Moul"'),
      document.fonts.load('15px "Khmer OS Siemreap"'),
      document.fonts.load('15px "Siemreap"'),
      document.fonts.ready,
    ]);
  } catch {
    // Proceed cleanly even if FontFaceSet check fails
  }
}

/**
 * Saves any generated jsPDF document via native File Save Dialog (or fallback download).
 */
export async function savePdfWithDialog(
  pdf: jsPDF,
  suggestedName: string
): Promise<SaveFileResult> {
  const blob = pdf.output('blob');
  return saveBlobWithPicker(blob, {
    suggestedName,
    description: 'PDF Document (*.pdf)',
    mimeType: 'application/pdf',
    extensions: ['.pdf'],
  });
}
