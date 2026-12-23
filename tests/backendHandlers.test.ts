import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  handleCronTickRequest,
  handleHealthRequest,
  handleTelegramNotifyRequest,
  normalizeServerAttendanceStatus,
  normalizeServerEmployeeRole,
  parseCategoriesFromGoogleSheetCsvText,
  type ServerRequestLike,
  type ServerResponseLike,
} from '../src/server/backend.ts';

function createMockRes() {
  let statusCode = 200;
  let body: unknown = null;
  const headers: Record<string, string> = {};
  const res = {
    status(code: number) {
      statusCode = code;
      return res;
    },
    json(payload: unknown) {
      body = payload;
    },
    setHeader(name: string, val: string) {
      headers[name] = val;
    },
    end(raw?: string) {
      if (raw && !body) {
        try {
          body = JSON.parse(raw);
        } catch {
          body = raw;
        }
      }
    },
  } as unknown as ServerResponseLike;
  return {
    res,
    getStatus: () => statusCode,
    getBody: () => body as Record<string, unknown>,
    getHeaders: () => headers,
  };
}

test('parseCategoriesFromGoogleSheetCsvText extracts typed and untyped categories cleanly', () => {
  const csv = [
    '\uFEFFType,Category',
    'Income,លក់ទំនិញ',
    'ចំណាយ,ថ្លៃភ្លើង',
    '"ចំណូល",សេវាកម្មបន្ថែម',
    'ទូទៅ',
  ].join('\n');

  const parsed = parseCategoriesFromGoogleSheetCsvText(csv);
  assert.deepEqual(parsed.income, ['លក់ទំនិញ', 'សេវាកម្មបន្ថែម', 'ទូទៅ']);
  assert.deepEqual(parsed.expense, ['ថ្លៃភ្លើង', 'ទូទៅ']);
  assert.deepEqual(parsed.all, ['លក់ទំនិញ', 'ថ្លៃភ្លើង', 'សេវាកម្មបន្ថែម', 'ទូទៅ']);
});

test('normalizeServerEmployeeRole and normalizeServerAttendanceStatus preserve Half Day, On Leave, and casing', () => {
  assert.equal(normalizeServerEmployeeRole('admin '), 'Admin');
  assert.equal(normalizeServerEmployeeRole('Manager'), 'Manager');
  assert.equal(normalizeServerEmployeeRole(' FINANCE '), 'Finance');
  assert.equal(normalizeServerEmployeeRole('other'), 'Staff');

  assert.equal(normalizeServerAttendanceStatus('Late'), 'Late');
  assert.equal(normalizeServerAttendanceStatus('Half Day'), 'Half Day');
  assert.equal(normalizeServerAttendanceStatus('half_day'), 'Half Day');
  assert.equal(normalizeServerAttendanceStatus('On Leave'), 'On Leave');
  assert.equal(normalizeServerAttendanceStatus('on_leave'), 'On Leave');
  assert.equal(normalizeServerAttendanceStatus('Present'), 'Present');
});

test('handleHealthRequest returns 200 JSON with Phnom Penh clock fields', () => {
  const mock = createMockRes();
  const req = { method: 'GET', headers: {} } as unknown as ServerRequestLike;
  handleHealthRequest(req, mock.res);
  assert.equal(mock.getStatus(), 200);
  const body = mock.getBody();
  assert.equal(body.ok, true);
  assert.match(String(body.phnomPenhDate), /^\d{4}-\d{2}-\d{2}$/);
  assert.match(String(body.phnomPenhTime), /^\d{2}:\d{2}$/);
});

test('handleCronTickRequest enforces CRON_SECRET bearer authentication', async () => {
  const prevSecret = process.env.CRON_SECRET;
  process.env.CRON_SECRET = 'test-cron-secret-123456';
  try {
    const mock = createMockRes();
    const req = {
      method: 'POST',
      headers: { authorization: 'Bearer wrong-secret' },
    } as unknown as ServerRequestLike;
    await handleCronTickRequest(req, mock.res);
    assert.equal(mock.getStatus(), 401);
    assert.equal(mock.getBody().success, false);
  } finally {
    if (prevSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prevSecret;
  }
});

test('handleTelegramNotifyRequest rejects non-POST methods with 405', async () => {
  const mock = createMockRes();
  const req = { method: 'GET', headers: {} } as unknown as ServerRequestLike;
  await handleTelegramNotifyRequest(req, mock.res);
  assert.equal(mock.getStatus(), 405);
  assert.equal(mock.getBody().success, false);
});

test('MASTER_MIGRATION.sql app_record_attendance evaluates flexibleShift independently of weekly.enabled', () => {
  const sql = fs.readFileSync(path.resolve('supabase/MASTER_MIGRATION.sql'), 'utf8');
  const start = sql.indexOf('CREATE OR REPLACE FUNCTION public.app_record_attendance(');
  const end = sql.indexOf('CREATE OR REPLACE FUNCTION public.app_upsert_leave_request(');
  assert.ok(start >= 0 && end > start, 'app_record_attendance definition not found');
  const fnSql = sql.slice(start, end);

  assert.match(
    fnSql,
    /v_is_flexible\s*:=\s*\(v_flex_cfg IS NOT NULL AND coalesce\(\(v_flex_cfg->>'enabled'\)::boolean,\s*false\)\)/
  );
  assert.match(fnSql, /ELSIF v_is_flexible THEN/);
  assert.match(fnSql, /ELSIF v_has_custom_weekly THEN/);
  assert.match(fnSql, /IF v_is_flexible THEN\s+DECLARE/);
  assert.doesNotMatch(
    fnSql,
    /coalesce\(\(v_emp_weekly->>'enabled'\)::boolean,\s*false\)\s+AND\s+coalesce\(\(v_emp_weekly->'flexibleShift'->>'enabled'\)::boolean,\s*false\)/
  );
});
