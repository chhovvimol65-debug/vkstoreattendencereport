import test from 'node:test';
import assert from 'node:assert/strict';
import { jsPDF } from 'jspdf';
import ExcelJS from 'exceljs';

test('jsPDF creates a non-empty PDF buffer in Node smoke test', () => {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  doc.setFontSize(12);
  doc.text('VK Smart Attendance Smoke Test', 15, 20);

  const arrayBuf = doc.output('arraybuffer');
  const bytes = new Uint8Array(arrayBuf);

  assert.ok(bytes.byteLength > 500);
  const header = Buffer.from(bytes.slice(0, 4)).toString('ascii');
  assert.equal(header, '%PDF');
});

test('ExcelJS creates a non-empty XLSX buffer in Node smoke test', async () => {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Smoke');
  sheet.addRow(['ID', 'Name', 'Status']);
  sheet.addRow(['VK001', 'Sokha', 'Present']);

  const rawBuffer = await workbook.xlsx.writeBuffer();
  const bytes = new Uint8Array(rawBuffer);

  assert.ok(bytes.byteLength > 1000);
  // XLSX files are ZIP containers starting with PK signature
  assert.equal(bytes[0], 0x50);
  assert.equal(bytes[1], 0x4b);
});
