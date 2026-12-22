import { saveBlobWithPicker, SaveFileResult } from '../utils/fileSave';
import { AccountingPayrollReportRow } from '../utils/payrollReportBuilder';
import { formatDateTime12h } from './shifts';

export interface AccountingPayrollExcelPayload {
  storeName: string;
  monthYear: string;
  isPeriodClosed: boolean;
  generatedBy: string;
  rows: AccountingPayrollReportRow[];
  totalBase?: number;
  totalAllowancesOt?: number;
  totalLateDeductions?: number;
  totalGross: number;
  totalDeductions: number;
  totalNet: number;
}

export interface AccountingPayrollExcelResult extends SaveFileResult {
  orientation: 'portrait' | 'landscape';
}

const HEADERS = [
  'ល.រ',
  'កូដបុគ្គលិក',
  'ឈ្មោះបុគ្គលិក',
  'តួនាទី / មុខតំណែង',
  'ថ្ងៃធ្វើការ',
  'ប្រាក់បៀវត្សរ៍គោល (៛)',
  'ប្រាក់ឧបត្ថម្ភ & បន្ថែម (៛)',
  'កាត់ប្រាក់មកយឺត (៛)',
  'ការកាត់ប្រាក់សរុប (៛)',
  'ប្រាក់ខែសរុប Gross (៛)',
  'ប្រាក់ខែសុទ្ធត្រូវបើក Net (៛)',
];

const CURRENCY_FORMAT = '#,##0" ៛"';

/**
 * Generates an executive HR & Accounting Standard Excel (.xlsx) Payroll Report
 * using ExcelJS with full native colors, table borders, zebra striping, live SUM
 * formulas, Khmer OS Muol Light / Khmer OS Siemreap fonts, larger legible typography,
 * print page setup, and native Save File Dialog support.
 */
