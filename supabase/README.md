# Supabase SQL Migrations — VK Smart Attendance

## Primary Script (Run This Only)

- **`MASTER_MIGRATION.sql`** — Single consolidated, idempotent, non-destructive PostgreSQL migration script for your Supabase project (`VITE_SUPABASE_URL`).

### How to Apply
1. Set `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and server-only `SUPABASE_SERVICE_ROLE_KEY` in `.env` / Vercel Environment Variables.
2. Deploy the latest application code (`server.ts`, `api/`, `src/`) first.
3. Open **Supabase Dashboard → SQL Editor**.
4. Copy and run **`supabase/MASTER_MIGRATION.sql`** once (safe to re-run when updated).

### What `MASTER_MIGRATION.sql` Includes
- Self-contained, idempotent base `CREATE TABLE IF NOT EXISTS` definitions plus schema extensions across `settings`, `employees`, `departments`, `attendance`, `leave_requests`, `payroll`, `payroll_history`, `payroll_modifications`, `employee_loans`, `loan_repayments`, `income`, `expense`, `accounting_categories`, `audit_log`, and `api_rate_limits` (runs cleanly on both existing production DBs and empty PostgreSQL/Supabase databases).
- Sliding 90-day server-side sessions (`app_sessions`) with automatic renewal on activity (`_touch_app_session`) so active users are never logged out while unused/lost devices expire after 90 days (plus instant revocation on explicit logout/Admin reset).
- Hybrid PIN brute-force protection (`pin_login_attempts`: 5 wrong tries locks the offending `(device_id, phone)` for 15 minutes without DoS-locking the legitimate user's bound device, plus unbound-device brute-force alert logging and `pgcrypto` bcrypt hashing).
- Permanent `bootstrap_first_admin` lock (`Bootstrap_Admin_Completed`) + automatic `REVOKE EXECUTE ... FROM anon, authenticated` once initialized.
- Authenticated Dynamic V2 Office QR verification (`verify_office_qr_secret` requires bound actor session; 60-second HMAC-SHA256 rotating QR with tight `[bucket_start - 15s, bucket_end + 30s]` validation window and optional `Office_QR_Allow_Static` poster toggle).
- Strict RLS lockdown across all tables and redacted `app_fetch_scoped_table` access (blocking `anon` directory scraping and hiding other employees' salaries/phones/emails from regular Staff).
- Persistent serverless API rate limiting table (`api_rate_limits` with RLS enabled and zero anon/authenticated policies) plus `cleanup_api_rate_limits` and `check_and_increment_api_rate_limit` (service_role only).
- Server-authoritative `app_record_attendance` (mandatory QR verification, server Haversine GPS distance & accuracy checks, suspicious GPS telemetry audit logging, server `Asia/Phnom_Penh` clock, flexible/multi-shift calculation, and automatic `audit_log` entries for non-strict manual overrides).

## Archived Incremental Scripts
Historical phase-by-phase scripts have been moved into `supabase/archive/` for reference only. Do **not** run archived scripts individually after `MASTER_MIGRATION.sql` (some older scripts contain superseded permissions or fixed 30-day session defaults).