export async function exportAccountingPayrollExcel(
  payload: AccountingPayrollExcelPayload
): Promise<AccountingPayrollExcelResult> {
  const totalBase =
    payload.totalBase ?? payload.rows.reduce((sum, r) => sum + r.base_salary, 0);
  const totalAllowancesOt =
    payload.totalAllowancesOt ??
    payload.rows.reduce((sum, r) => sum + r.allowances_ot, 0);
  const totalLateDeductions =
    payload.totalLateDeductions ??
    payload.rows.reduce((sum, r) => sum + (Number(r.late_deduction) || 0), 0);

  const statusLabel = payload.isPeriodClosed
    ? 'បានបិទបញ្ជី (Finalized)'
    : 'សេចក្តីព្រាង (Draft)';
  const generatedAt = formatDateTime12h(new Date());

  const ExcelJSModule = await import('exceljs');
  const ExcelJS =
    ExcelJSModule.default ?? (ExcelJSModule as unknown as typeof import('exceljs'));
  const workbook = new ExcelJS.Workbook();
  workbook.creator = payload.generatedBy || 'VK Smart Attendance';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet(`Payroll ${payload.monthYear}`.slice(0, 31), {
    views: [{ state: 'frozen', ySplit: 5 }],
  });

  // 1. Row 1: Company / Store Masthead
  sheet.mergeCells('A1:K1');
  const storeRow = sheet.getRow(1);
  storeRow.height = 28;
  const storeCell = sheet.getCell('A1');
  storeCell.value = payload.storeName || 'VK STORE PHNOM PENH';
  storeCell.font = {
    name: 'Khmer OS Siemreap',
    size: 15,
    bold: true,
    color: { argb: 'FF0F172A' },
  };
  storeCell.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFF8FAFC' },
  };
  storeCell.alignment = { vertical: 'middle', horizontal: 'center' };

  // 2. Row 2: Official Report Title in Khmer OS Muol Light (18pt, White on Deep Navy)
  sheet.mergeCells('A2:K2');
  const titleRow = sheet.getRow(2);
  titleRow.height = 40;
  const titleCell = sheet.getCell('A2');
  titleCell.value = `របាយការណ៍ប្រាក់បៀវត្សរ៍ ${payload.monthYear}`;
  titleCell.font = {
    name: 'Khmer OS Muol Light',
    size: 18,
    bold: false,
    color: { argb: 'FFFFFFFF' },
  };
  titleCell.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF0F172A' },
  };
  titleCell.alignment = { vertical: 'middle', horizontal: 'center' };

  // 3. Row 3: Month / Status / Generated Metadata Bar
  sheet.mergeCells('A3:K3');
  const metaRow = sheet.getRow(3);
  metaRow.height = 26;
  const metaCell = sheet.getCell('A3');
  metaCell.value = `ខែ-ឆ្នាំបើកប្រាក់ខែ៖ ${payload.monthYear}   |   ស្ថានភាព៖ ${statusLabel}   |   រៀបចំដោយ៖ ${payload.generatedBy}   |   ${generatedAt}`;
  metaCell.font = {
    name: 'Khmer OS Siemreap',
    size: 12.5,
    color: { argb: 'FF312E81' },
  };
  metaCell.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFEEF2FF' },
  };
  metaCell.alignment = { vertical: 'middle', horizontal: 'center' };
  metaCell.border = {
    bottom: { style: 'thin', color: { argb: 'FFC7D2FE' } },
  };

  // 4. Row 4: Blank Spacer
  sheet.getRow(4).height = 10;

  // 5. Row 5: Styled Table Header
  const headerRow = sheet.getRow(5);
  headerRow.height = 38;
  HEADERS.forEach((h, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = h;
    cell.font = {
      name: 'Khmer OS Siemreap',
      size: 13,
      bold: true,
      color: { argb: 'FFFFFFFF' },
    };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF1E293B' },
    };
    cell.alignment = {
      vertical: 'middle',
      horizontal: idx === 0 || idx === 4 ? 'center' : idx >= 5 ? 'right' : 'left',
      wrapText: true,
    };
    cell.border = {
      top: { style: 'medium', color: { argb: 'FF0F172A' } },
      bottom: { style: 'medium', color: { argb: 'FF0F172A' } },
      left: { style: 'thin', color: { argb: 'FF334155' } },
      right: { style: 'thin', color: { argb: 'FF334155' } },
    };
  });

  // 6. Data Rows (Rows 6 .. 5 + rows.length)
  const firstDataRow = 6;
  payload.rows.forEach((r, idx) => {
    const excelRowNum = firstDataRow + idx;
    const row = sheet.getRow(excelRowNum);
    row.height = 28;
    const isAlt = idx % 2 === 1;
    const rowBg = isAlt ? 'FFF8FAFC' : 'FFFFFFFF';

    const values: Array<string | number> = [
      idx + 1,
      r.emp_id,
      r.emp_name,
      r.position || r.department || '—',
      `${r.days_worked}/${r.days_in_month}`,
      Math.round(r.base_salary),
      Math.round(r.allowances_ot),
      Math.round(Number(r.late_deduction) || 0),
      Math.round(r.deductions_total),
      Math.round(r.gross_salary),
      Math.round(r.net_salary),
    ];

    values.forEach((val, colIdx) => {
      const cell = row.getCell(colIdx + 1);
      cell.value = val;

      let textColor = 'FF0F172A';
      let isBold = false;
      let cellBg = rowBg;

      if (colIdx === 0) textColor = 'FF475569';
      if (colIdx === 1) {
        textColor = 'FF4338CA';
        isBold = true;
      }
      if (colIdx === 2) isBold = true;
      if (colIdx === 3) textColor = 'FF334155';
      if (colIdx === 6 && Number(val) > 0) textColor = 'FF047857';
      if (colIdx === 7 && Number(val) > 0) textColor = 'FFB45309';
      if (colIdx === 8 && Number(val) > 0) textColor = 'FFB91C1C';
      if (colIdx === 9) isBold = true;
      if (colIdx === 10) {
        textColor = 'FF047857';
        isBold = true;
        cellBg = isAlt ? 'FFECFDF5' : 'FFF0FDF4';
      }

      cell.font = {
        name: 'Khmer OS Siemreap',
        size: 12.5,
        bold: isBold,
        color: { argb: textColor },
      };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: cellBg },
      };
      cell.alignment = {
        vertical: 'middle',
        horizontal:
          colIdx === 0 || colIdx === 4 ? 'center' : colIdx >= 5 ? 'right' : 'left',
        wrapText: colIdx === 2 || colIdx === 3,
      };
      if (colIdx >= 5) {
        cell.numFmt = CURRENCY_FORMAT;
      }
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };
    });
  });

  // 7. Grand Total Row with live Excel SUM formulas
  const lastDataRow = Math.max(firstDataRow, firstDataRow + payload.rows.length - 1);
  const totalRowNum = firstDataRow + payload.rows.length;
  const totalRow = sheet.getRow(totalRowNum);
  totalRow.height = 32;

  sheet.mergeCells(totalRowNum, 1, totalRowNum, 5);
  const totalLabelCell = totalRow.getCell(1);
  totalLabelCell.value = `សរុបរួម (GRAND TOTAL · ${payload.rows.length} នាក់)`;

  const totalConfigs: Array<{
    col: number;
    colLetter: string;
    result: number;
    color: string;
  }> = [
    { col: 6, colLetter: 'F', result: Math.round(totalBase), color: 'FF0F172A' },
    {
      col: 7,
      colLetter: 'G',
      result: Math.round(totalAllowancesOt),
      color: 'FF047857',
    },
    {
      col: 8,
      colLetter: 'H',
      result: Math.round(totalLateDeductions),
      color: 'FFB45309',
    },
    {
      col: 9,
      colLetter: 'I',
      result: Math.round(payload.totalDeductions),
      color: 'FFB91C1C',
    },
    {
      col: 10,
      colLetter: 'J',
      result: Math.round(payload.totalGross),
      color: 'FF0F172A',
    },
    {
      col: 11,
      colLetter: 'K',
      result: Math.round(payload.totalNet),
      color: 'FF065F46',
    },
  ];

  for (let c = 1; c <= 11; c++) {
    const cell = totalRow.getCell(c);
    const cfg = totalConfigs.find((t) => t.col === c);
    if (cfg && payload.rows.length > 0) {
      cell.value = {
        formula: `SUM(${cfg.colLetter}${firstDataRow}:${cfg.colLetter}${lastDataRow})`,
        result: cfg.result,
      };
      cell.numFmt = CURRENCY_FORMAT;
    } else if (cfg) {
      cell.value = 0;
      cell.numFmt = CURRENCY_FORMAT;
    }

    cell.font = {
      name: 'Khmer OS Siemreap',
      size: c === 11 ? 13.5 : 13,
      bold: true,
      color: { argb: cfg ? cfg.color : 'FF065F46' },
    };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFD1FAE5' },
    };
    cell.alignment = {
      vertical: 'middle',
      horizontal: c <= 5 ? 'left' : 'right',
    };
    cell.border = {
      top: { style: 'medium', color: { argb: 'FF059669' } },
      bottom: { style: 'double', color: { argb: 'FF059669' } },
      left: { style: 'thin', color: { argb: 'FFA7F3D0' } },
      right: { style: 'thin', color: { argb: 'FFA7F3D0' } },
    };
  }

  // 8. Official Signature Footer Block
  const sigLabelRowNum = totalRowNum + 2;
  const sigLineRowNum = totalRowNum + 5;
  sheet.getRow(totalRowNum + 1).height = 14;
  sheet.getRow(sigLabelRowNum).height = 24;
  sheet.getRow(sigLineRowNum).height = 22;

  const signatures = [
    { startCol: 1, endCol: 3, title: 'រៀបចំដោយ (HR / Admin)', sub: 'ហត្ថលេខា និងកាលបរិច្ឆេទ' },
    { startCol: 4, endCol: 7, title: 'ត្រួតពិនិត្យដោយ (គណនេយ្យ)', sub: 'ហត្ថលេខា និងកាលបរិច្ឆេទ' },
    { startCol: 8, endCol: 11, title: 'អនុម័តដោយ (អ្នកគ្រប់គ្រង)', sub: 'ហត្ថលេខា និងកាលបរិច្ឆេទ' },
  ];

  signatures.forEach((sig) => {
    sheet.mergeCells(sigLabelRowNum, sig.startCol, sigLabelRowNum, sig.endCol);
    const labelCell = sheet.getCell(sigLabelRowNum, sig.startCol);
    labelCell.value = sig.title;
    labelCell.font = {
      name: 'Khmer OS Siemreap',
      size: 12.5,
      bold: true,
      color: { argb: 'FF1E293B' },
    };
    labelCell.alignment = { vertical: 'middle', horizontal: 'center' };

    sheet.mergeCells(sigLineRowNum, sig.startCol, sigLineRowNum, sig.endCol);
    const lineCell = sheet.getCell(sigLineRowNum, sig.startCol);
    lineCell.value = sig.sub;
    lineCell.font = {
      name: 'Khmer OS Siemreap',
      size: 11.5,
      color: { argb: 'FF64748B' },
    };
    lineCell.alignment = { vertical: 'middle', horizontal: 'center' };
    lineCell.border = {
      top: { style: 'thin', color: { argb: 'FF94A3B8' } },
    };
  });

  // 9. Auto-Fit Column Widths with Generous Khmer Glyph Buffer
  const computedWidths = HEADERS.map((h, colIdx) => {
    let maxLen = h.length;
    payload.rows.forEach((r, rowIdx) => {
      let cellStr = '';
      switch (colIdx) {
        case 0:
          cellStr = String(rowIdx + 1);
          break;
        case 1:
          cellStr = r.emp_id;
          break;
        case 2:
          cellStr = r.emp_name;
          break;
        case 3:
          cellStr = r.position || r.department || '—';
          break;
        case 4:
          cellStr = `${r.days_worked}/${r.days_in_month}`;
          break;
        case 5:
          cellStr = `${Math.round(r.base_salary).toLocaleString('en-US')} ៛`;
          break;
        case 6:
          cellStr = `${Math.round(r.allowances_ot).toLocaleString('en-US')} ៛`;
          break;
        case 7:
          cellStr = `${Math.round(Number(r.late_deduction) || 0).toLocaleString('en-US')} ៛`;
          break;
        case 8:
          cellStr = `${Math.round(r.deductions_total).toLocaleString('en-US')} ៛`;
          break;
        case 9:
          cellStr = `${Math.round(r.gross_salary).toLocaleString('en-US')} ៛`;
          break;
        case 10:
          cellStr = `${Math.round(r.net_salary).toLocaleString('en-US')} ៛`;
          break;
      }
      if (cellStr.length > maxLen) maxLen = cellStr.length;
    });
    const minW = colIdx === 0 ? 8 : colIdx === 4 ? 14 : 20;
    return Math.max(minW, Math.min(40, Math.ceil(maxLen * 1.2) + 5));
  });

  computedWidths.forEach((w, idx) => {
    sheet.getColumn(idx + 1).width = w;
  });

  // 10. Auto Page Orientation & Print Fit
  const totalWidth = computedWidths.reduce((s, w) => s + w, 0);
  const orientation: 'portrait' | 'landscape' =
    HEADERS.length > 7 || totalWidth > 120 ? 'landscape' : 'portrait';

  sheet.pageSetup = {
    paperSize: 9, // A4
    orientation,
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    margins: {
      left: 0.4,
      right: 0.4,
      top: 0.5,
      bottom: 0.5,
      header: 0.25,
      footer: 0.25,
    },
  };

  const buffer = await workbook.xlsx.writeBuffer();
  const xlsxBlob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });

  const suggestedName = `Payroll-Report-${payload.monthYear}.xlsx`;
  const saveResult = await saveBlobWithPicker(xlsxBlob, {
    suggestedName,
    description: 'Excel Workbook (*.xlsx)',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    extensions: ['.xlsx'],
  });

  return {
    ...saveResult,
    orientation,
  };
}
