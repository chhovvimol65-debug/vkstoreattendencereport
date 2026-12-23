-- ============================================================================
-- VK SMART ATTENDANCE & HR MANAGEMENT SYSTEM
-- CONSOLIDATED MASTER MIGRATION (NON-DESTRUCTIVE & IDEMPOTENT)
-- Project-agnostic master migration (configure target project via Supabase SQL Editor)
--
-- REPLACES ALL PREVIOUS INCREMENTAL SCRIPTS (archived in /supabase/archive/):
-- - schema_auth_device_binding.sql
-- - schema_work_shifts.sql
-- - schema_employee_loans.sql
-- - schema_accounting_divisions.sql
-- - schema_phase2b_security_rpc.sql
-- - schema_phase3_standard_hardening.sql
-- - schema_flexible_work_schedule.sql
-- - schema_phase4_integrity_and_security.sql
-- - schema_persistent_session.sql
-- - schema_step2_security_hardening.sql
--
-- DEPLOYMENT ORDER:
-- 1. Deploy application code (`server.ts`, `api/`, `src/`) with env vars
--    (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`).
-- 2. Review this script and execute it ONCE in Supabase Dashboard -> SQL Editor.
--
-- SAFETY GUARANTEES:
-- - Zero destructive operations (never drops tables, columns, or existing rows).
-- - Safe to re-run multiple times (idempotent).
-- - Foreign keys use `NOT VALID` so legacy rows remain untouched.
-- - Upgrades legacy plaintext 6-digit PINs to bcrypt (`pgcrypto`).
-- - Preserves persistent sliding 90-day sessions (auto-renewed on activity) until explicit logout/reset.
-- - Enforces strict RLS & server-authoritative QR/GPS/clock attendance checks.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- SECTION 1: BASE TABLES (IF NOT EXISTS), SCHEMA ADDITIONS, INDEXES & FKs
-- ============================================================================

-- 1.0 Idempotent Base Core Tables (enables clean runs on fresh Postgres / Supabase)
CREATE TABLE IF NOT EXISTS public.settings (
  config_name text PRIMARY KEY,
  config_value text,
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.employees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  emp_id text UNIQUE NOT NULL,
  name text NOT NULL,
  gender text DEFAULT 'Male',
  department text,
  position text,
  role text DEFAULT 'Staff',
  base_salary double precision DEFAULT 0,
  salary_type text DEFAULT 'KHR',
  status text DEFAULT 'active',
  phone text,
  email text,
  username text,
  login_pin text,
  auth_user_id uuid,
  bound_device_id text,
  bound_device_label text,
  device_bound_at timestamptz,
  shift_assignment text NOT NULL DEFAULT 'shift1',
  failed_pin_attempts integer NOT NULL DEFAULT 0,
  pin_locked_until timestamptz,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.departments (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  dept_id text UNIQUE NOT NULL,
  dept_name text NOT NULL,
  description text DEFAULT '',
  manager_name text,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.attendance (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  log_id text UNIQUE NOT NULL,
  emp_id text NOT NULL,
  emp_name text,
  date text NOT NULL,
  check_in text,
  check_out text,
  work_hours double precision,
  status text DEFAULT 'Present',
  latitude double precision,
  longitude double precision,
  lat double precision,
  lng double precision,
  distance_meters double precision,
  gps_accuracy_meters double precision,
  is_within_perimeter boolean DEFAULT true,
  within_radius boolean DEFAULT true,
  device_id text,
  device_label text,
  check_in_photo text,
  check_out_photo text,
  verification_method text DEFAULT 'QR_GPS',
  shift_id text NOT NULL DEFAULT 'shift1',
  shift_label text,
  scheduled_start text,
  scheduled_end text,
  late_minutes integer NOT NULL DEFAULT 0,
  early_leave_minutes integer NOT NULL DEFAULT 0,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.leave_requests (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  leave_id text UNIQUE NOT NULL,
  emp_id text NOT NULL,
  emp_name text,
  department text,
  leave_type text NOT NULL,
  start_date text NOT NULL,
  end_date text NOT NULL,
  total_days double precision NOT NULL DEFAULT 1,
  reason text,
  status text NOT NULL DEFAULT 'Pending',
  approved_by text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.payroll (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  payroll_id text UNIQUE NOT NULL,
  emp_id text NOT NULL,
  emp_name text,
  department text,
  month_year text NOT NULL,
  from_date text,
  to_date text,
  days_worked double precision NOT NULL DEFAULT 0,
  scan_days double precision NOT NULL DEFAULT 0,
  paid_leave_days double precision NOT NULL DEFAULT 0,
  paid_day_off_days double precision NOT NULL DEFAULT 0,
  unpaid_day_off_days double precision NOT NULL DEFAULT 0,
  total_hours double precision NOT NULL DEFAULT 0,
  base_salary double precision NOT NULL DEFAULT 0,
  calculated_salary double precision NOT NULL DEFAULT 0,
  allowances double precision NOT NULL DEFAULT 0,
  ot_pay double precision NOT NULL DEFAULT 0,
  late_minutes_total integer NOT NULL DEFAULT 0,
  late_deduction double precision NOT NULL DEFAULT 0,
  nssf_deduction double precision NOT NULL DEFAULT 0,
  tax_deduction double precision NOT NULL DEFAULT 0,
  loan_deduction double precision NOT NULL DEFAULT 0,
  other_deductions double precision NOT NULL DEFAULT 0,
  net_salary double precision NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'Draft',
  payment_status text NOT NULL DEFAULT 'Pending',
  review_status text NOT NULL DEFAULT 'Pending',
  sent_to_employee boolean DEFAULT false,
  sent_at timestamptz,
  sent_by text,
  reviewed_at timestamptz,
  employee_comment text,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.payroll_history (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  archive_id text UNIQUE NOT NULL,
  emp_id text NOT NULL,
  name text,
  emp_name text,
  department text,
  month_year text NOT NULL,
  from_date text,
  to_date text,
  days_worked double precision NOT NULL DEFAULT 0,
  scan_days double precision NOT NULL DEFAULT 0,
  paid_leave_days double precision NOT NULL DEFAULT 0,
  paid_day_off_days double precision NOT NULL DEFAULT 0,
  unpaid_day_off_days double precision NOT NULL DEFAULT 0,
  total_hours double precision NOT NULL DEFAULT 0,
  base_salary double precision NOT NULL DEFAULT 0,
  calculated_salary double precision NOT NULL DEFAULT 0,
  allowances double precision NOT NULL DEFAULT 0,
  ot_pay double precision NOT NULL DEFAULT 0,
  late_minutes_total integer NOT NULL DEFAULT 0,
  late_deduction double precision NOT NULL DEFAULT 0,
  nssf_deduction double precision NOT NULL DEFAULT 0,
  tax_deduction double precision NOT NULL DEFAULT 0,
  loan_deduction double precision NOT NULL DEFAULT 0,
  other_deductions double precision NOT NULL DEFAULT 0,
  net_salary double precision NOT NULL DEFAULT 0,
  review_status text DEFAULT 'Approved',
  finalized_date timestamptz NOT NULL DEFAULT now(),
  status text DEFAULT 'Finalized & Locked'
);

CREATE TABLE IF NOT EXISTS public.income (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  income_id text UNIQUE NOT NULL,
  date text NOT NULL,
  category text,
  amount double precision NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'KHR',
  description text,
  created_by text,
  status text NOT NULL DEFAULT 'Active',
  division text NOT NULL DEFAULT 'div1',
  actual_cash_amount double precision,
  qr_amount double precision NOT NULL DEFAULT 0,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.expense (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  expense_id text UNIQUE NOT NULL,
  date text NOT NULL,
  category text,
  amount double precision NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'KHR',
  description text,
  created_by text,
  status text NOT NULL DEFAULT 'Active',
  division text NOT NULL DEFAULT 'div1',
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.accounting_categories (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  type text NOT NULL DEFAULT 'income',
  name text NOT NULL,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.audit_log (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  timestamp timestamptz NOT NULL DEFAULT now(),
  actor_emp_id text,
  actor_name text,
  actor_role text,
  action text NOT NULL,
  target text,
  result text DEFAULT 'OK',
  details text
);

-- 1.1 Employees: PIN auth, device binding, shift assignment, brute-force lockout
ALTER TABLE IF EXISTS public.employees
  ADD COLUMN IF NOT EXISTS login_pin text,
  ADD COLUMN IF NOT EXISTS auth_user_id uuid,
  ADD COLUMN IF NOT EXISTS username text,
  ADD COLUMN IF NOT EXISTS gender text DEFAULT 'Male',
  ADD COLUMN IF NOT EXISTS bound_device_id text,
  ADD COLUMN IF NOT EXISTS bound_device_label text,
  ADD COLUMN IF NOT EXISTS device_bound_at timestamptz,
  ADD COLUMN IF NOT EXISTS shift_assignment text NOT NULL DEFAULT 'shift1',
  ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now(),
  ADD COLUMN IF NOT EXISTS failed_pin_attempts integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS pin_locked_until timestamptz;

CREATE INDEX IF NOT EXISTS idx_employees_phone
  ON public.employees (phone);

CREATE INDEX IF NOT EXISTS idx_employees_bound_device_id
  ON public.employees (bound_device_id);

-- Upgrade any legacy plaintext 6-digit PINs in `employees` to bcrypt hashes
UPDATE public.employees
SET
  login_pin = extensions.crypt(btrim(login_pin), extensions.gen_salt('bf')),
  updated_at = now()
WHERE btrim(coalesce(login_pin, '')) ~ '^\d{6}$';

-- 1.2 Attendance: GPS, Accuracy, Device, Photos, Multi-Shift & Flexible Schedule
ALTER TABLE IF EXISTS public.attendance
  ADD COLUMN IF NOT EXISTS emp_name text,
  ADD COLUMN IF NOT EXISTS lat double precision,
  ADD COLUMN IF NOT EXISTS lng double precision,
  ADD COLUMN IF NOT EXISTS distance_meters double precision,
  ADD COLUMN IF NOT EXISTS gps_accuracy_meters double precision,
  ADD COLUMN IF NOT EXISTS is_within_perimeter boolean DEFAULT true,
  ADD COLUMN IF NOT EXISTS within_radius boolean DEFAULT true,
  ADD COLUMN IF NOT EXISTS device_id text,
  ADD COLUMN IF NOT EXISTS device_label text,
  ADD COLUMN IF NOT EXISTS check_in_photo text,
  ADD COLUMN IF NOT EXISTS check_out_photo text,
  ADD COLUMN IF NOT EXISTS verification_method text DEFAULT 'QR_GPS',
  ADD COLUMN IF NOT EXISTS shift_id text NOT NULL DEFAULT 'shift1',
  ADD COLUMN IF NOT EXISTS shift_label text,
  ADD COLUMN IF NOT EXISTS scheduled_start text,
  ADD COLUMN IF NOT EXISTS scheduled_end text,
  ADD COLUMN IF NOT EXISTS late_minutes integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS early_leave_minutes integer NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS attendance_emp_date_shift_idx
  ON public.attendance (emp_id, date, shift_id);

CREATE INDEX IF NOT EXISTS idx_attendance_emp_date_shift
  ON public.attendance (emp_id, date DESC, shift_id);

CREATE INDEX IF NOT EXISTS idx_attendance_date
  ON public.attendance (date DESC);

-- Drop legacy single-row-per-day constraint if present so multi-shift/split sessions work
DO $$
BEGIN
  IF to_regclass('public.attendance') IS NOT NULL AND EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.attendance'::regclass
      AND conname = 'attendance_emp_id_date_key'
  ) THEN
    ALTER TABLE public.attendance DROP CONSTRAINT attendance_emp_id_date_key;
  END IF;
END $$;

-- 1.3 Departments, Leave Requests & Audit Log
ALTER TABLE IF EXISTS public.departments
  ADD COLUMN IF NOT EXISTS manager_name text;

ALTER TABLE IF EXISTS public.leave_requests
  ADD COLUMN IF NOT EXISTS department text;

CREATE INDEX IF NOT EXISTS idx_leave_requests_emp_status
  ON public.leave_requests (emp_id, status);

ALTER TABLE IF EXISTS public.audit_log
  ADD COLUMN IF NOT EXISTS actor_emp_id text,
  ADD COLUMN IF NOT EXISTS details text;

CREATE INDEX IF NOT EXISTS idx_audit_log_timestamp
  ON public.audit_log (timestamp DESC);

-- 1.4 Payroll, Payroll History & Payroll Modifications
ALTER TABLE IF EXISTS public.payroll
  ADD COLUMN IF NOT EXISTS emp_name text,
  ADD COLUMN IF NOT EXISTS department text,
  ADD COLUMN IF NOT EXISTS sent_to_employee boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS sent_by text,
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS employee_comment text,
  ADD COLUMN IF NOT EXISTS scan_days double precision NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS paid_leave_days double precision NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS paid_day_off_days double precision NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS unpaid_day_off_days double precision NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS late_minutes_total integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS late_deduction double precision NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_payroll_month_emp
  ON public.payroll (month_year DESC, emp_id);

ALTER TABLE IF EXISTS public.payroll_history
  ADD COLUMN IF NOT EXISTS emp_name text,
  ADD COLUMN IF NOT EXISTS nssf_deduction double precision NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS tax_deduction double precision NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS scan_days double precision NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS paid_leave_days double precision NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS paid_day_off_days double precision NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS unpaid_day_off_days double precision NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS late_minutes_total integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS late_deduction double precision NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_payroll_history_month_emp
  ON public.payroll_history (month_year DESC, emp_id);

CREATE TABLE IF NOT EXISTS public.payroll_modifications (
  id text PRIMARY KEY,
  payroll_id text NOT NULL,
  emp_id text NOT NULL,
  emp_name text,
  department text,
  month_year text,
  modified_at timestamptz NOT NULL DEFAULT now(),
  modified_by_id text,
  modified_by_name text,
  modified_by_role text,
  reason text,
  resent_to_employee boolean DEFAULT false,
  net_before double precision DEFAULT 0,
  net_after double precision DEFAULT 0,
  changes jsonb DEFAULT '[]'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_payroll_modifications_payroll_id
  ON public.payroll_modifications (payroll_id);

-- 1.5 Employee Loans & Loan Repayments
CREATE TABLE IF NOT EXISTS public.employee_loans (
  id text PRIMARY KEY,
  loan_id text UNIQUE NOT NULL,
  emp_id text NOT NULL,
  emp_name text,
  department text,
  principal_amount double precision NOT NULL CHECK (principal_amount > 0),
  loan_date text NOT NULL,
  start_month text NOT NULL,
  monthly_deduction double precision NOT NULL CHECK (monthly_deduction >= 0),
  repayment_months integer NOT NULL DEFAULT 1 CHECK (repayment_months >= 1),
  paid_amount double precision NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  remaining_balance double precision NOT NULL CHECK (remaining_balance >= 0),
  status text NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Paid', 'Paused')),
  note text,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_employee_loans_emp_status
  ON public.employee_loans (emp_id, status);

CREATE INDEX IF NOT EXISTS idx_employee_loans_date
  ON public.employee_loans (loan_date DESC, created_at DESC);

CREATE TABLE IF NOT EXISTS public.loan_repayments (
  id text PRIMARY KEY,
  repayment_id text UNIQUE NOT NULL,
  loan_id text NOT NULL REFERENCES public.employee_loans(loan_id) ON DELETE CASCADE,
  emp_id text NOT NULL,
  payroll_id text,
  month_year text,
  amount double precision NOT NULL CHECK (amount > 0),
  balance_before double precision NOT NULL CHECK (balance_before >= 0),
  balance_after double precision NOT NULL CHECK (balance_after >= 0),
  payment_type text NOT NULL DEFAULT 'payroll_deduction'
    CHECK (payment_type IN ('payroll_deduction', 'manual_payment')),
  note text,
  recorded_by text,
  recorded_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_loan_repayments_loan_id
  ON public.loan_repayments (loan_id, recorded_at DESC);

CREATE INDEX IF NOT EXISTS idx_loan_repayments_emp_id
  ON public.loan_repayments (emp_id, recorded_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_loan_repayments_unique_monthly_payroll
  ON public.loan_repayments (loan_id, month_year)
  WHERE payment_type = 'payroll_deduction' AND month_year IS NOT NULL;

-- 1.6 Accounting Multi-Division, Actual Cash & QR Split
ALTER TABLE IF EXISTS public.income
  ADD COLUMN IF NOT EXISTS division text NOT NULL DEFAULT 'div1',
  ADD COLUMN IF NOT EXISTS actual_cash_amount double precision,
  ADD COLUMN IF NOT EXISTS qr_amount double precision NOT NULL DEFAULT 0;

ALTER TABLE IF EXISTS public.expense
  ADD COLUMN IF NOT EXISTS division text NOT NULL DEFAULT 'div1';

CREATE INDEX IF NOT EXISTS idx_income_date
  ON public.income (date DESC);

CREATE INDEX IF NOT EXISTS idx_expense_date
  ON public.expense (date DESC);

CREATE INDEX IF NOT EXISTS idx_income_date_division
  ON public.income (date DESC, division);

CREATE INDEX IF NOT EXISTS idx_expense_date_division
  ON public.expense (date DESC, division);

-- 1.7 Non-destructive Foreign Keys (`NOT VALID` preserves historical records)
DO $$
DECLARE
  v_has_emp_unique boolean := false;
  v_dup_count bigint := 0;
BEGIN
  IF to_regclass('public.employees') IS NULL THEN
    RETURN;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM pg_index i
    JOIN pg_class c ON c.oid = i.indrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = ANY(i.indkey)
    WHERE n.nspname = 'public'
      AND c.relname = 'employees'
      AND i.indisunique
      AND array_length(i.indkey, 1) = 1
      AND a.attname = 'emp_id'
  ) INTO v_has_emp_unique;

  IF NOT v_has_emp_unique THEN
    SELECT count(*) INTO v_dup_count FROM (
      SELECT emp_id FROM public.employees GROUP BY emp_id HAVING count(*) > 1
    ) d;
    IF v_dup_count = 0 THEN
      ALTER TABLE public.employees ADD CONSTRAINT employees_emp_id_unique UNIQUE (emp_id);
      v_has_emp_unique := true;
    END IF;
  END IF;

  IF v_has_emp_unique THEN
    IF to_regclass('public.attendance') IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM pg_constraint WHERE conname = 'fk_attendance_employee'
    ) THEN
      ALTER TABLE public.attendance
        ADD CONSTRAINT fk_attendance_employee
        FOREIGN KEY (emp_id) REFERENCES public.employees(emp_id)
        ON UPDATE CASCADE NOT VALID;
    END IF;

    IF to_regclass('public.leave_requests') IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM pg_constraint WHERE conname = 'fk_leave_requests_employee'
    ) THEN
      ALTER TABLE public.leave_requests
        ADD CONSTRAINT fk_leave_requests_employee
        FOREIGN KEY (emp_id) REFERENCES public.employees(emp_id)
        ON UPDATE CASCADE NOT VALID;
    END IF;

    IF to_regclass('public.payroll') IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM pg_constraint WHERE conname = 'fk_payroll_employee'
    ) THEN
      ALTER TABLE public.payroll
        ADD CONSTRAINT fk_payroll_employee
        FOREIGN KEY (emp_id) REFERENCES public.employees(emp_id)
        ON UPDATE CASCADE NOT VALID;
    END IF;

    IF to_regclass('public.payroll_history') IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM pg_constraint WHERE conname = 'fk_payroll_history_employee'
    ) THEN
      ALTER TABLE public.payroll_history
        ADD CONSTRAINT fk_payroll_history_employee
        FOREIGN KEY (emp_id) REFERENCES public.employees(emp_id)
        ON UPDATE CASCADE NOT VALID;
    END IF;

    IF to_regclass('public.employee_loans') IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM pg_constraint WHERE conname = 'fk_employee_loans_employee'
    ) THEN
      ALTER TABLE public.employee_loans
        ADD CONSTRAINT fk_employee_loans_employee
        FOREIGN KEY (emp_id) REFERENCES public.employees(emp_id)
        ON UPDATE CASCADE NOT VALID;
    END IF;

    IF to_regclass('public.loan_repayments') IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM pg_constraint WHERE conname = 'fk_loan_repayments_employee'
    ) THEN
      ALTER TABLE public.loan_repayments
        ADD CONSTRAINT fk_loan_repayments_employee
        FOREIGN KEY (emp_id) REFERENCES public.employees(emp_id)
        ON UPDATE CASCADE NOT VALID;
    END IF;
  END IF;
END $$;

-- 1.8 Seed non-secret GPS accuracy default if missing (never seed secret defaults)
INSERT INTO public.settings (config_name, config_value, updated_at)
VALUES ('Max_GPS_Accuracy_Meters', '300', now())
ON CONFLICT (config_name) DO NOTHING;

-- ============================================================================
-- SECTION 2: PERSISTENT SESSIONS & REDACTED EMPLOYEE VIEW
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.app_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash text NOT NULL UNIQUE,
  emp_id text NOT NULL,
  device_id text NOT NULL,
  device_label text,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '90 days'),
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.app_sessions
  ADD COLUMN IF NOT EXISTS device_label text;

ALTER TABLE public.app_sessions
  ALTER COLUMN expires_at SET DEFAULT (now() + interval '90 days');

CREATE INDEX IF NOT EXISTS idx_app_sessions_emp_id
  ON public.app_sessions (emp_id);

CREATE INDEX IF NOT EXISTS idx_app_sessions_expires_at
  ON public.app_sessions (expires_at);

ALTER TABLE public.app_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_sessions FROM anon, authenticated, PUBLIC;

-- Cap any legacy multi-year sessions to sliding 90-day window from now (active devices auto-renew on use)
UPDATE public.app_sessions
SET expires_at = LEAST(expires_at, now() + interval '90 days')
WHERE revoked_at IS NULL
  AND expires_at > now() + interval '90 days';

-- Track PIN brute-force failures per (device_id, phone) and unbound-device global cap
-- Prevents an attacker who knows an Admin's phone number from locking out the Admin's bound device
CREATE TABLE IF NOT EXISTS public.pin_login_attempts (
  attempt_key text PRIMARY KEY,
  failed_attempts integer NOT NULL DEFAULT 0,
  locked_until timestamptz,
  last_attempt_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.pin_login_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pin_login_attempts FROM anon, authenticated, PUBLIC;

-- Seed default QR mode (Dynamic 60s V2 enforced by default unless Admin enables static poster)
INSERT INTO public.settings (config_name, config_value, updated_at)
VALUES ('Office_QR_Allow_Static', 'false', now())
ON CONFLICT (config_name) DO NOTHING;

-- Permanently record bootstrap completion when any employee already exists
INSERT INTO public.settings (config_name, config_value, updated_at)
SELECT 'Bootstrap_Admin_Completed', 'true', now()
WHERE EXISTS (SELECT 1 FROM public.employees)
ON CONFLICT (config_name) DO UPDATE SET config_value = 'true', updated_at = now();

DROP FUNCTION IF EXISTS public.issue_app_session(text, text);

CREATE OR REPLACE FUNCTION public.issue_app_session(
  p_emp_id text,
  p_device_id text,
  p_device_label text DEFAULT NULL
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_raw_token text;
  v_token_hash text;
  v_clean_label text := nullif(btrim(coalesce(p_device_label, '')), '');
BEGIN
  v_raw_token := encode(extensions.gen_random_bytes(32), 'hex');
  v_token_hash := encode(extensions.digest(v_raw_token, 'sha256'), 'hex');

  DELETE FROM public.app_sessions
  WHERE emp_id = p_emp_id
    AND (expires_at <= now() OR (revoked_at IS NOT NULL AND revoked_at < now() - interval '1 day'));

  INSERT INTO public.app_sessions (
    token_hash, emp_id, device_id, device_label, expires_at
  ) VALUES (
    v_token_hash, p_emp_id, p_device_id, left(v_clean_label, 160), now() + interval '90 days'
  );

  RETURN v_raw_token;
END;
$$;

CREATE OR REPLACE FUNCTION public._touch_app_session(
  p_emp_id text,
  p_token_hash text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Sliding 90-day renewal: extend active sessions when < 80 days remain (throttled write)
  UPDATE public.app_sessions
  SET
    last_used_at = now(),
    expires_at = CASE
      WHEN expires_at < now() + interval '80 days' THEN now() + interval '90 days'
      ELSE expires_at
    END
  WHERE emp_id = btrim(p_emp_id)
    AND token_hash = p_token_hash
    AND revoked_at IS NULL
    AND expires_at > now()
    AND (last_used_at < now() - interval '1 hour' OR expires_at < now() + interval '80 days');
END;
$$;

CREATE OR REPLACE FUNCTION public.app_revoke_session(
  p_actor_emp_id text,
  p_actor_token text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_hash text;
BEGIN
  IF coalesce(btrim(p_actor_emp_id), '') = '' OR coalesce(btrim(p_actor_token), '') = '' THEN
    RETURN jsonb_build_object('ok', true);
  END IF;

  v_hash := encode(extensions.digest(btrim(p_actor_token), 'sha256'), 'hex');
  UPDATE public.app_sessions
  SET revoked_at = now()
  WHERE emp_id = btrim(p_actor_emp_id)
    AND token_hash = v_hash
    AND revoked_at IS NULL;

  RETURN jsonb_build_object('ok', true);
END;
$$;

-- List active sessions belonging strictly to the authenticated actor (no raw tokens or hashes returned)
CREATE OR REPLACE FUNCTION public.app_list_own_sessions(
  p_actor_emp_id text,
  p_actor_token text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_token text := btrim(coalesce(p_actor_token, ''));
  v_emp_id text := btrim(coalesce(p_actor_emp_id, ''));
  v_token_hash text;
  v_emp public.employees%ROWTYPE;
  v_sessions jsonb := '[]'::jsonb;
BEGIN
  IF v_emp_id = '' OR v_token = '' THEN
    RETURN jsonb_build_object('ok', false, 'status', 401, 'message', 'ត្រូវការការផ្ទៀងផ្ទាត់គណនី និងសម័យប្រើប្រាស់ (Unauthorized)។');
  END IF;

  v_token_hash := encode(extensions.digest(v_token, 'sha256'), 'hex');

  SELECT e.* INTO v_emp
  FROM public.app_sessions s
  JOIN public.employees e ON e.emp_id = s.emp_id
  WHERE s.emp_id = v_emp_id
    AND s.token_hash = v_token_hash
    AND s.revoked_at IS NULL
    AND s.expires_at > now()
    AND lower(coalesce(e.status, '')) = 'active'
    AND (
      lower(btrim(coalesce(e.role, 'staff'))) = 'admin'
      OR (coalesce(e.bound_device_id, '') <> '' AND s.device_id = e.bound_device_id)
    )
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'status', 401, 'message', 'សម័យប្រើប្រាស់មិនត្រឹមត្រូវ ឬឧបករណ៍មិនត្រូវគ្នា។');
  END IF;

  PERFORM public._touch_app_session(v_emp.emp_id, v_token_hash);

  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', sub.id,
        'device_label', sub.device_label,
        'created_at', sub.created_at,
        'last_used_at', sub.last_used_at,
        'expires_at', sub.expires_at,
        'is_current', sub.is_current
      )
      ORDER BY sub.is_current DESC, sub.last_used_at DESC
    ),
    '[]'::jsonb
  ) INTO v_sessions
  FROM (
    SELECT
      s.id,
      coalesce(nullif(btrim(s.device_label), ''), 'ឧបករណ៍មិនស្គាល់') AS device_label,
      s.created_at,
      s.last_used_at,
      s.expires_at,
      (s.token_hash = v_token_hash) AS is_current
    FROM public.app_sessions s
    WHERE s.emp_id = v_emp.emp_id
      AND s.revoked_at IS NULL
      AND s.expires_at > now()
    ORDER BY (s.token_hash = v_token_hash) DESC, s.last_used_at DESC
  ) sub;

  RETURN jsonb_build_object('ok', true, 'sessions', v_sessions);
END;
$$;

-- Revoke a single active session owned by the authenticated actor (prevents revoking other users' sessions)
CREATE OR REPLACE FUNCTION public.app_revoke_own_session_by_id(
  p_actor_emp_id text,
  p_actor_token text,
  p_session_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_token text := btrim(coalesce(p_actor_token, ''));
  v_emp_id text := btrim(coalesce(p_actor_emp_id, ''));
  v_token_hash text;
  v_emp public.employees%ROWTYPE;
  v_target public.app_sessions%ROWTYPE;
BEGIN
  IF v_emp_id = '' OR v_token = '' THEN
    RETURN jsonb_build_object('ok', false, 'status', 401, 'message', 'ត្រូវការការផ្ទៀងផ្ទាត់គណនី និងសម័យប្រើប្រាស់ (Unauthorized)។');
  END IF;

  IF p_session_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'message', 'មិនបានបញ្ជាក់លេខសម្គាល់សម័យប្រើប្រាស់ទេ។');
  END IF;

  v_token_hash := encode(extensions.digest(v_token, 'sha256'), 'hex');

  SELECT e.* INTO v_emp
  FROM public.app_sessions s
  JOIN public.employees e ON e.emp_id = s.emp_id
  WHERE s.emp_id = v_emp_id
    AND s.token_hash = v_token_hash
    AND s.revoked_at IS NULL
    AND s.expires_at > now()
    AND lower(coalesce(e.status, '')) = 'active'
    AND (
      lower(btrim(coalesce(e.role, 'staff'))) = 'admin'
      OR (coalesce(e.bound_device_id, '') <> '' AND s.device_id = e.bound_device_id)
    )
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'status', 401, 'message', 'សម័យប្រើប្រាស់មិនត្រឹមត្រូវ ឬឧបករណ៍មិនត្រូវគ្នា។');
  END IF;

  SELECT * INTO v_target
  FROM public.app_sessions s
  WHERE s.id = p_session_id
    AND s.emp_id = v_emp.emp_id
    AND s.revoked_at IS NULL
    AND s.expires_at > now()
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'message', 'រកមិនឃើញសម័យប្រើប្រាស់សកម្មនេះ ឬត្រូវបានបិទរួចហើយ។');
  END IF;

  IF v_target.token_hash = v_token_hash THEN
    RETURN jsonb_build_object('ok', false, 'code', 'CANNOT_REVOKE_CURRENT', 'message', 'សូមប្រើប៊ូតុងចាកចេញ (Log Out) ដើម្បីបិទឧបករណ៍បច្ចុប្បន្ន។');
  END IF;

  UPDATE public.app_sessions
  SET revoked_at = now()
  WHERE id = v_target.id
    AND emp_id = v_emp.emp_id
    AND revoked_at IS NULL;

  PERFORM public._insert_server_audit_log(
    v_emp.emp_id,
    v_emp.name,
    coalesce(nullif(btrim(v_emp.role), ''), 'Admin'),
    'REVOKE_DEVICE_SESSION',
    v_emp.emp_id,
    'OK',
    format('បានបិទសម័យប្រើប្រាស់លើឧបករណ៍: %s', coalesce(nullif(btrim(v_target.device_label), ''), 'ឧបករណ៍មិនស្គាល់'))
  );

  RETURN jsonb_build_object('ok', true);
END;
$$;

-- Revoke all other active sessions belonging strictly to the authenticated actor
CREATE OR REPLACE FUNCTION public.app_revoke_other_own_sessions(
  p_actor_emp_id text,
  p_actor_token text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_token text := btrim(coalesce(p_actor_token, ''));
  v_emp_id text := btrim(coalesce(p_actor_emp_id, ''));
  v_token_hash text;
  v_emp public.employees%ROWTYPE;
  v_revoked_count integer := 0;
BEGIN
  IF v_emp_id = '' OR v_token = '' THEN
    RETURN jsonb_build_object('ok', false, 'status', 401, 'message', 'ត្រូវការការផ្ទៀងផ្ទាត់គណនី និងសម័យប្រើប្រាស់ (Unauthorized)។');
  END IF;

  v_token_hash := encode(extensions.digest(v_token, 'sha256'), 'hex');

  SELECT e.* INTO v_emp
  FROM public.app_sessions s
  JOIN public.employees e ON e.emp_id = s.emp_id
  WHERE s.emp_id = v_emp_id
    AND s.token_hash = v_token_hash
    AND s.revoked_at IS NULL
    AND s.expires_at > now()
    AND lower(coalesce(e.status, '')) = 'active'
    AND (
      lower(btrim(coalesce(e.role, 'staff'))) = 'admin'
      OR (coalesce(e.bound_device_id, '') <> '' AND s.device_id = e.bound_device_id)
    )
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'status', 401, 'message', 'សម័យប្រើប្រាស់មិនត្រឹមត្រូវ ឬឧបករណ៍មិនត្រូវគ្នា។');
  END IF;

  UPDATE public.app_sessions
  SET revoked_at = now()
  WHERE emp_id = v_emp.emp_id
    AND token_hash <> v_token_hash
    AND revoked_at IS NULL;

  GET DIAGNOSTICS v_revoked_count = ROW_COUNT;

  IF v_revoked_count > 0 THEN
    PERFORM public._insert_server_audit_log(
      v_emp.emp_id,
      v_emp.name,
      coalesce(nullif(btrim(v_emp.role), ''), 'Admin'),
      'REVOKE_OTHER_DEVICE_SESSIONS',
      v_emp.emp_id,
      'OK',
      format('បានបិទសម័យប្រើប្រាស់ឧបករណ៍ផ្សេងៗទាំងអស់ (%s ឧបករណ៍)', v_revoked_count)
    );
  END IF;

  RETURN jsonb_build_object('ok', true, 'revoked_count', v_revoked_count);
END;
$$;

-- Redacted view (invoker security enforced; server reads via service_role and app reads via `app_fetch_scoped_table`)
CREATE OR REPLACE VIEW public.employees_public
WITH (security_invoker = true) AS
SELECT
  id,
  emp_id,
  name,
  gender,
  position,
  department,
  base_salary,
  salary_type,
  phone,
  email,
  status,
  username,
  role,
  auth_user_id,
  created_at,
  updated_at,
  NULL::text AS bound_device_id,
  bound_device_label,
  device_bound_at,
  shift_assignment,
  (
    login_pin IS NOT NULL
    AND (btrim(login_pin) ~ '^\d{6}$' OR btrim(login_pin) ~ '^\$2[aby]\$')
  ) AS has_pin,
  (bound_device_id IS NOT NULL AND btrim(bound_device_id) <> '') AS is_device_bound
FROM public.employees;

REVOKE ALL ON public.employees_public FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_employees_public()
RETURNS SETOF public.employees_public
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT * FROM public.employees_public ORDER BY emp_id ASC;
$$;

REVOKE ALL ON FUNCTION public.get_employees_public() FROM anon, PUBLIC;

-- ============================================================================
-- SECTION 3: CORE HELPERS & ACTOR SESSION VERIFICATION
-- ============================================================================

CREATE OR REPLACE FUNCTION public.normalize_cambodia_phone(p_raw text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  v_trimmed text := btrim(coalesce(p_raw, ''));
  v_has_plus boolean := left(v_trimmed, 1) = '+';
  v_digits text := regexp_replace(v_trimmed, '\D', '', 'g');
  v_rest text;
BEGIN
  IF v_digits = '' THEN
    RETURN '';
  END IF;

  IF v_has_plus THEN
    IF left(v_digits, 4) = '8550' AND length(v_digits) >= 11 THEN
      RETURN '+855' || substr(v_digits, 5);
    END IF;
    RETURN '+' || v_digits;
  END IF;

  IF left(v_digits, 5) = '00855' THEN
    v_rest := substr(v_digits, 6);
    IF left(v_rest, 1) = '0' THEN
      v_rest := substr(v_rest, 2);
    END IF;
    RETURN '+855' || v_rest;
  END IF;

  IF left(v_digits, 3) = '855' THEN
    v_rest := substr(v_digits, 4);
    IF left(v_rest, 1) = '0' THEN
      v_rest := substr(v_rest, 2);
    END IF;
    RETURN '+855' || v_rest;
  END IF;

  IF left(v_digits, 1) = '0' THEN
    RETURN '+855' || substr(v_digits, 2);
  END IF;

  RETURN '+855' || v_digits;
END;
$$;

CREATE OR REPLACE FUNCTION public.parse_clock_to_seconds(p_clock text)
RETURNS integer
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_m text[];
  v_h integer;
  v_min integer;
  v_sec integer;
  v_period text;
BEGIN
  IF coalesce(btrim(p_clock), '') = '' THEN
    RETURN NULL;
  END IF;

  v_m := regexp_match(btrim(p_clock), '^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$', 'i');
  IF v_m IS NULL THEN
    RETURN NULL;
  END IF;

  v_h := v_m[1]::integer;
  v_min := v_m[2]::integer;
  v_sec := coalesce(nullif(v_m[3], ''), '0')::integer;
  v_period := upper(coalesce(v_m[4], ''));

  IF v_period = 'PM' AND v_h < 12 THEN
    v_h := v_h + 12;
  ELSIF v_period = 'AM' AND v_h = 12 THEN
    v_h := 0;
  END IF;

  IF v_h < 0 OR v_h > 23 OR v_min < 0 OR v_min > 59 OR v_sec < 0 OR v_sec > 59 THEN
    RETURN NULL;
  END IF;

  RETURN v_h * 3600 + v_min * 60 + v_sec;
END;
$$;

CREATE OR REPLACE FUNCTION public.is_verified_bound_actor(
  p_actor_emp_id text,
  p_actor_device_id text,
  p_allowed_roles text[]
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_token text := btrim(coalesce(p_actor_device_id, ''));
  v_token_hash text;
  v_ok boolean := false;
BEGIN
  IF coalesce(btrim(p_actor_emp_id), '') = '' OR v_token = '' THEN
    RETURN false;
  END IF;

  v_token_hash := encode(extensions.digest(v_token, 'sha256'), 'hex');

  SELECT EXISTS (
    SELECT 1
    FROM public.app_sessions s
    JOIN public.employees e ON e.emp_id = s.emp_id
    WHERE s.emp_id = btrim(p_actor_emp_id)
      AND s.token_hash = v_token_hash
      AND s.revoked_at IS NULL
      AND s.expires_at > now()
      AND lower(coalesce(e.status, '')) = 'active'
      AND lower(btrim(coalesce(e.role, 'staff'))) = ANY(p_allowed_roles)
      AND (
        lower(btrim(coalesce(e.role, 'staff'))) = 'admin'
        OR (coalesce(e.bound_device_id, '') <> '' AND s.device_id = e.bound_device_id)
      )
  ) INTO v_ok;

  IF v_ok THEN
    PERFORM public._touch_app_session(p_actor_emp_id, v_token_hash);
  END IF;

  RETURN v_ok;
END;
$$;

CREATE OR REPLACE FUNCTION public.app_actor_has_permission(
  p_actor_emp_id text,
  p_actor_device_id text,
  p_allowed_roles text[],
  p_action_key text DEFAULT NULL,
  p_view_key text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_token text := btrim(coalesce(p_actor_device_id, ''));
  v_token_hash text;
  v_emp public.employees%ROWTYPE;
  v_role text;
  v_custom_raw text;
  v_custom jsonb;
  v_emp_perm jsonb;
BEGIN
  IF coalesce(btrim(p_actor_emp_id), '') = '' OR v_token = '' THEN
    RETURN false;
  END IF;

  v_token_hash := encode(extensions.digest(v_token, 'sha256'), 'hex');

  SELECT e.* INTO v_emp
  FROM public.app_sessions s
  JOIN public.employees e ON e.emp_id = s.emp_id
  WHERE s.emp_id = btrim(p_actor_emp_id)
    AND s.token_hash = v_token_hash
    AND s.revoked_at IS NULL
    AND s.expires_at > now()
    AND lower(coalesce(e.status, '')) = 'active'
    AND (
      lower(btrim(coalesce(e.role, 'staff'))) = 'admin'
      OR (coalesce(e.bound_device_id, '') <> '' AND s.device_id = e.bound_device_id)
    )
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  PERFORM public._touch_app_session(v_emp.emp_id, v_token_hash);
  v_role := lower(btrim(coalesce(v_emp.role, 'staff')));

  IF v_role = 'admin' THEN
    RETURN true;
  END IF;

  IF p_action_key IS NOT NULL OR p_view_key IS NOT NULL THEN
    SELECT config_value INTO v_custom_raw
    FROM public.settings
    WHERE config_name = 'User_Custom_Permissions_Json'
    LIMIT 1;

    IF coalesce(btrim(v_custom_raw), '') <> '' THEN
      BEGIN
        v_custom := v_custom_raw::jsonb;
        v_emp_perm := v_custom -> btrim(p_actor_emp_id);
        IF v_emp_perm IS NOT NULL THEN
          IF p_action_key IS NOT NULL AND (v_emp_perm -> 'actions' ? p_action_key) THEN
            RETURN coalesce((v_emp_perm -> 'actions' ->> p_action_key)::boolean, false);
          END IF;
          IF p_view_key IS NOT NULL AND (v_emp_perm -> 'views' ? p_view_key) THEN
            RETURN coalesce((v_emp_perm -> 'views' ->> p_view_key)::boolean, false);
          END IF;
        END IF;
      EXCEPTION WHEN others THEN
        -- Fall through to role default
      END;
    END IF;
  END IF;

  RETURN (v_role = ANY(p_allowed_roles));
END;
$$;

CREATE OR REPLACE FUNCTION public.verify_actor_session(
  p_actor_emp_id text,
  p_actor_token text,
  p_allowed_roles text[] DEFAULT NULL,
  p_action_key text DEFAULT NULL,
  p_view_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_token text := btrim(coalesce(p_actor_token, ''));
  v_token_hash text;
  v_emp public.employees%ROWTYPE;
  v_role_lower text;
  v_permitted boolean := true;
BEGIN
  IF coalesce(btrim(p_actor_emp_id), '') = '' OR v_token = '' THEN
    RETURN jsonb_build_object(
      'ok', false,
      'status', 401,
      'message', 'ត្រូវការការផ្ទៀងផ្ទាត់គណនី និងសម័យប្រើប្រាស់ (Unauthorized)។'
    );
  END IF;

  v_token_hash := encode(extensions.digest(v_token, 'sha256'), 'hex');

  SELECT e.* INTO v_emp
  FROM public.app_sessions s
  JOIN public.employees e ON e.emp_id = s.emp_id
  WHERE s.emp_id = btrim(p_actor_emp_id)
    AND s.token_hash = v_token_hash
    AND s.revoked_at IS NULL
    AND s.expires_at > now()
    AND lower(coalesce(e.status, '')) = 'active'
    AND (
      lower(btrim(coalesce(e.role, 'staff'))) = 'admin'
      OR (coalesce(e.bound_device_id, '') <> '' AND s.device_id = e.bound_device_id)
    )
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'ok', false,
      'status', 401,
      'message', 'សម័យប្រើប្រាស់មិនត្រឹមត្រូវ ឬឧបករណ៍មិនត្រូវគ្នា។'
    );
  END IF;

  PERFORM public._touch_app_session(v_emp.emp_id, v_token_hash);
  v_role_lower := lower(btrim(coalesce(v_emp.role, 'staff')));

  IF p_allowed_roles IS NOT NULL AND array_length(p_allowed_roles, 1) > 0 THEN
    v_permitted := public.app_actor_has_permission(
      v_emp.emp_id, v_token, p_allowed_roles, p_action_key, p_view_key
    );
    IF NOT v_permitted THEN
      RETURN jsonb_build_object(
        'ok', false,
        'status', 403,
        'message', 'គណនីរបស់អ្នកមិនមានសិទ្ធិប្រើមុខងារនេះទេ។'
      );
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'emp_id', v_emp.emp_id,
    'role', coalesce(v_emp.role, 'Staff'),
    'is_admin', (v_role_lower = 'admin')
  );
END;
$$;

CREATE OR REPLACE FUNCTION public._insert_server_audit_log(
  p_actor_emp_id text,
  p_actor_name text,
  p_actor_role text,
  p_action text,
  p_target text,
  p_result text,
  p_details text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  IF to_regclass('public.audit_log') IS NULL THEN
    RETURN;
  END IF;

  BEGIN
    INSERT INTO public.audit_log (
      timestamp, actor_emp_id, actor_name, actor_role, action, target, result, details
    ) VALUES (
      now(),
      p_actor_emp_id,
      coalesce(nullif(btrim(p_actor_name), ''), p_actor_emp_id),
      coalesce(nullif(btrim(p_actor_role), ''), 'System'),
      coalesce(p_action, ''),
      coalesce(p_target, ''),
      coalesce(p_result, 'OK'),
      p_details
    );
  EXCEPTION WHEN SQLSTATE '23502' THEN
    INSERT INTO public.audit_log (
      id, timestamp, actor_emp_id, actor_name, actor_role, action, target, result, details
    ) VALUES (
      (jsonb_populate_record(NULL::public.audit_log, jsonb_build_object('id', gen_random_uuid()::text))).id,
      now(),
      p_actor_emp_id,
      coalesce(nullif(btrim(p_actor_name), ''), p_actor_emp_id),
      coalesce(nullif(btrim(p_actor_role), ''), 'System'),
      coalesce(p_action, ''),
      coalesce(p_target, ''),
      coalesce(p_result, 'OK'),
      p_details
    );
  END;
END;
$$;

CREATE OR REPLACE FUNCTION public.check_app_bootstrap_status()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count bigint := 0;
  v_has_cols boolean := false;
  v_boot_done text := '';
BEGIN
  SELECT count(*) INTO v_count FROM public.employees;

  SELECT coalesce(config_value, '') INTO v_boot_done
  FROM public.settings
  WHERE config_name = 'Bootstrap_Admin_Completed'
  LIMIT 1;

  SELECT (count(*) = 2) INTO v_has_cols
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'employees'
    AND column_name IN ('login_pin', 'bound_device_id');

  RETURN jsonb_build_object(
    'is_db_empty', (v_count = 0 AND lower(coalesce(btrim(v_boot_done), '')) <> 'true'),
    'missing_schema_columns', (NOT v_has_cols),
    'employee_count', v_count
  );
END;
$$;

-- ============================================================================
-- SECTION 4: AUTHENTICATION, QR VERIFICATION & ADMIN EMPLOYEE RPCs
-- ============================================================================

CREATE OR REPLACE FUNCTION public.verify_employee_pin_login(
  p_phone text,
  p_pin text,
  p_device_id text,
  p_device_label text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_norm_phone text := public.normalize_cambodia_phone(p_phone);
  v_clean_pin text := regexp_replace(coalesce(p_pin, ''), '\D', '', 'g');
  v_clean_device_id text := btrim(coalesce(p_device_id, ''));
  v_emp public.employees%ROWTYPE;
  v_other_emp public.employees%ROWTYPE;
  v_emp_count bigint := 0;
  v_was_unbound boolean := false;
  v_is_known_bound_device boolean := false;
  v_stored_pin text;
  v_pin_matches boolean := false;
  v_needs_pin_upgrade boolean := false;
  v_device_key text;
  v_unbound_key text;
  v_dev_attempt public.pin_login_attempts%ROWTYPE;
  v_unbound_attempt public.pin_login_attempts%ROWTYPE;
  v_next_dev_attempts integer := 0;
  v_next_unbound_attempts integer := 0;
  v_lock_mins integer := 15;
  v_session_token text;
BEGIN
  IF v_norm_phone !~ '^\+[1-9]\d{7,14}$' THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'INVALID_PHONE',
      'message', 'សូមបញ្ចូលលេខទូរស័ព្ទឱ្យបានត្រឹមត្រូវ (ឧ. 012 345 678 ឬ +85512345678)។'
    );
  END IF;

  IF v_clean_pin !~ '^\d{6}$' THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'INVALID_PIN_FORMAT',
      'message', 'សូមបញ្ចូលលេខកូដ PIN ៦ ខ្ទង់ឱ្យបានត្រឹមត្រូវ។'
    );
  END IF;

  IF v_clean_device_id = '' THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'INVALID_DEVICE',
      'message', 'មិនអាចកំណត់អត្តសញ្ញាណឧបករណ៍បានទេ។ សូម Refresh ទំព័រម្តងទៀត។'
    );
  END IF;

  DELETE FROM public.pin_login_attempts
  WHERE last_attempt_at < now() - interval '7 days';

  SELECT count(*) INTO v_emp_count FROM public.employees;
  IF v_emp_count = 0 THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'DB_EMPTY',
      'message', 'តារាង employees ក្នុង Supabase Database នៅទទេ (០ ជួរ)។ សូមចុចប៊ូតុង "បង្កើតគណនី Admin ដំបូង" ខាងក្រោម ដើម្បីចុះឈ្មោះ Admin ចូល Supabase ជាមុនសិន។'
    );
  END IF;

  v_device_key := 'dev:' || v_clean_device_id || ':' || v_norm_phone;
  v_unbound_key := 'unbound:' || v_norm_phone;

  -- Check per-(device_id, phone) lockout FIRST so attackers cannot DoS-lock another user's bound device
  SELECT * INTO v_dev_attempt
  FROM public.pin_login_attempts
  WHERE attempt_key = v_device_key
  LIMIT 1;

  IF FOUND AND v_dev_attempt.locked_until IS NOT NULL AND v_dev_attempt.locked_until > now() THEN
    v_lock_mins := greatest(1, ceil(extract(epoch FROM (v_dev_attempt.locked_until - now())) / 60.0)::integer);
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'PIN_LOCKED',
      'message', format('ឧបករណ៍នេះត្រូវបានចាក់សោបណ្តោះអាសន្នដោយសារបញ្ចូល PIN ខុសច្រើនដង។ សូមរង់ចាំ %s នាទីទៀត ឬទាក់ទង Admin។', v_lock_mins)
    );
  END IF;

  SELECT * INTO v_emp
  FROM public.employees
  WHERE public.normalize_cambodia_phone(phone) = v_norm_phone
  LIMIT 1;

  IF NOT FOUND THEN
    v_next_dev_attempts := coalesce(v_dev_attempt.failed_attempts, 0) + 1;
    INSERT INTO public.pin_login_attempts (attempt_key, failed_attempts, locked_until, last_attempt_at)
    VALUES (
      v_device_key,
      CASE WHEN v_next_dev_attempts >= 5 THEN 0 ELSE v_next_dev_attempts END,
      CASE WHEN v_next_dev_attempts >= 5 THEN now() + interval '15 minutes' ELSE NULL END,
      now()
    )
    ON CONFLICT (attempt_key) DO UPDATE SET
      failed_attempts = EXCLUDED.failed_attempts,
      locked_until = EXCLUDED.locked_until,
      last_attempt_at = now();

    RETURN jsonb_build_object(
      'ok', false,
      'code', 'NOT_FOUND',
      'message', format('រកមិនឃើញគណនីបុគ្គលិកសម្រាប់លេខទូរស័ព្ទ %s ក្នុង Supabase Database ទេ។ សូមពិនិត្យលេខទូរស័ព្ទ ឬទាក់ទង Admin។', v_norm_phone)
    );
  END IF;

  IF lower(coalesce(v_emp.status, '')) <> 'active' THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'INACTIVE',
      'message', 'គណនីបុគ្គលិកនេះត្រូវបានផ្អាកដំណើរការ (Inactive) មិនអាចចូលប្រើបានទេ។'
    );
  END IF;

  v_is_known_bound_device := (coalesce(v_emp.bound_device_id, '') <> '' AND v_emp.bound_device_id = v_clean_device_id);

  -- Only enforce account-level lockout on the user's bound device or global unbound throttling on strangers
  IF v_is_known_bound_device THEN
    IF v_emp.pin_locked_until IS NOT NULL AND v_emp.pin_locked_until > now() THEN
      v_lock_mins := greatest(1, ceil(extract(epoch FROM (v_emp.pin_locked_until - now())) / 60.0)::integer);
      RETURN jsonb_build_object(
        'ok', false,
        'code', 'PIN_LOCKED',
        'message', format('គណនីនេះត្រូវបានចាក់សោបណ្តោះអាសន្នដោយសារបញ្ចូល PIN ខុសច្រើនដង។ សូមរង់ចាំ %s នាទីទៀត ឬទាក់ទង Admin។', v_lock_mins)
      );
    END IF;
  ELSE
    SELECT * INTO v_unbound_attempt
    FROM public.pin_login_attempts
    WHERE attempt_key = v_unbound_key
    LIMIT 1;

    IF FOUND AND v_unbound_attempt.locked_until IS NOT NULL AND v_unbound_attempt.locked_until > now() THEN
      v_lock_mins := greatest(1, ceil(extract(epoch FROM (v_unbound_attempt.locked_until - now())) / 60.0)::integer);
      RETURN jsonb_build_object(
        'ok', false,
        'code', 'PIN_LOCKED',
        'message', format('មានការព្យាយាមបញ្ចូល PIN ខុសច្រើនដងពីឧបករណ៍ផ្សេងៗ។ សូមរង់ចាំ %s នាទីទៀត។', v_lock_mins)
      );
    END IF;
  END IF;

  v_stored_pin := btrim(coalesce(v_emp.login_pin, ''));
  IF v_stored_pin ~ '^\$2[aby]\$' THEN
    v_pin_matches := (crypt(v_clean_pin, v_stored_pin) = v_stored_pin);
  ELSIF v_stored_pin ~ '^\d{6}$' THEN
    v_pin_matches := (v_stored_pin = v_clean_pin);
    v_needs_pin_upgrade := v_pin_matches;
  ELSE
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'NO_PIN_SET',
      'message', format('គណនី %s មិនទាន់បានកំណត់លេខកូដ PIN ៦ ខ្ទង់នៅក្នុង Supabase Database នៅឡើយទេ។ សូមទាក់ទង Admin ដើម្បីកំណត់ PIN ជាមុនសិន។', v_emp.name)
    );
  END IF;

  IF NOT v_pin_matches THEN
    v_next_dev_attempts := coalesce(v_dev_attempt.failed_attempts, 0) + 1;
    INSERT INTO public.pin_login_attempts (attempt_key, failed_attempts, locked_until, last_attempt_at)
    VALUES (
      v_device_key,
      CASE WHEN v_next_dev_attempts >= 5 THEN 0 ELSE v_next_dev_attempts END,
      CASE WHEN v_next_dev_attempts >= 5 THEN now() + interval '15 minutes' ELSE NULL END,
      now()
    )
    ON CONFLICT (attempt_key) DO UPDATE SET
      failed_attempts = EXCLUDED.failed_attempts,
      locked_until = EXCLUDED.locked_until,
      last_attempt_at = now();

    IF v_is_known_bound_device THEN
      IF v_next_dev_attempts >= 5 THEN
        UPDATE public.employees
        SET
          failed_pin_attempts = 0,
          pin_locked_until = now() + interval '15 minutes',
          updated_at = now()
        WHERE id = v_emp.id;

        PERFORM public._insert_server_audit_log(
          v_emp.emp_id, v_emp.name, coalesce(v_emp.role, 'Staff'),
          'PIN_LOCKOUT_TRIGGERED', v_emp.emp_id, 'WARN',
          format('ចាក់សោឧបករណ៍ %s រយៈពេល 15 នាទី (ខុស PIN 5 ដង)', coalesce(nullif(btrim(p_device_label), ''), v_clean_device_id))
        );
      ELSE
        UPDATE public.employees
        SET
          failed_pin_attempts = v_next_dev_attempts,
          pin_locked_until = NULL,
          updated_at = now()
        WHERE id = v_emp.id;
      END IF;
    ELSE
      v_next_unbound_attempts := coalesce(v_unbound_attempt.failed_attempts, 0) + 1;
      INSERT INTO public.pin_login_attempts (attempt_key, failed_attempts, locked_until, last_attempt_at)
      VALUES (
        v_unbound_key,
        CASE WHEN v_next_unbound_attempts >= 12 THEN 0 ELSE v_next_unbound_attempts END,
        CASE WHEN v_next_unbound_attempts >= 12 THEN now() + interval '15 minutes' ELSE NULL END,
        now()
      )
      ON CONFLICT (attempt_key) DO UPDATE SET
        failed_attempts = EXCLUDED.failed_attempts,
        locked_until = EXCLUDED.locked_until,
        last_attempt_at = now();

      IF v_next_unbound_attempts >= 12 THEN
        PERFORM public._insert_server_audit_log(
          v_emp.emp_id, v_emp.name, coalesce(v_emp.role, 'Staff'),
          'PIN_BRUTE_FORCE_ALERT', v_emp.emp_id, 'WARN',
          format('មានការទាយ PIN ខុស 12 ដងពីឧបករណ៍ក្រៅ (%s) សម្រាប់គណនី %s — ឧបករណ៍ពិតនៅតែដំណើរការ', v_clean_device_id, v_emp.emp_id)
        );
      END IF;
    END IF;

    IF v_next_dev_attempts >= 5 THEN
      RETURN jsonb_build_object(
        'ok', false,
        'code', 'PIN_LOCKED',
        'message', 'អ្នកបានបញ្ចូលលេខកូដ PIN ខុស ៥ ដងជាប់គ្នា។ ឧបករណ៍នេះត្រូវបានចាក់សោរយៈពេល ១៥ នាទីដើម្បីសុវត្ថិភាព។'
      );
    END IF;

    RETURN jsonb_build_object(
      'ok', false,
      'code', 'WRONG_PIN',
      'message', format('លេខកូដ PIN ៦ ខ្ទង់មិនត្រឹមត្រូវទេ (នៅសល់ %s ដងទៀតមុនពេលចាក់សោឧបករណ៍នេះ)។', 5 - v_next_dev_attempts)
    );
  END IF;

  IF lower(btrim(coalesce(v_emp.role, 'staff'))) <> 'admin'
    AND coalesce(v_emp.bound_device_id, '') <> ''
    AND v_emp.bound_device_id <> v_clean_device_id THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'DEVICE_LOCKED',
      'message', format('គណនី %s (%s) ត្រូវបានចងភ្ជាប់ជាមួយឧបករណ៍ផ្សេង (%s) រួចហើយ។ សូមទាក់ទង Admin ដើម្បី Reset ឧបករណ៍។',
        v_emp.name, v_emp.emp_id, coalesce(v_emp.bound_device_label, v_emp.bound_device_id))
    );
  END IF;

  IF lower(btrim(coalesce(v_emp.role, 'staff'))) <> 'admin' THEN
    SELECT * INTO v_other_emp
    FROM public.employees
    WHERE emp_id <> v_emp.emp_id
      AND lower(btrim(coalesce(role, 'staff'))) <> 'admin'
      AND bound_device_id = v_clean_device_id
    LIMIT 1;

    IF FOUND THEN
      RETURN jsonb_build_object(
        'ok', false,
        'code', 'DEVICE_USED_BY_OTHER',
        'message', format('ឧបករណ៍នេះត្រូវបានចងភ្ជាប់ជាមួយគណនី %s (%s) រួចហើយ។ មិនអាចប្រើឧបករណ៍តែមួយសម្រាប់បុគ្គលិកផ្សេងទៀតបានទេ។',
          v_other_emp.name, v_other_emp.emp_id)
      );
    END IF;
  END IF;

  v_was_unbound := coalesce(v_emp.bound_device_id, '') = '';

  DELETE FROM public.pin_login_attempts
  WHERE attempt_key IN (v_device_key, v_unbound_key);

  IF v_was_unbound OR v_needs_pin_upgrade OR coalesce(v_emp.failed_pin_attempts, 0) > 0 OR v_emp.pin_locked_until IS NOT NULL THEN
    UPDATE public.employees
    SET
      bound_device_id = CASE WHEN v_was_unbound THEN v_clean_device_id ELSE bound_device_id END,
      bound_device_label = CASE WHEN v_was_unbound THEN p_device_label ELSE bound_device_label END,
      device_bound_at = CASE WHEN v_was_unbound THEN now() ELSE device_bound_at END,
      login_pin = CASE WHEN v_needs_pin_upgrade THEN crypt(v_clean_pin, gen_salt('bf')) ELSE login_pin END,
      failed_pin_attempts = 0,
      pin_locked_until = NULL,
      updated_at = now()
    WHERE id = v_emp.id
    RETURNING * INTO v_emp;
  END IF;

  v_session_token := public.issue_app_session(v_emp.emp_id, v_clean_device_id, p_device_label);

  RETURN jsonb_build_object(
    'ok', true,
    'was_unbound', v_was_unbound,
    'session_token', v_session_token,
    'employee', jsonb_build_object(
      'id', v_emp.id,
      'emp_id', v_emp.emp_id,
      'name', v_emp.name,
      'gender', coalesce(v_emp.gender, 'Male'),
      'department', coalesce(v_emp.department, 'រដ្ឋបាល & ធនធានមនុស្ស'),
      'position', coalesce(v_emp.position, ''),
      'role', coalesce(v_emp.role, 'Staff'),
      'base_salary', coalesce(v_emp.base_salary, 0),
      'salary_type', coalesce(v_emp.salary_type, 'KHR'),
      'status', CASE WHEN lower(coalesce(v_emp.status, '')) = 'active' THEN 'Active' ELSE 'Inactive' END,
      'phone', coalesce(v_emp.phone, ''),
      'username', coalesce(v_emp.username, v_emp.emp_id),
      'email', coalesce(v_emp.email, ''),
      'auth_user_id', v_emp.auth_user_id,
      'bound_device_id', v_emp.bound_device_id,
      'bound_device_label', v_emp.bound_device_label,
      'device_bound_at', v_emp.device_bound_at,
      'is_device_bound', true,
      'shift_assignment', coalesce(v_emp.shift_assignment, 'shift1'),
      'has_pin', true
    )
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.bootstrap_first_admin(
  p_name text,
  p_phone text,
  p_pin text,
  p_device_id text,
  p_device_label text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_clean_name text := btrim(coalesce(p_name, ''));
  v_norm_phone text := public.normalize_cambodia_phone(p_phone);
  v_clean_pin text := regexp_replace(coalesce(p_pin, ''), '\D', '', 'g');
  v_count bigint := 0;
  v_boot_done text := '';
  v_emp public.employees%ROWTYPE;
  v_session_token text;
BEGIN
  IF v_clean_name = '' THEN
    RETURN jsonb_build_object('ok', false, 'message', 'សូមបញ្ចូលឈ្មោះ Admin ជាមុនសិន។');
  END IF;
  IF v_norm_phone !~ '^\+[1-9]\d{7,14}$' THEN
    RETURN jsonb_build_object('ok', false, 'message', 'សូមបញ្ចូលលេខទូរស័ព្ទឱ្យបានត្រឹមត្រូវ (ឧ. 017 253 063)។');
  END IF;
  IF v_clean_pin !~ '^\d{6}$' THEN
    RETURN jsonb_build_object('ok', false, 'message', 'សូមបញ្ចូលលេខកូដ PIN ៦ ខ្ទង់ (0-9)។');
  END IF;

  LOCK TABLE public.employees IN SHARE ROW EXCLUSIVE MODE;

  SELECT coalesce(config_value, '') INTO v_boot_done
  FROM public.settings
  WHERE config_name = 'Bootstrap_Admin_Completed'
  LIMIT 1;

  IF lower(btrim(v_boot_done)) = 'true' THEN
    RETURN jsonb_build_object('ok', false, 'message', 'មុខងារបង្កើត Admin ដំបូងត្រូវបានបិទជាអចិន្ត្រៃយ៍រួចហើយ — សូម Log in តាមទម្រង់ធម្មតា។');
  END IF;

  SELECT count(*) INTO v_count FROM public.employees;
  IF v_count > 0 THEN
    INSERT INTO public.settings (config_name, config_value, updated_at)
    VALUES ('Bootstrap_Admin_Completed', 'true', now())
    ON CONFLICT (config_name) DO UPDATE SET config_value = 'true', updated_at = now();

    RETURN jsonb_build_object('ok', false, 'message', 'មានគណនីក្នុង Supabase Database រួចហើយ — សូម Log in តាមទម្រង់ធម្មតា។');
  END IF;

  INSERT INTO public.employees (
    id, emp_id, name, department, position, role, base_salary, salary_type,
    status, phone, login_pin, bound_device_id, bound_device_label, device_bound_at
  ) VALUES (
    gen_random_uuid(), 'EMP-1001', v_clean_name, 'រដ្ឋបាល & ធនធានមនុស្ស',
    'អភិបាលប្រព័ន្ធ (Admin)', 'Admin', 0, 'KHR',
    'active', btrim(p_phone), crypt(v_clean_pin, gen_salt('bf')), p_device_id, p_device_label, now()
  )
  RETURNING * INTO v_emp;

  INSERT INTO public.settings (config_name, config_value, updated_at)
  VALUES ('Bootstrap_Admin_Completed', 'true', now())
  ON CONFLICT (config_name) DO UPDATE SET config_value = 'true', updated_at = now();

  v_session_token := public.issue_app_session(v_emp.emp_id, v_emp.bound_device_id, p_device_label);

  RETURN jsonb_build_object(
    'ok', true,
    'session_token', v_session_token,
    'employee', jsonb_build_object(
      'id', v_emp.id,
      'emp_id', v_emp.emp_id,
      'name', v_emp.name,
      'gender', coalesce(v_emp.gender, 'Male'),
      'department', coalesce(v_emp.department, 'រដ្ឋបាល & ធនធានមនុស្ស'),
      'position', coalesce(v_emp.position, ''),
      'role', 'Admin',
      'base_salary', coalesce(v_emp.base_salary, 0),
      'salary_type', coalesce(v_emp.salary_type, 'KHR'),
      'status', 'Active',
      'phone', coalesce(v_emp.phone, ''),
      'username', coalesce(v_emp.username, v_emp.emp_id),
      'email', coalesce(v_emp.email, ''),
      'bound_device_id', v_emp.bound_device_id,
      'bound_device_label', v_emp.bound_device_label,
      'device_bound_at', v_emp.device_bound_at,
      'is_device_bound', true,
      'shift_assignment', coalesce(v_emp.shift_assignment, 'shift1'),
      'has_pin', true
    )
  );
END;
$$;

CREATE OR REPLACE FUNCTION public._verify_office_qr_secret_internal(p_qr_raw text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_trimmed text := btrim(coalesce(p_qr_raw, ''));
  v_prefix_v1 text := 'SMARTATTEND:OFFICE:V1:';
  v_prefix_v2 text := 'SMARTATTEND:OFFICE:V2:';
  v_v2_body text := '';
  v_v2_parts text[];
  v_v2_bucket bigint;
  v_cur_bucket bigint;
  v_v2_sig text := '';
  v_expected_sig text := '';
  v_scanned_secret text := '';
  v_expected_secret text := '';
  v_allow_static text := 'false';
  v_json jsonb;
BEGIN
  IF v_trimmed = '' THEN
    RETURN jsonb_build_object(
      'matched', false,
      'reason', 'QR Code នេះមិនមែនជា QR Code ប្រព័ន្ធវត្តមានការិយាល័យទេ។'
    );
  END IF;

  SELECT btrim(coalesce(config_value, '')) INTO v_expected_secret
  FROM public.settings
  WHERE config_name = 'Office_QR_Secret'
  LIMIT 1;

  IF coalesce(v_expected_secret, '') = '' THEN
    RETURN jsonb_build_object(
      'matched', false,
      'reason', 'មិនទាន់បានកំណត់ Office QR Secret នៅក្នុង Settings ទេ។ សូមឱ្យ Admin បង្កើត QR Code ការិយាល័យជាមុនសិន។'
    );
  END IF;

  -- Dynamic Rotating QR (V2): SMARTATTEND:OFFICE:V2:<bucket_60s>:<hmac_sha256_24hex>
  IF left(v_trimmed, length(v_prefix_v2)) = v_prefix_v2 THEN
    v_v2_body := btrim(substr(v_trimmed, length(v_prefix_v2) + 1));
    v_v2_parts := string_to_array(v_v2_body, ':');
    IF array_length(v_v2_parts, 1) <> 2
       OR v_v2_parts[1] !~ '^\d+$'
       OR lower(v_v2_parts[2]) !~ '^[a-f0-9]{16,64}$' THEN
      RETURN jsonb_build_object(
        'matched', false,
        'reason', 'ទម្រង់ Dynamic QR Code មិនត្រឹមត្រូវទេ។'
      );
    END IF;

    v_v2_bucket := v_v2_parts[1]::bigint;
    v_v2_sig := lower(v_v2_parts[2]);
    v_cur_bucket := floor(extract(epoch FROM now()) / 60.0)::bigint;

    -- Tighter Dynamic QR window: [bucket_start - 15s clock skew, bucket_end + 30s scan grace] (~105s max)
    IF extract(epoch FROM now()) < (v_v2_bucket::double precision * 60.0 - 15.0)
       OR extract(epoch FROM now()) > ((v_v2_bucket::double precision + 1.0) * 60.0 + 30.0) THEN
      IF abs(v_cur_bucket - v_v2_bucket) <= 15 THEN
        RETURN jsonb_build_object(
          'matched', false,
          'reason', 'QR Code នេះផុតកំណត់ហើយ (លើស ៦០ វិនាទី)។ សូមស្កេន QR Code ថ្មីលើអេក្រង់នៅការិយាល័យ។'
        );
      END IF;
      RETURN jsonb_build_object(
        'matched', false,
        'reason', 'Dynamic QR Code មិនត្រឹមត្រូវ ឬផុតកំណត់យូរហើយ។'
      );
    END IF;

    v_expected_sig := left(
      encode(
        extensions.hmac(
          convert_to('V2:' || v_v2_bucket::text, 'UTF8'),
          convert_to(v_expected_secret, 'UTF8'),
          'sha256'
        ),
        'hex'
      ),
      length(v_v2_sig)
    );

    IF length(v_v2_sig) < 24 OR v_v2_sig <> v_expected_sig THEN
      RETURN jsonb_build_object(
        'matched', false,
        'reason', 'QR Code នេះមិនត្រូវនឹង Office QR Secret បច្ចុប្បន្នទេ។'
      );
    END IF;

    RETURN jsonb_build_object(
      'matched', true,
      'reason', NULL
    );
  END IF;

  -- Legacy Static Poster QR (V1 or JSON)
  IF left(v_trimmed, length(v_prefix_v1)) = v_prefix_v1 THEN
    v_scanned_secret := btrim(substr(v_trimmed, length(v_prefix_v1) + 1));
  ELSIF left(v_trimmed, 1) = '{' THEN
    BEGIN
      v_json := v_trimmed::jsonb;
      IF coalesce(v_json->>'type', '') = 'SMARTATTEND_OFFICE' THEN
        v_scanned_secret := btrim(coalesce(v_json->>'secret', ''));
      END IF;
    EXCEPTION WHEN others THEN
      v_scanned_secret := '';
    END;
  END IF;

  IF v_scanned_secret = '' THEN
    RETURN jsonb_build_object(
      'matched', false,
      'reason', 'QR Code នេះមិនមែនជា QR Code ប្រព័ន្ធវត្តមានការិយាល័យទេ។'
    );
  END IF;

  SELECT btrim(coalesce(config_value, '')) INTO v_allow_static
  FROM public.settings
  WHERE config_name = 'Office_QR_Allow_Static'
  LIMIT 1;

  IF lower(coalesce(v_allow_static, 'false')) <> 'true' THEN
    RETURN jsonb_build_object(
      'matched', false,
      'reason', 'ប្រព័ន្ធតម្រូវឱ្យស្កេន Dynamic QR (ប្តូររៀងរាល់ ៦០ វិនាទី)។ សូមស្កេន QR លើអេក្រង់នៅការិយាល័យ ឬឱ្យ Admin បើក Static Poster ក្នុង Settings។'
    );
  END IF;

  IF v_scanned_secret <> v_expected_secret THEN
    RETURN jsonb_build_object(
      'matched', false,
      'reason', 'QR Code នេះចាស់ ឬត្រូវបានផ្លាស់ប្តូរថ្មីហើយ។ សូមស្កេន QR Code បច្ចុប្បន្ននៅការិយាល័យ។'
    );
  END IF;

  RETURN jsonb_build_object(
    'matched', true,
    'reason', NULL
  );
END;
$$;

DROP FUNCTION IF EXISTS public.verify_office_qr_secret(text);

CREATE OR REPLACE FUNCTION public.verify_office_qr_secret(
  p_actor_emp_id text,
  p_actor_device_id text,
  p_qr_raw text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  IF NOT public.is_verified_bound_actor(
    p_actor_emp_id,
    p_actor_device_id,
    ARRAY['admin', 'manager', 'finance', 'staff']
  ) THEN
    RETURN jsonb_build_object(
      'matched', false,
      'reason', 'សម័យប្រើប្រាស់មិនត្រឹមត្រូវ ឬឧបករណ៍មិនត្រូវគ្នា (Unauthorized)។'
    );
  END IF;

  RETURN public._verify_office_qr_secret_internal(p_qr_raw);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_get_secret_settings(
  p_actor_emp_id text,
  p_actor_device_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_qr text := '';
  v_tg_token text := '';
  v_acc_tg_token text := '';
BEGIN
  IF NOT public.is_verified_bound_actor(p_actor_emp_id, p_actor_device_id, ARRAY['admin']) THEN
    RETURN jsonb_build_object('ok', false, 'message', 'មានតែ Admin ដែលបានផ្ទៀងផ្ទាត់ឧបករណ៍ប៉ុណ្ណោះដែលអាចអានការកំណត់សម្ងាត់បាន។');
  END IF;

  SELECT coalesce(config_value, '') INTO v_qr FROM public.settings WHERE config_name = 'Office_QR_Secret' LIMIT 1;
  SELECT coalesce(config_value, '') INTO v_tg_token FROM public.settings WHERE config_name = 'Telegram_Bot_Token' LIMIT 1;
  SELECT coalesce(config_value, '') INTO v_acc_tg_token FROM public.settings WHERE config_name = 'Accounting_Telegram_Bot_Token' LIMIT 1;

  RETURN jsonb_build_object(
    'ok', true,
    'Office_QR_Secret', coalesce(v_qr, ''),
    'Telegram_Bot_Token', coalesce(v_tg_token, ''),
    'Accounting_Telegram_Bot_Token', coalesce(v_acc_tg_token, '')
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_upsert_secret_setting(
  p_actor_emp_id text,
  p_actor_device_id text,
  p_config_name text,
  p_config_value text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_verified_bound_actor(p_actor_emp_id, p_actor_device_id, ARRAY['admin']) THEN
    RETURN jsonb_build_object('ok', false, 'message', 'អ្នកមិនមានសិទ្ធិកែប្រែការកំណត់សម្ងាត់ទេ។');
  END IF;

  IF p_config_name NOT IN ('Office_QR_Secret', 'Telegram_Bot_Token', 'Accounting_Telegram_Bot_Token') THEN
    RETURN jsonb_build_object('ok', false, 'message', 'Invalid secret key name.');
  END IF;

  INSERT INTO public.settings (config_name, config_value, updated_at)
  VALUES (p_config_name, coalesce(p_config_value, ''), now())
  ON CONFLICT (config_name)
  DO UPDATE SET
    config_value = EXCLUDED.config_value,
    updated_at = now();

  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_upsert_employee(
  p_actor_emp_id text,
  p_actor_device_id text,
  p_is_create boolean,
  p_emp_id text,
  p_name text,
  p_gender text,
  p_department text,
  p_position text,
  p_role text,
  p_base_salary double precision,
  p_salary_type text,
  p_status text,
  p_phone text,
  p_email text,
  p_username text,
  p_shift_assignment text,
  p_login_pin text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_actor public.employees%ROWTYPE;
  v_existing public.employees%ROWTYPE;
  v_clean_pin text := regexp_replace(coalesce(p_login_pin, ''), '\D', '', 'g');
  v_norm_status text := CASE WHEN lower(coalesce(p_status, 'active')) = 'active' THEN 'active' ELSE 'inactive' END;
  v_saved public.employees%ROWTYPE;
BEGIN
  IF NOT public.app_actor_has_permission(
    p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager'],
    CASE WHEN p_is_create THEN 'emp_add' ELSE 'emp_edit' END, NULL
  ) THEN
    RETURN jsonb_build_object('ok', false, 'message', 'អ្នកមិនមានសិទ្ធិគ្រប់គ្រងព័ត៌មានបុគ្គលិកទេ។');
  END IF;

  SELECT * INTO v_actor
  FROM public.employees
  WHERE emp_id = btrim(p_actor_emp_id)
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'message', 'អ្នកមិនមានសិទ្ធិគ្រប់គ្រងព័ត៌មានបុគ្គលិកទេ។');
  END IF;

  IF lower(btrim(coalesce(v_actor.role, ''))) <> 'admin' AND lower(btrim(coalesce(p_role, 'staff'))) IN ('admin', 'manager') THEN
    RETURN jsonb_build_object('ok', false, 'message', 'មានតែ Admin ប៉ុណ្ណោះដែលមានសិទ្ធិកំណត់តួនាទី Admin ឬ Manager។');
  END IF;

  IF p_is_create THEN
    IF v_clean_pin !~ '^\d{6}$' THEN
      RETURN jsonb_build_object('ok', false, 'message', 'សូមបញ្ចូលលេខកូដ PIN ៦ ខ្ទង់ (0-9)។');
    END IF;

    INSERT INTO public.employees (
      id, emp_id, name, gender, department, position, role, base_salary,
      salary_type, status, phone, email, username, shift_assignment, login_pin,
      failed_pin_attempts, pin_locked_until
    ) VALUES (
      gen_random_uuid(), p_emp_id, btrim(p_name), coalesce(p_gender, 'Male'),
      p_department, p_position, p_role, coalesce(p_base_salary, 0),
      coalesce(p_salary_type, 'KHR'), v_norm_status, btrim(p_phone),
      nullif(btrim(coalesce(p_email, '')), ''), nullif(btrim(coalesce(p_username, '')), ''),
      coalesce(p_shift_assignment, 'shift1'), crypt(v_clean_pin, gen_salt('bf')),
      0, NULL
    )
    RETURNING * INTO v_saved;
  ELSE
    SELECT * INTO v_existing FROM public.employees WHERE emp_id = p_emp_id LIMIT 1;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('ok', false, 'message', 'រកមិនឃើញបុគ្គលិកនេះក្នុង Supabase ទេ។');
    END IF;

    IF lower(btrim(coalesce(v_actor.role, ''))) <> 'admin' AND lower(btrim(coalesce(v_existing.role, ''))) IN ('admin', 'manager') THEN
      RETURN jsonb_build_object('ok', false, 'message', 'មានតែ Admin ប៉ុណ្ណោះដែលមានសិទ្ធិកែប្រែគណនី Admin ឬ Manager។');
    END IF;

    IF v_clean_pin <> '' AND v_clean_pin !~ '^\d{6}$' THEN
      RETURN jsonb_build_object('ok', false, 'message', 'លេខកូដ PIN ត្រូវតែជាលេខ ៦ ខ្ទង់ (0-9)។');
    END IF;

    UPDATE public.employees
    SET
      name = btrim(p_name),
      gender = coalesce(p_gender, gender),
      department = p_department,
      position = p_position,
      role = p_role,
      base_salary = coalesce(p_base_salary, 0),
      salary_type = coalesce(p_salary_type, salary_type),
      status = v_norm_status,
      phone = btrim(p_phone),
      email = nullif(btrim(coalesce(p_email, '')), ''),
      username = nullif(btrim(coalesce(p_username, '')), ''),
      shift_assignment = coalesce(p_shift_assignment, shift_assignment),
      login_pin = CASE WHEN v_clean_pin ~ '^\d{6}$' THEN crypt(v_clean_pin, gen_salt('bf')) ELSE login_pin END,
      failed_pin_attempts = CASE WHEN v_clean_pin ~ '^\d{6}$' THEN 0 ELSE failed_pin_attempts END,
      pin_locked_until = CASE WHEN v_clean_pin ~ '^\d{6}$' THEN NULL ELSE pin_locked_until END,
      updated_at = now()
    WHERE emp_id = p_emp_id
    RETURNING * INTO v_saved;

    IF v_norm_status <> 'active' THEN
      UPDATE public.app_sessions
      SET revoked_at = now()
      WHERE emp_id = p_emp_id AND revoked_at IS NULL;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'id', v_saved.id,
    'has_pin', (
      v_saved.login_pin IS NOT NULL
      AND (btrim(v_saved.login_pin) ~ '^\d{6}$' OR btrim(v_saved.login_pin) ~ '^\$2[aby]\$')
    )
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_reset_employee_device(
  p_actor_emp_id text,
  p_actor_device_id text,
  p_target_emp_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.app_actor_has_permission(
    p_actor_emp_id, p_actor_device_id, ARRAY['admin'], 'emp_reset_device', NULL
  ) THEN
    RETURN jsonb_build_object('ok', false, 'message', 'មានតែ Admin ប៉ុណ្ណោះដែលមានសិទ្ធិ Reset ឧបករណ៍បុគ្គលិក។');
  END IF;

  UPDATE public.employees
  SET
    bound_device_id = NULL,
    bound_device_label = NULL,
    device_bound_at = NULL,
    updated_at = now()
  WHERE emp_id = p_target_emp_id;

  UPDATE public.app_sessions
  SET revoked_at = now()
  WHERE emp_id = p_target_emp_id AND revoked_at IS NULL;

  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_delete_employee(
  p_actor_emp_id text,
  p_actor_device_id text,
  p_target_emp_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.app_actor_has_permission(
    p_actor_emp_id, p_actor_device_id, ARRAY['admin'], 'emp_delete', NULL
  ) THEN
    RETURN jsonb_build_object('ok', false, 'message', 'មានតែ Admin ប៉ុណ្ណោះដែលមានសិទ្ធិលុបបុគ្គលិក។');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.employees WHERE emp_id = p_target_emp_id) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'message', 'រកមិនឃើញបុគ្គលិកនេះនៅក្នុងប្រព័ន្ធទេ។');
  END IF;

  BEGIN
    DELETE FROM public.employees WHERE emp_id = p_target_emp_id;
  EXCEPTION
    WHEN foreign_key_violation THEN
      RETURN jsonb_build_object(
        'ok', false,
        'code', 'FK_CONSTRAINT',
        'message', 'មិនអាចលុបបុគ្គលិកនេះជាអចិន្ត្រៃយ៍បានទេ ព្រោះមានប្រវត្តិវត្តមាន ច្បាប់ ប្រាក់ខែ ឬកម្ចីជាប់ពាក់ព័ន្ធ — សូមប្ដូរស្ថានភាពទៅជា Inactive ជំនួសវិញ។'
      );
  END;

  UPDATE public.app_sessions
  SET revoked_at = now()
  WHERE emp_id = p_target_emp_id AND revoked_at IS NULL;

  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.change_own_employee_pin(
  p_actor_emp_id text,
  p_actor_token text,
  p_current_pin text,
  p_new_pin text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_auth jsonb;
  v_clean_current text := regexp_replace(coalesce(p_current_pin, ''), '\D', '', 'g');
  v_clean_new text := regexp_replace(coalesce(p_new_pin, ''), '\D', '', 'g');
  v_emp public.employees%ROWTYPE;
  v_stored_pin text;
  v_pin_matches boolean := false;
  v_next_attempts integer := 0;
  v_lock_mins integer := 15;
BEGIN
  v_auth := public.verify_actor_session(p_actor_emp_id, p_actor_token, NULL, NULL, NULL);
  IF NOT coalesce((v_auth ->> 'ok')::boolean, false) THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'UNAUTHORIZED',
      'message', coalesce(v_auth ->> 'message', 'សម័យប្រើប្រាស់មិនត្រឹមត្រូវ ឬឧបករណ៍មិនត្រូវគ្នា។')
    );
  END IF;

  IF v_clean_current !~ '^\d{6}$' THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'INVALID_CURRENT_PIN',
      'message', 'សូមបញ្ចូលលេខកូដ PIN បច្ចុប្បន្ន ៦ ខ្ទង់ឱ្យបានត្រឹមត្រូវ។'
    );
  END IF;

  IF v_clean_new !~ '^\d{6}$' THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'INVALID_NEW_PIN',
      'message', 'លេខកូដ PIN ថ្មីត្រូវតែមាន ៦ ខ្ទង់ជាលេខប៉ុណ្ណោះ។'
    );
  END IF;

  IF v_clean_new = v_clean_current THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'SAME_PIN',
      'message', 'លេខកូដ PIN ថ្មីត្រូវតែខុសពីលេខកូដ PIN បច្ចុប្បន្ន។'
    );
  END IF;

  SELECT * INTO v_emp
  FROM public.employees
  WHERE emp_id = btrim(p_actor_emp_id)
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'NOT_FOUND',
      'message', 'រកមិនឃើញគណនីបុគ្គលិកនេះទេ។'
    );
  END IF;

  IF v_emp.pin_locked_until IS NOT NULL AND v_emp.pin_locked_until > now() THEN
    v_lock_mins := greatest(1, ceil(extract(epoch FROM (v_emp.pin_locked_until - now())) / 60.0)::integer);
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'PIN_LOCKED',
      'message', format('គណនីត្រូវបានចាក់សោបណ្តោះអាសន្នដោយសារបញ្ចូល PIN ខុសច្រើនដង។ សូមរង់ចាំ %s នាទីទៀត។', v_lock_mins)
    );
  END IF;

  v_stored_pin := btrim(coalesce(v_emp.login_pin, ''));
  IF v_stored_pin ~ '^\$2[aby]\$' THEN
    v_pin_matches := (crypt(v_clean_current, v_stored_pin) = v_stored_pin);
  ELSIF v_stored_pin ~ '^\d{6}$' THEN
    v_pin_matches := (v_stored_pin = v_clean_current);
  ELSE
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'NO_PIN_SET',
      'message', 'គណនីនេះមិនទាន់មានលេខកូដ PIN នៅក្នុងប្រព័ន្ធទេ។ សូមទាក់ទង Admin។'
    );
  END IF;

  IF NOT v_pin_matches THEN
    v_next_attempts := coalesce(v_emp.failed_pin_attempts, 0) + 1;
    IF v_next_attempts >= 5 THEN
      UPDATE public.employees
      SET
        failed_pin_attempts = 0,
        pin_locked_until = now() + interval '15 minutes',
        updated_at = now()
      WHERE id = v_emp.id;

      PERFORM public._insert_server_audit_log(
        v_emp.emp_id, v_emp.name, coalesce(v_emp.role, 'Staff'),
        'CHANGE_OWN_PIN_LOCKOUT', v_emp.emp_id, 'WARN',
        'ចាក់សោប្តូរ PIN រយៈពេល 15 នាទី ដោយសារបញ្ចូល PIN ចាស់ខុស 5 ដង'
      );

      RETURN jsonb_build_object(
        'ok', false,
        'code', 'PIN_LOCKED',
        'message', 'អ្នកបានបញ្ចូលលេខកូដ PIN ចាស់ខុស ៥ ដងជាប់គ្នា។ សូមរង់ចាំ ១៥ នាទីទៀត។'
      );
    ELSE
      UPDATE public.employees
      SET
        failed_pin_attempts = v_next_attempts,
        updated_at = now()
      WHERE id = v_emp.id;

      RETURN jsonb_build_object(
        'ok', false,
        'code', 'WRONG_CURRENT_PIN',
        'message', format('លេខកូដ PIN បច្ចុប្បន្នមិនត្រឹមត្រូវទេ (នៅសល់ %s ដងទៀត)។', 5 - v_next_attempts)
      );
    END IF;
  END IF;

  UPDATE public.employees
  SET
    login_pin = crypt(v_clean_new, gen_salt('bf')),
    failed_pin_attempts = 0,
    pin_locked_until = NULL,
    updated_at = now()
  WHERE id = v_emp.id;

  PERFORM public._insert_server_audit_log(
    v_emp.emp_id, v_emp.name, coalesce(v_emp.role, 'Staff'),
    'CHANGE_OWN_PIN', v_emp.emp_id, 'OK',
    'បុគ្គលិកបានផ្លាស់ប្តូរលេខកូដ PIN ផ្ទាល់ខ្លួនដោយជោគជ័យ'
  );

  RETURN jsonb_build_object(
    'ok', true,
    'code', 'PIN_UPDATED',
    'message', 'បានផ្លាស់ប្តូរលេខកូដ PIN ថ្មីដោយជោគជ័យ។'
  );
END;
$$;

-- ============================================================================
-- SECTION 5: SCOPED READ & OPERATIONAL WRITE RPCs
-- ============================================================================

CREATE OR REPLACE FUNCTION public.app_fetch_scoped_table(
  p_actor_emp_id text,
  p_actor_device_id text,
  p_table text,
  p_limit integer DEFAULT 500,
  p_from_date text DEFAULT NULL,
  p_to_date text DEFAULT NULL,
  p_filter_id text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_limit integer := greatest(1, least(coalesce(p_limit, 500), 2500));
  v_rows jsonb := '[]'::jsonb;
  v_all boolean := false;
BEGIN
  IF NOT public.is_verified_bound_actor(
    p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager', 'finance', 'staff']
  ) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'message', 'សម័យប្រើប្រាស់មិនត្រឹមត្រូវ ឬឧបករណ៍មិនត្រូវគ្នា។');
  END IF;

  IF p_table = 'employees' THEN
    v_all :=
      public.app_actor_has_permission(p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager', 'finance'], NULL, 'employees')
      OR public.app_actor_has_permission(p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager', 'finance'], NULL, 'payroll')
      OR public.app_actor_has_permission(p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager'], 'emp_edit', NULL)
      OR public.app_actor_has_permission(p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager'], 'emp_add', NULL)
      OR public.app_actor_has_permission(p_actor_emp_id, p_actor_device_id, ARRAY['admin'], NULL, 'settings');

    SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_rows
    FROM (
      SELECT
        id,
        emp_id,
        name,
        gender,
        position,
        department,
        CASE WHEN v_all OR emp_id = btrim(p_actor_emp_id) THEN base_salary ELSE 0::double precision END AS base_salary,
        salary_type,
        CASE WHEN v_all OR emp_id = btrim(p_actor_emp_id) THEN phone ELSE ''::text END AS phone,
        CASE WHEN v_all OR emp_id = btrim(p_actor_emp_id) THEN email ELSE ''::text END AS email,
        status,
        username,
        role,
        auth_user_id,
        created_at,
        updated_at,
        NULL::text AS bound_device_id,
        bound_device_label,
        device_bound_at,
        shift_assignment,
        (
          login_pin IS NOT NULL
          AND (btrim(login_pin) ~ '^\d{6}$' OR btrim(login_pin) ~ '^\$2[aby]\$')
        ) AS has_pin,
        (bound_device_id IS NOT NULL AND btrim(bound_device_id) <> '') AS is_device_bound
      FROM public.employees
      ORDER BY emp_id ASC
      LIMIT v_limit
    ) t;
    RETURN jsonb_build_object('ok', true, 'rows', v_rows);
  END IF;

  IF p_table = 'departments' THEN
    SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_rows
    FROM (
      SELECT * FROM public.departments ORDER BY dept_name ASC LIMIT v_limit
    ) t;
    RETURN jsonb_build_object('ok', true, 'rows', v_rows);
  END IF;

  IF p_table = 'attendance' THEN
    v_all :=
      public.app_actor_has_permission(p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager', 'finance'], NULL, 'dashboard')
      OR public.app_actor_has_permission(p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager', 'finance'], NULL, 'reports')
      OR public.app_actor_has_permission(p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager'], 'payroll_generate', NULL)
      OR public.app_actor_has_permission(p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager'], 'dayoff_manage', NULL)
      OR public.app_actor_has_permission(p_actor_emp_id, p_actor_device_id, ARRAY['admin'], NULL, 'settings');

    IF nullif(btrim(p_from_date), '') IS NULL AND nullif(btrim(p_to_date), '') IS NULL THEN
      SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_rows
      FROM (
        SELECT
          id, log_id, emp_id, emp_name, date, check_in, check_out, work_hours, status,
          latitude, longitude, lat, lng, distance_meters, gps_accuracy_meters,
          is_within_perimeter, within_radius, device_id, device_label,
          verification_method, shift_id, shift_label,
          scheduled_start, scheduled_end, late_minutes, early_leave_minutes
        FROM public.attendance
        WHERE (v_all OR emp_id = btrim(p_actor_emp_id))
          AND (nullif(btrim(p_filter_id), '') IS NULL OR emp_id = p_filter_id)
        ORDER BY date DESC
        LIMIT v_limit
      ) t;
    ELSE
      SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_rows
      FROM (
        SELECT
          id, log_id, emp_id, emp_name, date, check_in, check_out, work_hours, status,
          latitude, longitude, lat, lng, distance_meters, gps_accuracy_meters,
          is_within_perimeter, within_radius, device_id, device_label,
          verification_method, shift_id, shift_label,
          scheduled_start, scheduled_end, late_minutes, early_leave_minutes
        FROM public.attendance
        WHERE (v_all OR emp_id = btrim(p_actor_emp_id))
          AND (nullif(btrim(p_from_date), '') IS NULL OR date::text >= left(btrim(p_from_date), 10))
          AND (nullif(btrim(p_to_date), '') IS NULL OR date::text <= left(btrim(p_to_date), 10))
          AND (nullif(btrim(p_filter_id), '') IS NULL OR emp_id = p_filter_id)
        ORDER BY date DESC
        LIMIT v_limit
      ) t;
    END IF;
    RETURN jsonb_build_object('ok', true, 'rows', v_rows);
  END IF;

  IF p_table = 'attendance_photos' THEN
    v_all :=
      public.app_actor_has_permission(p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager', 'finance'], NULL, 'dashboard')
      OR public.app_actor_has_permission(p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager', 'finance'], NULL, 'reports');

    SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_rows
    FROM (
      SELECT log_id, emp_id, check_in_photo, check_out_photo
      FROM public.attendance
      WHERE log_id = p_filter_id
        AND (v_all OR emp_id = btrim(p_actor_emp_id))
      LIMIT 1
    ) t;
    RETURN jsonb_build_object('ok', true, 'rows', v_rows);
  END IF;

  IF p_table = 'leave_requests' THEN
    v_all :=
      public.app_actor_has_permission(p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager'], 'leave_approve', NULL)
      OR public.app_actor_has_permission(p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager', 'finance'], NULL, 'dashboard')
      OR public.app_actor_has_permission(p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager', 'finance'], NULL, 'reports')
      OR public.app_actor_has_permission(p_actor_emp_id, p_actor_device_id, ARRAY['admin'], NULL, 'settings');

    SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_rows
    FROM (
      SELECT * FROM public.leave_requests
      WHERE (v_all OR emp_id = btrim(p_actor_emp_id))
      ORDER BY created_at DESC
      LIMIT v_limit
    ) t;
    RETURN jsonb_build_object('ok', true, 'rows', v_rows);
  END IF;

  IF p_table = 'payroll' THEN
    v_all := public.app_actor_has_permission(
      p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager', 'finance'], NULL, 'payroll'
    );
    SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_rows
    FROM (
      SELECT * FROM public.payroll
      WHERE (v_all OR emp_id = btrim(p_actor_emp_id))
      ORDER BY month_year DESC
      LIMIT v_limit
    ) t;
    RETURN jsonb_build_object('ok', true, 'rows', v_rows);
  END IF;

  IF p_table = 'payroll_history' THEN
    v_all := public.app_actor_has_permission(
      p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager', 'finance'], NULL, 'payroll'
    );
    SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_rows
    FROM (
      SELECT * FROM public.payroll_history
      WHERE (v_all OR emp_id = btrim(p_actor_emp_id))
      ORDER BY finalized_date DESC
      LIMIT v_limit
    ) t;
    RETURN jsonb_build_object('ok', true, 'rows', v_rows);
  END IF;

  IF p_table = 'payroll_modifications' THEN
    IF NOT public.app_actor_has_permission(
      p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager', 'finance'], 'payroll_mod_history', NULL
    ) THEN
      RETURN jsonb_build_object('ok', true, 'rows', '[]'::jsonb);
    END IF;
    SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_rows
    FROM (
      SELECT * FROM public.payroll_modifications
      ORDER BY modified_at DESC
      LIMIT v_limit
    ) t;
    RETURN jsonb_build_object('ok', true, 'rows', v_rows);
  END IF;

  IF p_table = 'employee_loans' THEN
    IF to_regclass('public.employee_loans') IS NULL THEN
      RETURN jsonb_build_object('ok', false, 'code', 'MISSING_TABLE', 'message', 'employee_loans table not found');
    END IF;
    v_all :=
      public.app_actor_has_permission(p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager', 'finance'], 'loans_manage', NULL)
      OR public.app_actor_has_permission(p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager', 'finance'], NULL, 'payroll');
    SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_rows
    FROM (
      SELECT * FROM public.employee_loans
      WHERE (v_all OR emp_id = btrim(p_actor_emp_id))
      ORDER BY created_at DESC
      LIMIT v_limit
    ) t;
    RETURN jsonb_build_object('ok', true, 'rows', v_rows);
  END IF;

  IF p_table = 'loan_repayments' THEN
    IF to_regclass('public.loan_repayments') IS NULL THEN
      RETURN jsonb_build_object('ok', false, 'code', 'MISSING_TABLE', 'message', 'loan_repayments table not found');
    END IF;
    v_all :=
      public.app_actor_has_permission(p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager', 'finance'], 'loans_manage', NULL)
      OR public.app_actor_has_permission(p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager', 'finance'], NULL, 'payroll');
    SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_rows
    FROM (
      SELECT * FROM public.loan_repayments
      WHERE (v_all OR emp_id = btrim(p_actor_emp_id))
      ORDER BY recorded_at DESC
      LIMIT v_limit
    ) t;
    RETURN jsonb_build_object('ok', true, 'rows', v_rows);
  END IF;

  IF p_table = 'income' THEN
    IF NOT (
      public.app_actor_has_permission(p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager', 'finance'], NULL, 'accounting')
      OR public.app_actor_has_permission(p_actor_emp_id, p_actor_device_id, ARRAY['admin'], NULL, 'settings')
    ) THEN
      RETURN jsonb_build_object('ok', true, 'rows', '[]'::jsonb);
    END IF;
    IF nullif(btrim(p_from_date), '') IS NULL AND nullif(btrim(p_to_date), '') IS NULL THEN
      SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_rows
      FROM (
        SELECT * FROM public.income
        ORDER BY date DESC
        LIMIT v_limit
      ) t;
    ELSE
      SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_rows
      FROM (
        SELECT * FROM public.income
        WHERE (nullif(btrim(p_from_date), '') IS NULL OR date::text >= left(btrim(p_from_date), 10))
          AND (nullif(btrim(p_to_date), '') IS NULL OR date::text <= left(btrim(p_to_date), 10))
        ORDER BY date DESC
        LIMIT v_limit
      ) t;
    END IF;
    RETURN jsonb_build_object('ok', true, 'rows', v_rows);
  END IF;

  IF p_table = 'expense' THEN
    IF NOT (
      public.app_actor_has_permission(p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager', 'finance'], NULL, 'accounting')
      OR public.app_actor_has_permission(p_actor_emp_id, p_actor_device_id, ARRAY['admin'], NULL, 'settings')
    ) THEN
      RETURN jsonb_build_object('ok', true, 'rows', '[]'::jsonb);
    END IF;
    IF nullif(btrim(p_from_date), '') IS NULL AND nullif(btrim(p_to_date), '') IS NULL THEN
      SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_rows
      FROM (
        SELECT * FROM public.expense
        ORDER BY date DESC
        LIMIT v_limit
      ) t;
    ELSE
      SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_rows
      FROM (
        SELECT * FROM public.expense
        WHERE (nullif(btrim(p_from_date), '') IS NULL OR date::text >= left(btrim(p_from_date), 10))
          AND (nullif(btrim(p_to_date), '') IS NULL OR date::text <= left(btrim(p_to_date), 10))
        ORDER BY date DESC
        LIMIT v_limit
      ) t;
    END IF;
    RETURN jsonb_build_object('ok', true, 'rows', v_rows);
  END IF;

  IF p_table = 'accounting_categories' THEN
    IF to_regclass('public.accounting_categories') IS NULL THEN
      RETURN jsonb_build_object('ok', true, 'rows', '[]'::jsonb);
    END IF;
    IF NOT (
      public.app_actor_has_permission(p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager', 'finance'], NULL, 'accounting')
      OR public.app_actor_has_permission(p_actor_emp_id, p_actor_device_id, ARRAY['admin'], NULL, 'settings')
    ) THEN
      RETURN jsonb_build_object('ok', true, 'rows', '[]'::jsonb);
    END IF;
    SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_rows
    FROM (
      SELECT * FROM public.accounting_categories LIMIT v_limit
    ) t;
    RETURN jsonb_build_object('ok', true, 'rows', v_rows);
  END IF;

  IF p_table = 'audit_log' THEN
    IF NOT public.app_actor_has_permission(
      p_actor_emp_id, p_actor_device_id, ARRAY['admin'], NULL, 'auditlog'
    ) THEN
      RETURN jsonb_build_object('ok', true, 'rows', '[]'::jsonb);
    END IF;
    SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_rows
    FROM (
      SELECT * FROM public.audit_log
      ORDER BY timestamp DESC
      LIMIT v_limit
    ) t;
    RETURN jsonb_build_object('ok', true, 'rows', v_rows);
  END IF;

  RETURN jsonb_build_object('ok', false, 'message', 'Unsupported table scope.');
END;
$$;

CREATE OR REPLACE FUNCTION public.app_upsert_public_setting(
  p_actor_emp_id text,
  p_actor_device_id text,
  p_config_name text,
  p_config_value text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_allowed boolean := false;
BEGIN
  IF coalesce(btrim(p_config_name), '') = '' THEN
    RETURN jsonb_build_object('ok', false, 'message', 'Missing config_name.');
  END IF;

  IF p_config_name IN (
    'Office_QR_Secret',
    'Telegram_Bot_Token',
    'Accounting_Telegram_Bot_Token',
    'Bootstrap_Admin_Completed'
  ) THEN
    RETURN jsonb_build_object('ok', false, 'message', 'សូមប្រើ admin_upsert_secret_setting សម្រាប់ការកំណត់សម្ងាត់។');
  END IF;

  IF p_config_name = 'User_Custom_Permissions_Json' THEN
    v_allowed := public.is_verified_bound_actor(p_actor_emp_id, p_actor_device_id, ARRAY['admin']);
  ELSIF p_config_name IN (
    'Day_Off_Monthly_Quota', 'Day_Off_Max_Concurrent', 'Day_Off_Selection_Mode',
    'Day_Off_Weekly_Defaults_Json', 'Day_Off_Overrides_Json',
    'Day_Off_Swaps_Json', 'Day_Off_Monthly_Submissions_Json'
  ) THEN
    v_allowed := public.app_actor_has_permission(p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager'], 'dayoff_manage', NULL)
      OR public.app_actor_has_permission(p_actor_emp_id, p_actor_device_id, ARRAY['admin'], 'settings_save', NULL);
  ELSIF p_config_name IN (
    'Shift_Schedule_Config_Json',
    'Employee_Shifts_Json',
    'Employee_Weekly_Schedules_Json'
  ) THEN
    v_allowed := public.app_actor_has_permission(p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager'], 'emp_edit', NULL)
      OR public.app_actor_has_permission(p_actor_emp_id, p_actor_device_id, ARRAY['admin'], 'settings_save', NULL);
  ELSIF p_config_name = 'Attendance_Shift_Tags_Json' THEN
    v_allowed := public.is_verified_bound_actor(p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager', 'finance', 'staff']);
  ELSIF p_config_name LIKE 'Accounting_%' THEN
    v_allowed := public.app_actor_has_permission(p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager', 'finance'], 'accounting_write', NULL)
      OR public.app_actor_has_permission(p_actor_emp_id, p_actor_device_id, ARRAY['admin'], 'settings_save', NULL);
  ELSE
    v_allowed := public.app_actor_has_permission(p_actor_emp_id, p_actor_device_id, ARRAY['admin'], 'settings_save', NULL);
  END IF;

  IF NOT v_allowed THEN
    RETURN jsonb_build_object('ok', false, 'message', 'អ្នកមិនមានសិទ្ធិកែប្រែការកំណត់ប្រព័ន្ធនេះទេ។');
  END IF;

  INSERT INTO public.settings (config_name, config_value, updated_at)
  VALUES (p_config_name, coalesce(p_config_value, ''), now())
  ON CONFLICT (config_name)
  DO UPDATE SET
    config_value = EXCLUDED.config_value,
    updated_at = now();

  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.app_submit_day_off_preference(
  p_actor_emp_id text,
  p_actor_device_id text,
  p_submission jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_target_emp text := btrim(coalesce(p_submission->>'emp_id', ''));
  v_month text := btrim(coalesce(p_submission->>'month_year', ''));
  v_existing_raw text;
  v_arr jsonb := '[]'::jsonb;
  v_filtered jsonb := '[]'::jsonb;
  v_item jsonb;
  v_next jsonb;
BEGIN
  IF NOT public.is_verified_bound_actor(p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager', 'finance', 'staff']) THEN
    RETURN jsonb_build_object('ok', false, 'message', 'សម័យប្រើប្រាស់មិនត្រឹមត្រូវ។');
  END IF;

  IF v_target_emp = '' OR v_month = '' THEN
    RETURN jsonb_build_object('ok', false, 'message', 'ទិន្នន័យសំណើ Day Off មិនគ្រប់គ្រាន់ទេ។');
  END IF;

  IF v_target_emp <> btrim(p_actor_emp_id) AND NOT public.app_actor_has_permission(
    p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager'], 'dayoff_manage', NULL
  ) THEN
    RETURN jsonb_build_object('ok', false, 'message', 'អ្នកមិនមានសិទ្ធិផ្ញើសំណើ Day Off ជំនួសបុគ្គលិកផ្សេងទេ។');
  END IF;

  SELECT config_value INTO v_existing_raw
  FROM public.settings
  WHERE config_name = 'Day_Off_Monthly_Submissions_Json'
  FOR UPDATE;

  IF coalesce(btrim(v_existing_raw), '') <> '' THEN
    BEGIN
      v_arr := v_existing_raw::jsonb;
      IF jsonb_typeof(v_arr) <> 'array' THEN v_arr := '[]'::jsonb; END IF;
    EXCEPTION WHEN others THEN
      v_arr := '[]'::jsonb;
    END;
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(v_arr) LOOP
    IF NOT (coalesce(v_item->>'emp_id', '') = v_target_emp AND coalesce(v_item->>'month_year', '') = v_month) THEN
      v_filtered := v_filtered || jsonb_build_array(v_item);
    END IF;
    EXIT WHEN jsonb_array_length(v_filtered) >= 499;
  END LOOP;

  v_next := jsonb_build_array(p_submission) || v_filtered;

  INSERT INTO public.settings (config_name, config_value, updated_at)
  VALUES ('Day_Off_Monthly_Submissions_Json', v_next::text, now())
  ON CONFLICT (config_name)
  DO UPDATE SET config_value = EXCLUDED.config_value, updated_at = now();

  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.app_submit_day_off_swap(
  p_actor_emp_id text,
  p_actor_device_id text,
  p_swap jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_req_emp text := btrim(coalesce(p_swap->>'requester_emp_id', ''));
  v_existing_raw text;
  v_arr jsonb := '[]'::jsonb;
  v_trimmed jsonb := '[]'::jsonb;
  v_item jsonb;
BEGIN
  IF NOT public.is_verified_bound_actor(p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager', 'finance', 'staff']) THEN
    RETURN jsonb_build_object('ok', false, 'message', 'សម័យប្រើប្រាស់មិនត្រឹមត្រូវ។');
  END IF;

  IF v_req_emp = '' THEN
    RETURN jsonb_build_object('ok', false, 'message', 'Missing requester_emp_id.');
  END IF;

  IF v_req_emp <> btrim(p_actor_emp_id) AND NOT public.app_actor_has_permission(
    p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager'], 'dayoff_manage', NULL
  ) THEN
    RETURN jsonb_build_object('ok', false, 'message', 'អ្នកមិនមានសិទ្ធិដាក់សំណើប្តូរវេនជំនួសបុគ្គលិកផ្សេងទេ។');
  END IF;

  SELECT config_value INTO v_existing_raw
  FROM public.settings
  WHERE config_name = 'Day_Off_Swaps_Json'
  FOR UPDATE;

  IF coalesce(btrim(v_existing_raw), '') <> '' THEN
    BEGIN
      v_arr := v_existing_raw::jsonb;
      IF jsonb_typeof(v_arr) <> 'array' THEN v_arr := '[]'::jsonb; END IF;
    EXCEPTION WHEN others THEN
      v_arr := '[]'::jsonb;
    END;
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(v_arr) LOOP
    v_trimmed := v_trimmed || jsonb_build_array(v_item);
    EXIT WHEN jsonb_array_length(v_trimmed) >= 199;
  END LOOP;

  INSERT INTO public.settings (config_name, config_value, updated_at)
  VALUES ('Day_Off_Swaps_Json', (jsonb_build_array(p_swap) || v_trimmed)::text, now())
  ON CONFLICT (config_name)
  DO UPDATE SET config_value = EXCLUDED.config_value, updated_at = now();

  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.app_tag_attendance_shift(
  p_actor_emp_id text,
  p_actor_device_id text,
  p_log_id text,
  p_shift_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing_raw text;
  v_map jsonb := '{}'::jsonb;
  v_clean_shift text := lower(btrim(coalesce(p_shift_id, '')));
BEGIN
  IF NOT public.is_verified_bound_actor(p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager', 'finance', 'staff']) THEN
    RETURN jsonb_build_object('ok', false, 'message', 'Unauthorized.');
  END IF;
  IF coalesce(btrim(p_log_id), '') = '' OR v_clean_shift !~ '^shift[1-9][0-9]*$' THEN
    RETURN jsonb_build_object('ok', false, 'message', 'Invalid shift tag.');
  END IF;

  SELECT config_value INTO v_existing_raw
  FROM public.settings
  WHERE config_name = 'Attendance_Shift_Tags_Json'
  FOR UPDATE;

  IF coalesce(btrim(v_existing_raw), '') <> '' THEN
    BEGIN
      v_map := v_existing_raw::jsonb;
      IF jsonb_typeof(v_map) <> 'object' THEN v_map := '{}'::jsonb; END IF;
    EXCEPTION WHEN others THEN
      v_map := '{}'::jsonb;
    END;
  END IF;

  v_map := v_map || jsonb_build_object(p_log_id, v_clean_shift);

  INSERT INTO public.settings (config_name, config_value, updated_at)
  VALUES ('Attendance_Shift_Tags_Json', v_map::text, now())
  ON CONFLICT (config_name)
  DO UPDATE SET config_value = EXCLUDED.config_value, updated_at = now();

  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.app_record_attendance(
  p_actor_emp_id text,
  p_actor_device_id text,
  p_mode text,
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_target_emp text := btrim(coalesce(p_payload->>'emp_id', p_actor_emp_id));
  v_can_manual boolean := public.app_actor_has_permission(
    p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager'], 'att_manual', NULL
  );
  v_is_admin boolean := public.is_verified_bound_actor(p_actor_emp_id, p_actor_device_id, ARRAY['admin']);
  v_strict_server boolean := NOT v_is_admin AND NOT v_can_manual;
  v_actor_emp public.employees%ROWTYPE;
  v_log_id text := btrim(coalesce(p_payload->>'log_id', ''));
  v_updated integer := 0;
  v_typed public.attendance%ROWTYPE;
  v_saved public.attendance%ROWTYPE;
  v_open_row public.attendance%ROWTYPE;

  -- Server Phnom Penh clock
  v_pp_ts timestamp := timezone('Asia/Phnom_Penh', now());
  v_server_date_str text := to_char(v_pp_ts, 'YYYY-MM-DD');
  v_server_time_str text := to_char(v_pp_ts, 'HH12:MI:SS AM');
  v_server_now_min integer := extract(hour FROM v_pp_ts)::integer * 60 + extract(minute FROM v_pp_ts)::integer;
  v_dow_key text;

  -- GPS & Haversine verification
  v_store_lat_raw text;
  v_store_lng_raw text;
  v_allowed_radius_raw text;
  v_max_acc_raw text;
  v_store_lat double precision;
  v_store_lng double precision;
  v_allowed_radius integer := 150;
  v_max_acc integer := 300;
  v_lat double precision;
  v_lng double precision;
  v_acc double precision;
  v_dlat double precision;
  v_dlon double precision;
  v_hav_a double precision;
  v_distance_m double precision;
  v_within boolean := true;
  v_qr_res jsonb;

  -- Schedule & time computation
  v_shift_id text := coalesce(nullif(lower(btrim(p_payload->>'shift_id')), ''), 'shift1');
  v_shift_label text := nullif(btrim(p_payload->>'shift_label'), '');
  v_scheduled_start text := nullif(btrim(p_payload->>'scheduled_start'), '');
  v_scheduled_end text := nullif(btrim(p_payload->>'scheduled_end'), '');
  v_late_minutes integer := greatest(0, coalesce((p_payload->>'late_minutes')::integer, 0));
  v_early_leave_minutes integer := greatest(0, coalesce((p_payload->>'early_leave_minutes')::integer, 0));
  v_work_hours double precision := (p_payload->>'work_hours')::double precision;
  v_status text := coalesce(nullif(btrim(p_payload->>'status'), ''), 'Present');
  v_method text := coalesce(nullif(btrim(p_payload->>'verification_method'), ''), 'QR_GPS');
  v_date_str text := nullif(btrim(p_payload->>'date'), '');
  v_check_in_str text := nullif(btrim(p_payload->>'check_in'), '');
  v_check_out_str text := nullif(btrim(p_payload->>'check_out'), '');

  -- Schedule lookup JSON
  v_shift_cfg_raw text;
  v_weekly_cfg_raw text;
  v_shift_cfg jsonb := '{}'::jsonb;
  v_weekly_map jsonb := '{}'::jsonb;
  v_emp_weekly jsonb;
  v_flex_cfg jsonb;
  v_is_flexible boolean := false;
  v_has_custom_weekly boolean := false;
  v_day_cfg jsonb;
  v_grace_min integer := 5;
  v_day_slots jsonb;
  v_slot jsonb;
  v_same_day_count integer := 0;
  v_start_sec integer;
  v_end_sec integer;
  v_now_sec integer;
  v_start_min integer;
  v_end_min integer;
  v_delta_min integer;
  v_rem_min integer;
  v_diff_sec integer;
  v_effective_date text;
  v_dayoff_weekly_raw text;
  v_dayoff_overrides_raw text;
  v_dayoff_weekly jsonb := '{}'::jsonb;
  v_dayoff_overrides jsonb := '[]'::jsonb;
  v_dayoff_override_mode text := NULL;
  v_dayoff_item jsonb;
BEGIN
  IF NOT public.is_verified_bound_actor(p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager', 'finance', 'staff']) THEN
    RETURN jsonb_build_object('ok', false, 'message', 'សម័យប្រើប្រាស់មិនត្រឹមត្រូវ ឬឧបករណ៍មិនត្រូវគ្នា។');
  END IF;

  SELECT * INTO v_actor_emp FROM public.employees WHERE emp_id = btrim(p_actor_emp_id) LIMIT 1;

  IF v_target_emp <> btrim(p_actor_emp_id) AND NOT v_can_manual THEN
    RETURN jsonb_build_object('ok', false, 'message', 'អ្នកមិនមានសិទ្ធិស្កេនវត្តមានជំនួសបុគ្គលិកផ្សេងទេ។');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.employees
    WHERE emp_id = v_target_emp
      AND lower(btrim(coalesce(role, 'staff'))) = 'admin'
  ) THEN
    RETURN jsonb_build_object(
      'ok', false,
      'message', 'គណនី Admin ប្រើសម្រាប់គ្រប់គ្រងប្រព័ន្ធប៉ុណ្ណោះ — មិនតម្រូវឱ្យស្កេនវត្តមាន (Check-In / Check-Out) ទេ។'
    );
  END IF;

  IF v_status NOT IN ('Present', 'Late', 'Half Day', 'On Leave') THEN
    v_status := 'Present';
  END IF;

  BEGIN
    v_lat := nullif(btrim(p_payload->>'latitude'), '')::double precision;
    v_lng := nullif(btrim(p_payload->>'longitude'), '')::double precision;
    v_acc := nullif(btrim(p_payload->>'gps_accuracy_meters'), '')::double precision;
  EXCEPTION WHEN others THEN
    RETURN jsonb_build_object('ok', false, 'message', 'ទិន្នន័យកូអរដោនេ GPS មិនត្រឹមត្រូវទេ។');
  END;

  SELECT config_value INTO v_store_lat_raw FROM public.settings WHERE config_name = 'Store_Latitude' LIMIT 1;
  SELECT config_value INTO v_store_lng_raw FROM public.settings WHERE config_name = 'Store_Longitude' LIMIT 1;
  SELECT config_value INTO v_allowed_radius_raw FROM public.settings WHERE config_name = 'Allowed_Radius_Meters' LIMIT 1;
  SELECT config_value INTO v_max_acc_raw FROM public.settings WHERE config_name = 'Max_GPS_Accuracy_Meters' LIMIT 1;

  BEGIN
    IF coalesce(btrim(v_allowed_radius_raw), '') <> '' AND v_allowed_radius_raw::double precision > 0 THEN
      v_allowed_radius := round(v_allowed_radius_raw::double precision)::integer;
    END IF;
    IF coalesce(btrim(v_max_acc_raw), '') <> '' AND v_max_acc_raw::double precision > 0 THEN
      v_max_acc := round(v_max_acc_raw::double precision)::integer;
    END IF;
  EXCEPTION WHEN others THEN
    v_allowed_radius := 150;
    v_max_acc := 300;
  END;

  IF v_lat IS NOT NULL AND v_lng IS NOT NULL AND coalesce(btrim(v_store_lat_raw), '') <> '' AND coalesce(btrim(v_store_lng_raw), '') <> '' THEN
    BEGIN
      v_store_lat := btrim(v_store_lat_raw)::double precision;
      v_store_lng := btrim(v_store_lng_raw)::double precision;
      v_dlat := radians(v_lat - v_store_lat);
      v_dlon := radians(v_lng - v_store_lng);
      v_hav_a := power(sin(v_dlat / 2.0), 2)
        + cos(radians(v_store_lat)) * cos(radians(v_lat)) * power(sin(v_dlon / 2.0), 2);
      v_distance_m := round(6371000.0 * 2.0 * atan2(sqrt(v_hav_a), sqrt(greatest(0.0, 1.0 - v_hav_a))));
      v_within := (v_distance_m <= v_allowed_radius);
    EXCEPTION WHEN others THEN
      v_distance_m := (p_payload->>'distance_meters')::double precision;
      v_within := coalesce((p_payload->>'within_radius')::boolean, true);
    END;
  ELSE
    v_distance_m := (p_payload->>'distance_meters')::double precision;
    v_within := coalesce((p_payload->>'within_radius')::boolean, true);
  END IF;

  IF v_strict_server THEN
    IF coalesce(btrim(p_payload->>'qr_token'), '') = '' THEN
      RETURN jsonb_build_object('ok', false, 'message', 'សូមស្កេន QR Code នៅការិយាល័យជាមុនសិន មុនពេលកត់ត្រាវត្តមាន។');
    END IF;
    v_qr_res := public._verify_office_qr_secret_internal(p_payload->>'qr_token');
    IF NOT coalesce((v_qr_res->>'matched')::boolean, false) THEN
      RETURN jsonb_build_object('ok', false, 'message', coalesce(v_qr_res->>'reason', 'QR Code ការិយាល័យមិនត្រឹមត្រូវទេ។'));
    END IF;

    IF coalesce(btrim(v_store_lat_raw), '') = '' OR coalesce(btrim(v_store_lng_raw), '') = '' THEN
      RETURN jsonb_build_object('ok', false, 'message', 'មិនទាន់បានកំណត់កូអរដោនេ GPS ក្រុមហ៊ុននៅក្នុង Settings នៅឡើយទេ។');
    END IF;
    IF v_lat IS NULL OR v_lng IS NULL OR v_lat < -90 OR v_lat > 90 OR v_lng < -180 OR v_lng > 180 THEN
      RETURN jsonb_build_object('ok', false, 'message', 'បុគ្គលិកត្រូវតែបើក GPS ពិតប្រាកដ និងស្ថិតក្នុងបរិវេណហាងទើបអាចកត់ត្រាវត្តមានបាន។');
    END IF;
    IF v_acc IS NULL OR v_acc > v_max_acc THEN
      RETURN jsonb_build_object('ok', false, 'message', format('សញ្ញា GPS ខ្សោយពេក (±%sm · តម្រូវ ≤ %sm)។ សូមចាប់ GPS ម្តងទៀត។', coalesce(round(v_acc)::text, '?'), v_max_acc));
    END IF;
    IF NOT v_within THEN
      RETURN jsonb_build_object('ok', false, 'message', format('អ្នកស្ថិតនៅក្រៅកាំអនុញ្ញាតរបស់ក្រុមហ៊ុន (%sm > %sm)។ មិនអាចកត់ត្រាវត្តមានបានទេ។', coalesce(v_distance_m::text, '?'), v_allowed_radius));
    END IF;

    IF v_acc <= 1.0 OR (v_lat = v_store_lat AND v_lng = v_store_lng) THEN
      PERFORM public._insert_server_audit_log(
        p_actor_emp_id,
        coalesce(v_actor_emp.name, p_actor_emp_id),
        coalesce(v_actor_emp.role, 'Staff'),
        'SUSPICIOUS_GPS_TELEMETRY',
        v_target_emp,
        'WARN',
        format('GPS accuracy=%sm, lat=%s, lng=%s, dist=%sm (%s)',
          coalesce(v_acc::text, '?'), v_lat, v_lng, coalesce(v_distance_m::text, '?'), p_mode)
      );
    END IF;

    v_method := 'QR_GPS';
  ELSIF p_payload ? 'qr_token' AND coalesce(btrim(p_payload->>'qr_token'), '') <> '' THEN
    v_qr_res := public._verify_office_qr_secret_internal(p_payload->>'qr_token');
    IF NOT coalesce((v_qr_res->>'matched')::boolean, false) THEN
      RETURN jsonb_build_object('ok', false, 'message', coalesce(v_qr_res->>'reason', 'QR Code ការិយាល័យមិនត្រឹមត្រូវទេ។'));
    END IF;
  END IF;

  SELECT config_value INTO v_shift_cfg_raw FROM public.settings WHERE config_name = 'Shift_Schedule_Config_Json' LIMIT 1;
  SELECT config_value INTO v_weekly_cfg_raw FROM public.settings WHERE config_name = 'Employee_Weekly_Schedules_Json' LIMIT 1;

  BEGIN
    IF coalesce(btrim(v_shift_cfg_raw), '') <> '' THEN
      v_shift_cfg := v_shift_cfg_raw::jsonb;
    END IF;
  EXCEPTION WHEN others THEN
    v_shift_cfg := '{}'::jsonb;
  END;

  BEGIN
    IF coalesce(btrim(v_weekly_cfg_raw), '') <> '' THEN
      v_weekly_map := v_weekly_cfg_raw::jsonb;
    END IF;
  EXCEPTION WHEN others THEN
    v_weekly_map := '{}'::jsonb;
  END;

  v_grace_min := greatest(0, least(120, coalesce((v_shift_cfg->>'graceMinutes')::integer, 5)));
  v_emp_weekly := v_weekly_map -> v_target_emp;
  v_flex_cfg := CASE WHEN v_emp_weekly IS NOT NULL THEN v_emp_weekly -> 'flexibleShift' ELSE NULL END;
  v_is_flexible := (v_flex_cfg IS NOT NULL AND coalesce((v_flex_cfg->>'enabled')::boolean, false));
  v_has_custom_weekly := (NOT v_is_flexible AND v_emp_weekly IS NOT NULL AND coalesce((v_emp_weekly->>'enabled')::boolean, false));
  v_dow_key := CASE extract(dow FROM v_pp_ts)::integer
    WHEN 0 THEN 'sun'
    WHEN 1 THEN 'mon'
    WHEN 2 THEN 'tue'
    WHEN 3 THEN 'wed'
    WHEN 4 THEN 'thu'
    WHEN 5 THEN 'fri'
    ELSE 'sat'
  END;
  v_day_cfg := CASE WHEN v_emp_weekly IS NOT NULL THEN v_emp_weekly -> 'days' -> v_dow_key ELSE NULL END;

  IF p_mode = 'check_in' THEN
    IF v_shift_id !~ '^shift[1-9][0-9]*$' THEN
      v_shift_id := 'shift1';
    END IF;

    v_effective_date := CASE
      WHEN v_strict_server THEN v_server_date_str
      ELSE coalesce(nullif(left(v_date_str, 10), ''), v_server_date_str)
    END;

    IF EXISTS (
      SELECT 1 FROM public.attendance
      WHERE emp_id = v_target_emp
        AND date::text = v_effective_date
        AND check_out IS NULL
        AND log_id <> 'DAY-OFF'
        AND status <> 'On Leave'
    ) THEN
      RETURN jsonb_build_object('ok', false, 'message', 'អ្នកមិនទាន់បាន Check-Out សម្រាប់វេនមុននៅឡើយទេ។ សូម Check-Out ជាមុនសិន។');
    END IF;

    IF v_strict_server THEN
      v_date_str := v_server_date_str;
      v_check_in_str := v_server_time_str;

      IF EXISTS (
        SELECT 1 FROM public.leave_requests
        WHERE emp_id = v_target_emp
          AND lower(coalesce(status, '')) = 'approved'
          AND v_server_date_str >= left(start_date::text, 10)
          AND v_server_date_str <= left(end_date::text, 10)
      ) THEN
        RETURN jsonb_build_object('ok', false, 'message', 'ថ្ងៃនេះអ្នកមានច្បាប់សម្រាកដែលបានអនុម័តរួចហើយ (Approved Leave) — មិនអាច Check-In បានទេ។');
      END IF;

      SELECT config_value INTO v_dayoff_weekly_raw FROM public.settings WHERE config_name = 'Day_Off_Weekly_Defaults_Json' LIMIT 1;
      SELECT config_value INTO v_dayoff_overrides_raw FROM public.settings WHERE config_name = 'Day_Off_Overrides_Json' LIMIT 1;
      BEGIN
        IF coalesce(btrim(v_dayoff_weekly_raw), '') <> '' THEN
          v_dayoff_weekly := v_dayoff_weekly_raw::jsonb;
        END IF;
      EXCEPTION WHEN others THEN
        v_dayoff_weekly := '{}'::jsonb;
      END;
      BEGIN
        IF coalesce(btrim(v_dayoff_overrides_raw), '') <> '' THEN
          v_dayoff_overrides := v_dayoff_overrides_raw::jsonb;
        END IF;
      EXCEPTION WHEN others THEN
        v_dayoff_overrides := '[]'::jsonb;
      END;

      IF jsonb_typeof(v_dayoff_overrides) = 'array' THEN
        FOR v_dayoff_item IN SELECT value FROM jsonb_array_elements(v_dayoff_overrides) LOOP
          IF btrim(coalesce(v_dayoff_item->>'emp_id', '')) = v_target_emp
             AND left(coalesce(v_dayoff_item->>'date', ''), 10) = v_server_date_str THEN
            v_dayoff_override_mode := lower(btrim(coalesce(v_dayoff_item->>'mode', '')));
            EXIT;
          END IF;
        END LOOP;
      END IF;

      IF v_dayoff_override_mode = 'off' THEN
        RETURN jsonb_build_object('ok', false, 'message', 'ថ្ងៃនេះត្រូវបានកំណត់ជាថ្ងៃឈប់សម្រាក (Day Off) របស់អ្នក — មិនអាច Check-In បានទេ។');
      ELSIF v_is_flexible THEN
        IF v_dayoff_override_mode IS DISTINCT FROM 'work'
           AND NOT coalesce((v_day_cfg->>'isWorkingDay')::boolean, false) THEN
          RETURN jsonb_build_object('ok', false, 'message', 'ថ្ងៃនេះជាថ្ងៃឈប់សម្រាកតាមកាលវិភាគម៉ោងបត់បែន — មិនអាច Check-In បានទេ។');
        END IF;
      ELSIF v_has_custom_weekly THEN
        IF v_dayoff_override_mode IS DISTINCT FROM 'work'
           AND (
             v_day_cfg IS NULL
             OR NOT coalesce((v_day_cfg->>'isWorkingDay')::boolean, false)
             OR jsonb_array_length(coalesce(v_day_cfg->'shifts', '[]'::jsonb)) = 0
           ) THEN
          RETURN jsonb_build_object('ok', false, 'message', 'ថ្ងៃនេះជាថ្ងៃឈប់សម្រាកតាមកាលវិភាគប្រចាំសប្តាហ៍ — មិនអាច Check-In បានទេ។');
        END IF;
      ELSIF v_dayoff_override_mode IS NULL AND (v_dayoff_weekly ? v_target_emp) THEN
        BEGIN
          IF nullif(btrim(v_dayoff_weekly->>v_target_emp), '') IS NOT NULL
             AND (v_dayoff_weekly->>v_target_emp)::integer = extract(dow FROM v_pp_ts)::integer THEN
            RETURN jsonb_build_object('ok', false, 'message', 'ថ្ងៃនេះជាថ្ងៃឈប់សម្រាកប្រចាំសប្តាហ៍ (Weekly Day Off) របស់អ្នក — មិនអាច Check-In បានទេ។');
          END IF;
        EXCEPTION WHEN others THEN
          NULL;
        END;
      END IF;

      IF (v_is_flexible OR v_has_custom_weekly)
         AND (v_emp_weekly ? 'graceMinutes')
         AND nullif(btrim(v_emp_weekly->>'graceMinutes'), '') IS NOT NULL THEN
        BEGIN
          v_grace_min := greatest(0, least(120, btrim(v_emp_weekly->>'graceMinutes')::integer));
        EXCEPTION WHEN others THEN
          NULL;
        END;
      END IF;

      IF v_is_flexible THEN
        v_scheduled_start := coalesce(nullif(btrim(v_flex_cfg->>'coreStartTime'), ''), v_scheduled_start, '10:00');
        v_scheduled_end := coalesce(nullif(btrim(v_flex_cfg->>'coreEndTime'), ''), v_scheduled_end, '15:00');
      ELSIF v_has_custom_weekly THEN
        v_day_slots := v_day_cfg -> 'shifts';
        IF v_day_slots IS NOT NULL AND jsonb_typeof(v_day_slots) = 'array' THEN
          FOR v_slot IN SELECT value FROM jsonb_array_elements(v_day_slots) LOOP
            IF lower(coalesce(v_slot->>'id', '')) = v_shift_id THEN
              v_scheduled_start := coalesce(nullif(btrim(v_slot->>'startTime'), ''), v_scheduled_start);
              v_scheduled_end := coalesce(nullif(btrim(v_slot->>'endTime'), ''), v_scheduled_end);
              EXIT;
            END IF;
          END LOOP;
        END IF;
      END IF;

      IF NOT v_is_flexible AND (v_scheduled_start IS NULL OR v_scheduled_end IS NULL) THEN
        IF v_shift_id = 'shift2' THEN
          v_scheduled_start := coalesce(v_scheduled_start, nullif(btrim(v_shift_cfg->'shift2'->>'startTime'), ''), '13:00');
          v_scheduled_end := coalesce(v_scheduled_end, nullif(btrim(v_shift_cfg->'shift2'->>'endTime'), ''), '17:00');
        ELSE
          v_scheduled_start := coalesce(v_scheduled_start, nullif(btrim(v_shift_cfg->'shift1'->>'startTime'), ''), '08:00');
          v_scheduled_end := coalesce(v_scheduled_end, nullif(btrim(v_shift_cfg->'shift1'->>'endTime'), ''), '12:00');
        END IF;
      END IF;

      IF NOT v_is_flexible AND EXISTS (
        SELECT 1 FROM public.attendance
        WHERE emp_id = v_target_emp
          AND date::text = v_server_date_str
          AND lower(coalesce(shift_id, 'shift1')) = v_shift_id
          AND log_id <> 'DAY-OFF'
          AND status <> 'On Leave'
      ) THEN
        RETURN jsonb_build_object('ok', false, 'message', 'អ្នកបានកត់ត្រាវត្តមានសម្រាប់វេននេះរួចហើយនៅថ្ងៃនេះ។');
      END IF;

      SELECT count(*) INTO v_same_day_count
      FROM public.attendance
      WHERE emp_id = v_target_emp
        AND date::text = v_server_date_str
        AND log_id <> 'DAY-OFF'
        AND status <> 'On Leave';

      IF v_is_flexible AND v_same_day_count > 0 THEN
        v_late_minutes := 0;
        v_status := 'Present';
      ELSE
        v_start_sec := public.parse_clock_to_seconds(v_scheduled_start);
        v_end_sec := public.parse_clock_to_seconds(v_scheduled_end);
        IF v_start_sec IS NOT NULL AND v_end_sec IS NOT NULL THEN
          v_start_min := v_start_sec / 60;
          v_end_min := v_end_sec / 60;
          IF v_end_min <= v_start_min THEN
            v_delta_min := (CASE WHEN v_server_now_min < v_start_min - 180 THEN v_server_now_min + 1440 ELSE v_server_now_min END) - v_start_min;
          ELSE
            v_delta_min := v_server_now_min - v_start_min;
          END IF;
          v_late_minutes := greatest(0, v_delta_min);
          v_status := CASE WHEN v_delta_min > v_grace_min THEN 'Late' ELSE 'Present' END;
        ELSE
          v_late_minutes := 0;
          v_status := 'Present';
        END IF;
      END IF;
    END IF;

    v_typed := jsonb_populate_record(NULL::public.attendance, jsonb_build_object(
      'id', gen_random_uuid()::text,
      'date', v_date_str,
      'check_in', v_check_in_str
    ));

    BEGIN
      INSERT INTO public.attendance (
        log_id, emp_id, emp_name, date, check_in, status,
        latitude, longitude, lat, lng, distance_meters,
        is_within_perimeter, within_radius, gps_accuracy_meters,
        device_id, device_label, verification_method,
        shift_id, shift_label, scheduled_start, scheduled_end, late_minutes
      ) VALUES (
        v_log_id,
        v_target_emp,
        coalesce(nullif(btrim(p_payload->>'emp_name'), ''), v_actor_emp.name, v_target_emp),
        v_typed.date,
        v_typed.check_in,
        v_status,
        v_lat,
        v_lng,
        v_lat,
        v_lng,
        v_distance_m,
        v_within,
        v_within,
        v_acc,
        coalesce(nullif(btrim(p_payload->>'device_id'), ''), v_actor_emp.bound_device_id),
        p_payload->>'device_label',
        v_method,
        v_shift_id,
        v_shift_label,
        v_scheduled_start,
        v_scheduled_end,
        v_late_minutes
      )
      RETURNING * INTO v_saved;
    EXCEPTION WHEN SQLSTATE '23502' THEN
      INSERT INTO public.attendance (
        id, log_id, emp_id, emp_name, date, check_in, status,
        latitude, longitude, lat, lng, distance_meters,
        is_within_perimeter, within_radius, gps_accuracy_meters,
        device_id, device_label, verification_method,
        shift_id, shift_label, scheduled_start, scheduled_end, late_minutes
      ) VALUES (
        v_typed.id,
        v_log_id,
        v_target_emp,
        coalesce(nullif(btrim(p_payload->>'emp_name'), ''), v_actor_emp.name, v_target_emp),
        v_typed.date,
        v_typed.check_in,
        v_status,
        v_lat,
        v_lng,
        v_lat,
        v_lng,
        v_distance_m,
        v_within,
        v_within,
        v_acc,
        coalesce(nullif(btrim(p_payload->>'device_id'), ''), v_actor_emp.bound_device_id),
        p_payload->>'device_label',
        v_method,
        v_shift_id,
        v_shift_label,
        v_scheduled_start,
        v_scheduled_end,
        v_late_minutes
      )
      RETURNING * INTO v_saved;
    END;

    IF NOT v_strict_server THEN
      PERFORM public._insert_server_audit_log(
        p_actor_emp_id,
        coalesce(v_actor_emp.name, p_actor_emp_id),
        coalesce(v_actor_emp.role, 'Admin'),
        'SERVER_ATTENDANCE_MANUAL_CHECK_IN',
        v_target_emp,
        'OK',
        format('Non-strict Check-In (%s) ថ្ងៃ %s ម៉ោង %s · method=%s · qr=%s',
          v_log_id, coalesce(v_date_str, v_server_date_str), coalesce(v_check_in_str, v_server_time_str),
          v_method, CASE WHEN coalesce(btrim(p_payload->>'qr_token'), '') <> '' THEN 'yes' ELSE 'no' END)
      );
    END IF;

    RETURN jsonb_build_object('ok', true, 'record', to_jsonb(v_saved));
  END IF;

  IF p_mode = 'check_out' THEN
    SELECT * INTO v_open_row
    FROM public.attendance
    WHERE log_id = v_log_id
      AND (v_can_manual OR emp_id = btrim(p_actor_emp_id))
    LIMIT 1;

    IF NOT FOUND THEN
      SELECT * INTO v_open_row
      FROM public.attendance
      WHERE emp_id = v_target_emp
        AND date::text = coalesce(nullif(left(btrim(p_payload->>'date'), 10), ''), v_server_date_str)
        AND check_out IS NULL
        AND (v_can_manual OR emp_id = btrim(p_actor_emp_id))
      ORDER BY date DESC
      LIMIT 1;
    END IF;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('ok', false, 'message', 'មិនទាន់មានទិន្នន័យ Check-In នៅថ្ងៃនេះទេ ឬអ្នកបាន Check-Out រួចរាល់ហើយ។');
    END IF;

    IF v_open_row.check_out IS NOT NULL AND btrim(v_open_row.check_out::text) <> '' THEN
      RETURN jsonb_build_object('ok', false, 'message', 'អ្នកបាន Check-Out សម្រាប់វេននេះរួចរាល់ហើយ។');
    END IF;

    IF v_strict_server THEN
      v_check_out_str := v_server_time_str;

      v_start_sec := public.parse_clock_to_seconds(v_open_row.check_in::text);
      v_now_sec := public.parse_clock_to_seconds(v_check_out_str);
      IF v_start_sec IS NOT NULL AND v_now_sec IS NOT NULL THEN
        v_diff_sec := v_now_sec - v_start_sec;
        IF v_diff_sec < 0 THEN
          v_diff_sec := v_diff_sec + 86400;
        END IF;
        v_work_hours := round((v_diff_sec / 3600.0)::numeric, 2)::double precision;
      END IF;

      v_start_sec := public.parse_clock_to_seconds(v_open_row.scheduled_start);
      v_end_sec := public.parse_clock_to_seconds(v_open_row.scheduled_end);
      IF v_start_sec IS NOT NULL AND v_end_sec IS NOT NULL THEN
        v_start_min := v_start_sec / 60;
        v_end_min := v_end_sec / 60;
        IF v_end_min <= v_start_min THEN
          v_rem_min := (v_end_min + 1440) - (CASE WHEN v_server_now_min < v_start_min - 180 THEN v_server_now_min + 1440 ELSE v_server_now_min END);
        ELSE
          v_rem_min := v_end_min - v_server_now_min;
        END IF;
        v_early_leave_minutes := greatest(0, v_rem_min);
      END IF;

      v_status := coalesce(nullif(btrim(v_open_row.status), ''), 'Present');
      IF v_is_flexible THEN
        DECLARE
          v_flex_req_mins integer := greatest(60, round(coalesce(nullif(btrim(v_flex_cfg->>'requiredHoursPerDay'), '')::double precision, 8.0) * 60.0)::integer);
          v_flex_grace integer := greatest(0, least(120, coalesce(nullif(btrim(v_emp_weekly->>'graceMinutes'), '')::integer, v_grace_min)));
          v_prior_mins integer := 0;
          v_total_day_mins integer := 0;
          v_first_late integer := 0;
        BEGIN
          SELECT
            coalesce(round(sum(coalesce(work_hours, 0)) * 60.0)::integer, 0),
            coalesce(max(coalesce(late_minutes, 0)), 0)
          INTO v_prior_mins, v_first_late
          FROM public.attendance
          WHERE emp_id = v_open_row.emp_id
            AND date::text = v_open_row.date::text
            AND log_id <> v_open_row.log_id
            AND log_id <> 'DAY-OFF'
            AND status <> 'On Leave';

          v_total_day_mins := v_prior_mins + greatest(0, round(coalesce(v_work_hours, 0) * 60.0)::integer);
          v_first_late := greatest(v_first_late, coalesce(v_open_row.late_minutes, 0));

          IF v_total_day_mins < v_flex_req_mins THEN
            v_status := 'Half Day';
          ELSIF v_first_late > v_flex_grace THEN
            v_status := 'Late';
          ELSE
            v_status := 'Present';
          END IF;
        END;
      END IF;
    END IF;

    v_typed := jsonb_populate_record(NULL::public.attendance, jsonb_build_object(
      'check_out', v_check_out_str
    ));

    UPDATE public.attendance
    SET
      check_out = v_typed.check_out,
      work_hours = v_work_hours,
      status = CASE WHEN v_strict_server THEN v_status ELSE coalesce(nullif(btrim(p_payload->>'status'), ''), status) END,
      gps_accuracy_meters = coalesce(v_acc, gps_accuracy_meters),
      distance_meters = coalesce(v_distance_m, distance_meters),
      is_within_perimeter = v_within,
      within_radius = v_within,
      verification_method = coalesce(v_method, verification_method),
      early_leave_minutes = v_early_leave_minutes
    WHERE log_id = v_open_row.log_id
      AND (v_can_manual OR emp_id = btrim(p_actor_emp_id))
    RETURNING * INTO v_saved;
    GET DIAGNOSTICS v_updated = ROW_COUNT;

    IF NOT v_strict_server THEN
      PERFORM public._insert_server_audit_log(
        p_actor_emp_id,
        coalesce(v_actor_emp.name, p_actor_emp_id),
        coalesce(v_actor_emp.role, 'Admin'),
        'SERVER_ATTENDANCE_MANUAL_CHECK_OUT',
        v_open_row.emp_id,
        'OK',
        format('Non-strict Check-Out (%s) ថ្ងៃ %s ម៉ោង %s · work_hours=%s · method=%s',
          v_open_row.log_id, coalesce(v_open_row.date::text, v_server_date_str), coalesce(v_check_out_str, v_server_time_str),
          coalesce(v_work_hours::text, '0'), v_method)
      );
    END IF;

    RETURN jsonb_build_object('ok', true, 'record', to_jsonb(v_saved));
  END IF;

  RETURN jsonb_build_object('ok', false, 'message', 'Invalid attendance mode.');
END;
$$;

CREATE OR REPLACE FUNCTION public.app_upsert_leave_request(
  p_actor_emp_id text,
  p_actor_device_id text,
  p_action text,
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_target_emp text := btrim(coalesce(p_payload->>'emp_id', p_actor_emp_id));
  v_can_approve boolean := public.app_actor_has_permission(
    p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager'], 'leave_approve', NULL
  );
  v_updated integer := 0;
  v_typed public.leave_requests%ROWTYPE;
BEGIN
  IF NOT public.is_verified_bound_actor(p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager', 'finance', 'staff']) THEN
    RETURN jsonb_build_object('ok', false, 'message', 'Unauthorized.');
  END IF;

  IF p_action = 'create' THEN
    IF v_target_emp <> btrim(p_actor_emp_id) AND NOT v_can_approve THEN
      RETURN jsonb_build_object('ok', false, 'message', 'អ្នកមិនមានសិទ្ធិដាក់ពាក្យសុំច្បាប់ជំនួសបុគ្គលិកផ្សេងទេ។');
    END IF;

    v_typed := jsonb_populate_record(NULL::public.leave_requests, jsonb_build_object(
      'id', gen_random_uuid()::text,
      'start_date', nullif(btrim(p_payload->>'start_date'), ''),
      'end_date', nullif(btrim(p_payload->>'end_date'), '')
    ));

    BEGIN
      INSERT INTO public.leave_requests (
        leave_id, emp_id, emp_name, department, leave_type,
        start_date, end_date, total_days, reason, status
      ) VALUES (
        p_payload->>'leave_id',
        v_target_emp,
        p_payload->>'emp_name',
        p_payload->>'department',
        p_payload->>'leave_type',
        v_typed.start_date,
        v_typed.end_date,
        coalesce((p_payload->>'total_days')::double precision, 1),
        p_payload->>'reason',
        'Pending'
      );
    EXCEPTION WHEN SQLSTATE '23502' THEN
      INSERT INTO public.leave_requests (
        id, leave_id, emp_id, emp_name, department, leave_type,
        start_date, end_date, total_days, reason, status
      ) VALUES (
        v_typed.id,
        p_payload->>'leave_id',
        v_target_emp,
        p_payload->>'emp_name',
        p_payload->>'department',
        p_payload->>'leave_type',
        v_typed.start_date,
        v_typed.end_date,
        coalesce((p_payload->>'total_days')::double precision, 1),
        p_payload->>'reason',
        'Pending'
      );
    END;
    RETURN jsonb_build_object('ok', true);
  END IF;

  IF p_action = 'update_status' THEN
    IF NOT v_can_approve THEN
      RETURN jsonb_build_object('ok', false, 'message', 'អ្នកមិនមានសិទ្ធិអនុម័តសំណើច្បាប់ទេ។');
    END IF;

    UPDATE public.leave_requests
    SET
      status = p_payload->>'status',
      approved_by = p_payload->>'approved_by'
    WHERE leave_id = p_payload->>'leave_id'
       OR id::text = coalesce(p_payload->>'id', '');
    GET DIAGNOSTICS v_updated = ROW_COUNT;

    RETURN jsonb_build_object('ok', true, 'updated', v_updated);
  END IF;

  RETURN jsonb_build_object('ok', false, 'message', 'Invalid leave action.');
END;
$$;

CREATE OR REPLACE FUNCTION public.app_manage_department(
  p_actor_emp_id text,
  p_actor_device_id text,
  p_action text,
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_action = 'create' THEN
    IF NOT public.app_actor_has_permission(
      p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager'], 'dept_add', NULL
    ) THEN
      RETURN jsonb_build_object('ok', false, 'message', 'អ្នកមិនមានសិទ្ធិបន្ថែមនាយកដ្ឋានទេ។');
    END IF;

    BEGIN
      INSERT INTO public.departments (dept_id, dept_name, description, manager_name)
      VALUES (
        p_payload->>'dept_id',
        p_payload->>'dept_name',
        coalesce(p_payload->>'description', ''),
        nullif(btrim(coalesce(p_payload->>'manager_name', '')), '')
      );
    EXCEPTION WHEN SQLSTATE '23502' THEN
      INSERT INTO public.departments (id, dept_id, dept_name, description, manager_name)
      VALUES (
        (jsonb_populate_record(NULL::public.departments, jsonb_build_object('id', gen_random_uuid()::text))).id,
        p_payload->>'dept_id',
        p_payload->>'dept_name',
        coalesce(p_payload->>'description', ''),
        nullif(btrim(coalesce(p_payload->>'manager_name', '')), '')
      );
    END;
    RETURN jsonb_build_object('ok', true);
  END IF;

  IF p_action = 'delete' THEN
    IF NOT public.app_actor_has_permission(
      p_actor_emp_id, p_actor_device_id, ARRAY['admin'], 'dept_delete', NULL
    ) THEN
      RETURN jsonb_build_object('ok', false, 'message', 'មានតែ Admin ប៉ុណ្ណោះដែលមានសិទ្ធិលុបនាយកដ្ឋាន។');
    END IF;
    DELETE FROM public.departments WHERE dept_id = p_payload->>'dept_id';
    RETURN jsonb_build_object('ok', true);
  END IF;

  RETURN jsonb_build_object('ok', false, 'message', 'Invalid department action.');
END;
$$;

CREATE OR REPLACE FUNCTION public.app_write_accounting(
  p_actor_emp_id text,
  p_actor_device_id text,
  p_action text,
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_entry_id text := p_payload->>'entry_id';
  v_row_id text := coalesce(p_payload->>'id', '');
  v_inc public.income%ROWTYPE;
  v_exp public.expense%ROWTYPE;
BEGIN
  IF NOT public.app_actor_has_permission(
    p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager', 'finance'], 'accounting_write', NULL
  ) THEN
    RETURN jsonb_build_object('ok', false, 'message', 'អ្នកមិនមានសិទ្ធិកែប្រែទិន្នន័យគណនេយ្យទេ។');
  END IF;

  IF p_action = 'insert_income' THEN
    v_inc := jsonb_populate_record(NULL::public.income, jsonb_build_object(
      'id', gen_random_uuid()::text,
      'date', nullif(btrim(p_payload->>'date'), '')
    ));
    BEGIN
      INSERT INTO public.income (
        income_id, date, category, amount, currency, description, created_by, status,
        division, actual_cash_amount, qr_amount
      ) VALUES (
        p_payload->>'income_id',
        v_inc.date,
        coalesce(p_payload->>'category', ''),
        coalesce((p_payload->>'amount')::double precision, 0),
        coalesce(p_payload->>'currency', 'KHR'),
        coalesce(p_payload->>'description', ''),
        coalesce(p_payload->>'created_by', p_actor_emp_id),
        coalesce(p_payload->>'status', 'Active'),
        coalesce(p_payload->>'division', 'div1'),
        (p_payload->>'actual_cash_amount')::double precision,
        coalesce((p_payload->>'qr_amount')::double precision, 0)
      );
    EXCEPTION WHEN SQLSTATE '23502' THEN
      INSERT INTO public.income (
        id, income_id, date, category, amount, currency, description, created_by, status,
        division, actual_cash_amount, qr_amount
      ) VALUES (
        v_inc.id,
        p_payload->>'income_id',
        v_inc.date,
        coalesce(p_payload->>'category', ''),
        coalesce((p_payload->>'amount')::double precision, 0),
        coalesce(p_payload->>'currency', 'KHR'),
        coalesce(p_payload->>'description', ''),
        coalesce(p_payload->>'created_by', p_actor_emp_id),
        coalesce(p_payload->>'status', 'Active'),
        coalesce(p_payload->>'division', 'div1'),
        (p_payload->>'actual_cash_amount')::double precision,
        coalesce((p_payload->>'qr_amount')::double precision, 0)
      );
    END;
    RETURN jsonb_build_object('ok', true);
  END IF;

  IF p_action = 'insert_expense' THEN
    v_exp := jsonb_populate_record(NULL::public.expense, jsonb_build_object(
      'id', gen_random_uuid()::text,
      'date', nullif(btrim(p_payload->>'date'), '')
    ));
    BEGIN
      INSERT INTO public.expense (
        expense_id, date, category, amount, currency, description, created_by, status, division
      ) VALUES (
        p_payload->>'expense_id',
        v_exp.date,
        coalesce(p_payload->>'category', ''),
        coalesce((p_payload->>'amount')::double precision, 0),
        coalesce(p_payload->>'currency', 'KHR'),
        coalesce(p_payload->>'description', ''),
        coalesce(p_payload->>'created_by', p_actor_emp_id),
        coalesce(p_payload->>'status', 'Active'),
        coalesce(p_payload->>'division', 'div1')
      );
    EXCEPTION WHEN SQLSTATE '23502' THEN
      INSERT INTO public.expense (
        id, expense_id, date, category, amount, currency, description, created_by, status, division
      ) VALUES (
        v_exp.id,
        p_payload->>'expense_id',
        v_exp.date,
        coalesce(p_payload->>'category', ''),
        coalesce((p_payload->>'amount')::double precision, 0),
        coalesce(p_payload->>'currency', 'KHR'),
        coalesce(p_payload->>'description', ''),
        coalesce(p_payload->>'created_by', p_actor_emp_id),
        coalesce(p_payload->>'status', 'Active'),
        coalesce(p_payload->>'division', 'div1')
      );
    END;
    RETURN jsonb_build_object('ok', true);
  END IF;

  IF p_action = 'update_income' THEN
    v_inc := jsonb_populate_record(NULL::public.income, jsonb_build_object(
      'date', nullif(btrim(p_payload->>'date'), '')
    ));
    UPDATE public.income
    SET
      date = coalesce(v_inc.date, date),
      category = coalesce(nullif(btrim(p_payload->>'category'), ''), category),
      amount = coalesce((p_payload->>'amount')::double precision, amount),
      currency = coalesce(nullif(btrim(p_payload->>'currency'), ''), currency),
      description = coalesce(p_payload->>'description', description),
      division = coalesce(nullif(btrim(p_payload->>'division'), ''), division),
      actual_cash_amount = CASE
        WHEN p_payload ? 'actual_cash_amount' THEN
          CASE
            WHEN p_payload->'actual_cash_amount' = 'null'::jsonb THEN NULL
            ELSE (p_payload->>'actual_cash_amount')::double precision
          END
        ELSE actual_cash_amount
      END,
      qr_amount = CASE
        WHEN p_payload ? 'qr_amount' THEN coalesce((p_payload->>'qr_amount')::double precision, 0)
        ELSE qr_amount
      END
    WHERE (
      (nullif(v_entry_id, '') IS NOT NULL AND income_id = v_entry_id)
      OR (nullif(v_row_id, '') IS NOT NULL AND id::text = v_row_id)
    )
      AND coalesce(status, 'Active') <> 'Void';
    IF NOT FOUND THEN
      RETURN jsonb_build_object('ok', false, 'message', 'រកមិនឃើញកំណត់ត្រាចំណូលដែលអាចកែប្រែបានទេ។');
    END IF;
    RETURN jsonb_build_object('ok', true);
  END IF;

  IF p_action = 'update_expense' THEN
    v_exp := jsonb_populate_record(NULL::public.expense, jsonb_build_object(
      'date', nullif(btrim(p_payload->>'date'), '')
    ));
    UPDATE public.expense
    SET
      date = coalesce(v_exp.date, date),
      category = coalesce(nullif(btrim(p_payload->>'category'), ''), category),
      amount = coalesce((p_payload->>'amount')::double precision, amount),
      currency = coalesce(nullif(btrim(p_payload->>'currency'), ''), currency),
      description = coalesce(p_payload->>'description', description),
      division = coalesce(nullif(btrim(p_payload->>'division'), ''), division)
    WHERE (
      (nullif(v_entry_id, '') IS NOT NULL AND expense_id = v_entry_id)
      OR (nullif(v_row_id, '') IS NOT NULL AND id::text = v_row_id)
    )
      AND coalesce(status, 'Active') <> 'Void';
    IF NOT FOUND THEN
      RETURN jsonb_build_object('ok', false, 'message', 'រកមិនឃើញកំណត់ត្រាចំណាយដែលអាចកែប្រែបានទេ។');
    END IF;
    RETURN jsonb_build_object('ok', true);
  END IF;

  IF p_action = 'update_division' THEN
    IF p_payload->>'type' = 'income' THEN
      UPDATE public.income SET division = coalesce(p_payload->>'division', 'div1')
      WHERE income_id = v_entry_id OR id::text = v_row_id;
    ELSE
      UPDATE public.expense SET division = coalesce(p_payload->>'division', 'div1')
      WHERE expense_id = v_entry_id OR id::text = v_row_id;
    END IF;
    RETURN jsonb_build_object('ok', true);
  END IF;

  IF p_action = 'void' THEN
    IF p_payload->>'type' = 'income' THEN
      UPDATE public.income SET status = 'Void'
      WHERE income_id = v_entry_id OR id::text = v_row_id;
    ELSE
      UPDATE public.expense SET status = 'Void'
      WHERE expense_id = v_entry_id OR id::text = v_row_id;
    END IF;
    RETURN jsonb_build_object('ok', true);
  END IF;

  RETURN jsonb_build_object('ok', false, 'message', 'Invalid accounting action.');
END;
$$;

CREATE OR REPLACE FUNCTION public.app_write_payroll(
  p_actor_emp_id text,
  p_actor_device_id text,
  p_action text,
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_can_generate boolean := public.app_actor_has_permission(
    p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager', 'finance'], 'payroll_generate', NULL
  );
  v_can_adjust boolean := public.app_actor_has_permission(
    p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager'], 'payroll_adjust', NULL
  );
  v_can_send boolean := public.app_actor_has_permission(
    p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager', 'finance'], 'payroll_send', NULL
  );
  v_can_finalize boolean := public.app_actor_has_permission(
    p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager'], 'payroll_finalize', NULL
  );
  v_target_status text := coalesce(nullif(btrim(p_payload->>'status'), ''), 'Draft');
  v_review_status text := coalesce(nullif(btrim(p_payload->>'review_status'), ''), 'Pending');
  v_existing_status text;
  v_updated integer := 0;
  v_pay public.payroll%ROWTYPE;
  v_hist public.payroll_history%ROWTYPE;
  v_days_worked double precision := greatest(0, coalesce((p_payload->>'days_worked')::double precision, 0));
  v_scan_days double precision := greatest(0, coalesce((p_payload->>'scan_days')::double precision, 0));
  v_paid_leave_days double precision := greatest(0, coalesce((p_payload->>'paid_leave_days')::double precision, 0));
  v_paid_day_off_days double precision := greatest(0, coalesce((p_payload->>'paid_day_off_days')::double precision, 0));
  v_unpaid_day_off_days double precision := greatest(0, coalesce((p_payload->>'unpaid_day_off_days')::double precision, 0));
  v_total_hours double precision := greatest(0, coalesce((p_payload->>'total_hours')::double precision, 0));
  v_base_salary double precision := greatest(0, coalesce((p_payload->>'base_salary')::double precision, 0));
  v_calculated_salary double precision := greatest(0, coalesce((p_payload->>'calculated_salary')::double precision, 0));
  v_allowances double precision := greatest(0, coalesce((p_payload->>'allowances')::double precision, 0));
  v_ot_pay double precision := greatest(0, coalesce((p_payload->>'ot_pay')::double precision, 0));
  v_late_minutes_total integer := greatest(0, coalesce((p_payload->>'late_minutes_total')::integer, 0));
  v_late_deduction double precision := greatest(0, coalesce((p_payload->>'late_deduction')::double precision, 0));
  v_nssf_deduction double precision := greatest(0, coalesce((p_payload->>'nssf_deduction')::double precision, 0));
  v_tax_deduction double precision := greatest(0, coalesce((p_payload->>'tax_deduction')::double precision, 0));
  v_loan_deduction double precision := greatest(0, coalesce((p_payload->>'loan_deduction')::double precision, 0));
  v_other_deductions double precision := greatest(0, coalesce((p_payload->>'other_deductions')::double precision, 0));
  v_net_salary double precision := 0;
BEGIN
  v_net_salary := greatest(
    0,
    v_calculated_salary + v_allowances + v_ot_pay
      - v_late_deduction - v_nssf_deduction - v_tax_deduction - v_loan_deduction - v_other_deductions
  );

  IF p_action = 'review_payslip' THEN
    IF NOT public.is_verified_bound_actor(p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager', 'finance', 'staff']) THEN
      RETURN jsonb_build_object('ok', false, 'message', 'Unauthorized.');
    END IF;
    IF v_review_status NOT IN ('Approved', 'Rejected') THEN
      RETURN jsonb_build_object('ok', false, 'message', 'ស្ថានភាពវាយតម្លៃ Pay Slip មិនត្រឹមត្រូវទេ។');
    END IF;
    UPDATE public.payroll
    SET
      review_status = v_review_status,
      reviewed_at = coalesce((p_payload->>'reviewed_at')::timestamptz, now()),
      employee_comment = nullif(btrim(p_payload->>'employee_comment'), '')
    WHERE payroll_id = p_payload->>'payroll_id'
      AND emp_id = btrim(p_actor_emp_id)
      AND coalesce(sent_to_employee, false) = true
      AND coalesce(review_status, 'Pending') = 'Pending'
      AND status <> 'Finalized';
    GET DIAGNOSTICS v_updated = ROW_COUNT;
    IF v_updated = 0 THEN
      RETURN jsonb_build_object('ok', false, 'message', 'មិនអាចវាយតម្លៃ Pay Slip នេះបានទេ (ត្រូវបានវាយតម្លៃរួច ឬ Finalized)។');
    END IF;
    RETURN jsonb_build_object('ok', true);
  END IF;

  IF p_action = 'delete_drafts' THEN
    IF NOT v_can_generate THEN
      RETURN jsonb_build_object('ok', false, 'message', 'អ្នកមិនមានសិទ្ធិគណនា ឬលុប Draft ប្រាក់ខែទេ។');
    END IF;
    DELETE FROM public.payroll
    WHERE month_year = p_payload->>'month_year'
      AND status = 'Draft';
    RETURN jsonb_build_object('ok', true);
  END IF;

  IF p_action = 'upsert_payroll' THEN
    IF v_target_status NOT IN ('Draft', 'Finalized') THEN
      RETURN jsonb_build_object('ok', false, 'message', 'ស្ថានភាព Payroll មិនត្រឹមត្រូវទេ។');
    END IF;
    IF v_review_status NOT IN ('Pending', 'Approved', 'Rejected') THEN
      RETURN jsonb_build_object('ok', false, 'message', 'ស្ថានភាពវាយតម្លៃ Pay Slip មិនត្រឹមត្រូវទេ។');
    END IF;
    IF v_target_status = 'Finalized' AND NOT v_can_finalize THEN
      RETURN jsonb_build_object('ok', false, 'message', 'អ្នកមិនមានសិទ្ធិបិទបញ្ជីប្រាក់ខែចុងក្រោយ (Finalize) ទេ។');
    END IF;
    IF NOT (v_can_generate OR v_can_adjust OR v_can_send OR v_can_finalize) THEN
      RETURN jsonb_build_object('ok', false, 'message', 'អ្នកមិនមានសិទ្ធិគ្រប់គ្រងទិន្នន័យប្រាក់ខែទេ។');
    END IF;

    SELECT status INTO v_existing_status
    FROM public.payroll
    WHERE payroll_id = p_payload->>'payroll_id'
    LIMIT 1;

    IF v_existing_status = 'Finalized' THEN
      RETURN jsonb_build_object('ok', false, 'message', 'បញ្ជីប្រាក់ខែនេះត្រូវបាន Finalized រួចហើយ មិនអាចកែប្រែបានទេ។');
    END IF;

    IF v_existing_status IS NULL AND NOT (v_can_generate OR v_can_adjust OR v_can_finalize) THEN
      RETURN jsonb_build_object('ok', false, 'message', 'អ្នកមានសិទ្ធិតែផ្ញើ Pay Slip ប៉ុណ្ណោះ មិនអាចបង្កើត Payroll ថ្មីបានទេ។');
    END IF;

    -- Callers who ONLY hold payroll_send can dispatch/re-send an existing Draft without altering salary amounts
    IF v_existing_status IS NOT NULL AND NOT (v_can_generate OR v_can_adjust OR v_can_finalize) THEN
      UPDATE public.payroll
      SET
        sent_to_employee = coalesce((p_payload->>'sent_to_employee')::boolean, sent_to_employee),
        sent_at = coalesce((p_payload->>'sent_at')::timestamptz, now()),
        sent_by = coalesce(nullif(btrim(p_payload->>'sent_by'), ''), p_actor_emp_id),
        review_status = 'Pending',
        reviewed_at = NULL,
        employee_comment = NULL
      WHERE payroll_id = p_payload->>'payroll_id'
        AND status <> 'Finalized';
      RETURN jsonb_build_object('ok', true);
    END IF;

    v_pay := jsonb_populate_record(NULL::public.payroll, jsonb_build_object(
      'id', gen_random_uuid()::text,
      'from_date', nullif(btrim(p_payload->>'from_date'), ''),
      'to_date', nullif(btrim(p_payload->>'to_date'), '')
    ));

    UPDATE public.payroll
    SET
      emp_id = p_payload->>'emp_id',
      emp_name = p_payload->>'emp_name',
      department = p_payload->>'department',
      month_year = p_payload->>'month_year',
      from_date = v_pay.from_date,
      to_date = v_pay.to_date,
      days_worked = v_days_worked,
      scan_days = v_scan_days,
      paid_leave_days = v_paid_leave_days,
      paid_day_off_days = v_paid_day_off_days,
      unpaid_day_off_days = v_unpaid_day_off_days,
      total_hours = v_total_hours,
      base_salary = v_base_salary,
      calculated_salary = v_calculated_salary,
      allowances = v_allowances,
      ot_pay = v_ot_pay,
      late_minutes_total = v_late_minutes_total,
      late_deduction = v_late_deduction,
      nssf_deduction = v_nssf_deduction,
      tax_deduction = v_tax_deduction,
      loan_deduction = v_loan_deduction,
      other_deductions = v_other_deductions,
      net_salary = v_net_salary,
      status = v_target_status,
      payment_status = coalesce(p_payload->>'payment_status', 'Pending'),
      review_status = v_review_status,
      sent_to_employee = coalesce((p_payload->>'sent_to_employee')::boolean, false),
      sent_at = (p_payload->>'sent_at')::timestamptz,
      sent_by = p_payload->>'sent_by',
      reviewed_at = (p_payload->>'reviewed_at')::timestamptz,
      employee_comment = p_payload->>'employee_comment'
    WHERE payroll_id = p_payload->>'payroll_id'
      AND status <> 'Finalized';
    GET DIAGNOSTICS v_updated = ROW_COUNT;

    IF v_updated = 0 THEN
      BEGIN
        INSERT INTO public.payroll (
          payroll_id, emp_id, emp_name, department, month_year, from_date, to_date,
          days_worked, scan_days, paid_leave_days, paid_day_off_days, unpaid_day_off_days,
          total_hours, base_salary, calculated_salary, allowances, ot_pay,
          late_minutes_total, late_deduction,
          nssf_deduction, tax_deduction, loan_deduction, other_deductions, net_salary,
          status, payment_status, review_status, sent_to_employee, sent_at, sent_by,
          reviewed_at, employee_comment
        ) VALUES (
          p_payload->>'payroll_id', p_payload->>'emp_id', p_payload->>'emp_name', p_payload->>'department',
          p_payload->>'month_year', v_pay.from_date, v_pay.to_date,
          v_days_worked, v_scan_days, v_paid_leave_days, v_paid_day_off_days, v_unpaid_day_off_days,
          v_total_hours, v_base_salary, v_calculated_salary, v_allowances, v_ot_pay,
          v_late_minutes_total, v_late_deduction,
          v_nssf_deduction, v_tax_deduction, v_loan_deduction, v_other_deductions, v_net_salary,
          v_target_status,
          coalesce(p_payload->>'payment_status', 'Pending'),
          v_review_status,
          coalesce((p_payload->>'sent_to_employee')::boolean, false),
          (p_payload->>'sent_at')::timestamptz,
          p_payload->>'sent_by',
          (p_payload->>'reviewed_at')::timestamptz,
          p_payload->>'employee_comment'
        );
      EXCEPTION WHEN SQLSTATE '23502' THEN
        INSERT INTO public.payroll (
          id, payroll_id, emp_id, emp_name, department, month_year, from_date, to_date,
          days_worked, scan_days, paid_leave_days, paid_day_off_days, unpaid_day_off_days,
          total_hours, base_salary, calculated_salary, allowances, ot_pay,
          late_minutes_total, late_deduction,
          nssf_deduction, tax_deduction, loan_deduction, other_deductions, net_salary,
          status, payment_status, review_status, sent_to_employee, sent_at, sent_by,
          reviewed_at, employee_comment
        ) VALUES (
          v_pay.id, p_payload->>'payroll_id', p_payload->>'emp_id', p_payload->>'emp_name',
          p_payload->>'department', p_payload->>'month_year', v_pay.from_date, v_pay.to_date,
          v_days_worked, v_scan_days, v_paid_leave_days, v_paid_day_off_days, v_unpaid_day_off_days,
          v_total_hours, v_base_salary, v_calculated_salary, v_allowances, v_ot_pay,
          v_late_minutes_total, v_late_deduction,
          v_nssf_deduction, v_tax_deduction, v_loan_deduction, v_other_deductions, v_net_salary,
          v_target_status,
          coalesce(p_payload->>'payment_status', 'Pending'),
          v_review_status,
          coalesce((p_payload->>'sent_to_employee')::boolean, false),
          (p_payload->>'sent_at')::timestamptz,
          p_payload->>'sent_by',
          (p_payload->>'reviewed_at')::timestamptz,
          p_payload->>'employee_comment'
        );
      END;
    END IF;
    RETURN jsonb_build_object('ok', true);
  END IF;

  IF p_action = 'insert_archive' THEN
    IF NOT v_can_finalize THEN
      RETURN jsonb_build_object('ok', false, 'message', 'អ្នកមិនមានសិទ្ធិបិទបញ្ជីប្រាក់ខែចុងក្រោយ (Finalize) ទេ។');
    END IF;

    IF EXISTS (
      SELECT 1
      FROM public.payroll_history
      WHERE archive_id = p_payload->>'archive_id'
         OR (emp_id = p_payload->>'emp_id' AND month_year = p_payload->>'month_year')
    ) THEN
      RETURN jsonb_build_object('ok', true, 'duplicate', true);
    END IF;

    v_hist := jsonb_populate_record(NULL::public.payroll_history, jsonb_build_object(
      'id', gen_random_uuid()::text,
      'from_date', nullif(btrim(p_payload->>'from_date'), ''),
      'to_date', nullif(btrim(p_payload->>'to_date'), '')
    ));
    BEGIN
      INSERT INTO public.payroll_history (
        archive_id, emp_id, name, emp_name, department, month_year, from_date, to_date,
        days_worked, scan_days, paid_leave_days, paid_day_off_days, unpaid_day_off_days,
        total_hours, base_salary, calculated_salary, allowances, ot_pay,
        late_minutes_total, late_deduction,
        nssf_deduction, tax_deduction, loan_deduction, other_deductions, net_salary,
        review_status, finalized_date, status
      ) VALUES (
        p_payload->>'archive_id', p_payload->>'emp_id', p_payload->>'name',
        coalesce(p_payload->>'emp_name', p_payload->>'name'), p_payload->>'department',
        p_payload->>'month_year', v_hist.from_date, v_hist.to_date,
        v_days_worked, v_scan_days, v_paid_leave_days, v_paid_day_off_days, v_unpaid_day_off_days,
        v_total_hours, v_base_salary, v_calculated_salary, v_allowances, v_ot_pay,
        v_late_minutes_total, v_late_deduction,
        v_nssf_deduction, v_tax_deduction, v_loan_deduction, v_other_deductions, v_net_salary,
        coalesce(p_payload->>'review_status', 'Approved'),
        coalesce((p_payload->>'finalized_date')::timestamptz, now()),
        coalesce(p_payload->>'status', 'Finalized & Locked')
      );
    EXCEPTION WHEN SQLSTATE '23502' THEN
      INSERT INTO public.payroll_history (
        id, archive_id, emp_id, name, emp_name, department, month_year, from_date, to_date,
        days_worked, scan_days, paid_leave_days, paid_day_off_days, unpaid_day_off_days,
        total_hours, base_salary, calculated_salary, allowances, ot_pay,
        late_minutes_total, late_deduction,
        nssf_deduction, tax_deduction, loan_deduction, other_deductions, net_salary,
        review_status, finalized_date, status
      ) VALUES (
        v_hist.id, p_payload->>'archive_id', p_payload->>'emp_id', p_payload->>'name',
        coalesce(p_payload->>'emp_name', p_payload->>'name'), p_payload->>'department',
        p_payload->>'month_year', v_hist.from_date, v_hist.to_date,
        v_days_worked, v_scan_days, v_paid_leave_days, v_paid_day_off_days, v_unpaid_day_off_days,
        v_total_hours, v_base_salary, v_calculated_salary, v_allowances, v_ot_pay,
        v_late_minutes_total, v_late_deduction,
        v_nssf_deduction, v_tax_deduction, v_loan_deduction, v_other_deductions, v_net_salary,
        coalesce(p_payload->>'review_status', 'Approved'),
        coalesce((p_payload->>'finalized_date')::timestamptz, now()),
        coalesce(p_payload->>'status', 'Finalized & Locked')
      );
    END;
    RETURN jsonb_build_object('ok', true);
  END IF;

  IF p_action = 'insert_modification' THEN
    IF NOT v_can_adjust THEN
      RETURN jsonb_build_object('ok', false, 'message', 'អ្នកមិនមានសិទ្ធិកែតម្រូវ Pay Slip ទេ។');
    END IF;
    INSERT INTO public.payroll_modifications (
      id, payroll_id, emp_id, emp_name, department, month_year, modified_at,
      modified_by_id, modified_by_name, modified_by_role, reason, resent_to_employee,
      net_before, net_after, changes
    ) VALUES (
      (jsonb_populate_record(NULL::public.payroll_modifications, jsonb_build_object('id', coalesce(nullif(btrim(p_payload->>'id'), ''), gen_random_uuid()::text)))).id,
      p_payload->>'payroll_id',
      p_payload->>'emp_id',
      p_payload->>'emp_name',
      p_payload->>'department',
      p_payload->>'month_year',
      coalesce((p_payload->>'modified_at')::timestamptz, now()),
      p_payload->>'modified_by_id',
      p_payload->>'modified_by_name',
      p_payload->>'modified_by_role',
      p_payload->>'reason',
      coalesce((p_payload->>'resent_to_employee')::boolean, false),
      greatest(0, coalesce((p_payload->>'net_before')::double precision, 0)),
      greatest(0, coalesce((p_payload->>'net_after')::double precision, 0)),
      coalesce(p_payload->'changes', '[]'::jsonb)
    )
    ON CONFLICT (id) DO NOTHING;
    RETURN jsonb_build_object('ok', true);
  END IF;

  RETURN jsonb_build_object('ok', false, 'message', 'Invalid payroll action.');
END;
$$;

CREATE OR REPLACE FUNCTION public.app_write_loan(
  p_actor_emp_id text,
  p_actor_device_id text,
  p_action text,
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_allowed boolean :=
    public.app_actor_has_permission(p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager', 'finance'], 'loans_manage', NULL)
    OR public.app_actor_has_permission(p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager', 'finance'], 'payroll_finalize', NULL);
BEGIN
  IF NOT v_allowed THEN
    RETURN jsonb_build_object('ok', false, 'message', 'អ្នកមិនមានសិទ្ធិគ្រប់គ្រងទិន្នន័យប្រាក់កម្ចីទេ។');
  END IF;

  IF to_regclass('public.employee_loans') IS NULL OR to_regclass('public.loan_repayments') IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'MISSING_TABLE', 'message', 'employee_loans table not found');
  END IF;

  IF p_action = 'create_loan' THEN
    INSERT INTO public.employee_loans (
      id, loan_id, emp_id, emp_name, department, principal_amount, loan_date,
      start_month, monthly_deduction, repayment_months, paid_amount, remaining_balance,
      status, note, created_by, created_at, updated_at
    ) VALUES (
      coalesce(p_payload->>'id', p_payload->>'loan_id'),
      p_payload->>'loan_id',
      p_payload->>'emp_id',
      p_payload->>'emp_name',
      p_payload->>'department',
      (p_payload->>'principal_amount')::double precision,
      p_payload->>'loan_date',
      p_payload->>'start_month',
      (p_payload->>'monthly_deduction')::double precision,
      coalesce((p_payload->>'repayment_months')::integer, 1),
      coalesce((p_payload->>'paid_amount')::double precision, 0),
      (p_payload->>'remaining_balance')::double precision,
      coalesce(p_payload->>'status', 'Active'),
      p_payload->>'note',
      coalesce(p_payload->>'created_by', p_actor_emp_id),
      coalesce((p_payload->>'created_at')::timestamptz, now()),
      coalesce((p_payload->>'updated_at')::timestamptz, now())
    );
    RETURN jsonb_build_object('ok', true);
  END IF;

  IF p_action = 'update_loan' THEN
    UPDATE public.employee_loans
    SET
      monthly_deduction = coalesce((p_payload->>'monthly_deduction')::double precision, monthly_deduction),
      repayment_months = coalesce((p_payload->>'repayment_months')::integer, repayment_months),
      start_month = coalesce(p_payload->>'start_month', start_month),
      note = CASE WHEN p_payload ? 'note' THEN p_payload->>'note' ELSE note END,
      status = coalesce(p_payload->>'status', status),
      paid_amount = coalesce((p_payload->>'paid_amount')::double precision, paid_amount),
      remaining_balance = coalesce((p_payload->>'remaining_balance')::double precision, remaining_balance),
      updated_at = now()
    WHERE loan_id = p_payload->>'loan_id';
    RETURN jsonb_build_object('ok', true);
  END IF;

  IF p_action = 'insert_repayment' THEN
    INSERT INTO public.loan_repayments (
      id, repayment_id, loan_id, emp_id, payroll_id, month_year, amount,
      balance_before, balance_after, payment_type, note, recorded_by, recorded_at
    ) VALUES (
      coalesce(p_payload->>'id', p_payload->>'repayment_id'),
      p_payload->>'repayment_id',
      p_payload->>'loan_id',
      p_payload->>'emp_id',
      p_payload->>'payroll_id',
      p_payload->>'month_year',
      (p_payload->>'amount')::double precision,
      (p_payload->>'balance_before')::double precision,
      (p_payload->>'balance_after')::double precision,
      coalesce(p_payload->>'payment_type', 'manual_payment'),
      p_payload->>'note',
      coalesce(p_payload->>'recorded_by', p_actor_emp_id),
      coalesce((p_payload->>'recorded_at')::timestamptz, now())
    )
    ON CONFLICT DO NOTHING;
    RETURN jsonb_build_object('ok', true);
  END IF;

  RETURN jsonb_build_object('ok', false, 'message', 'Invalid loan action.');
END;
$$;

CREATE OR REPLACE FUNCTION public.app_write_audit_log(
  p_actor_emp_id text,
  p_actor_device_id text,
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_verified_bound_actor(p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager', 'finance', 'staff']) THEN
    RETURN jsonb_build_object('ok', false, 'message', 'Unauthorized.');
  END IF;

  BEGIN
    INSERT INTO public.audit_log (
      timestamp, actor_emp_id, actor_name, actor_role, action, target, result, details
    ) VALUES (
      coalesce((p_payload->>'timestamp')::timestamptz, now()),
      p_actor_emp_id,
      coalesce(p_payload->>'actor_name', p_actor_emp_id),
      coalesce(p_payload->>'actor_role', 'Staff'),
      coalesce(p_payload->>'action', ''),
      coalesce(p_payload->>'target', ''),
      coalesce(p_payload->>'result', 'OK'),
      p_payload->>'details'
    );
  EXCEPTION WHEN SQLSTATE '23502' THEN
    INSERT INTO public.audit_log (
      id, timestamp, actor_emp_id, actor_name, actor_role, action, target, result, details
    ) VALUES (
      (jsonb_populate_record(NULL::public.audit_log, jsonb_build_object('id', gen_random_uuid()::text))).id,
      coalesce((p_payload->>'timestamp')::timestamptz, now()),
      p_actor_emp_id,
      coalesce(p_payload->>'actor_name', p_actor_emp_id),
      coalesce(p_payload->>'actor_role', 'Staff'),
      coalesce(p_payload->>'action', ''),
      coalesce(p_payload->>'target', ''),
      coalesce(p_payload->>'result', 'OK'),
      p_payload->>'details'
    );
  END;
  RETURN jsonb_build_object('ok', true);
END;
$$;

-- ============================================================================
-- SECTION 6: STRICT TABLE RLS LOCKDOWN & EXPLICIT FUNCTION GRANTS
-- ============================================================================

-- 6.1 Lock down `employees` direct table access
ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.employees FROM anon, authenticated;
DROP POLICY IF EXISTS "allow_app_access_employees" ON public.employees;

-- 6.2 `settings`: read-only for public non-secret keys; writes via verified RPCs
ALTER TABLE public.settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "allow_app_access_settings" ON public.settings;
DROP POLICY IF EXISTS "settings_non_secret_write" ON public.settings;
DROP POLICY IF EXISTS "settings_public_read" ON public.settings;

CREATE POLICY "settings_public_read"
  ON public.settings FOR SELECT TO anon, authenticated
  USING (config_name NOT IN ('Office_QR_Secret', 'Telegram_Bot_Token', 'Accounting_Telegram_Bot_Token', 'Bootstrap_Admin_Completed'));

REVOKE INSERT, UPDATE, DELETE ON public.settings FROM anon, authenticated;

-- 6.3 Revoke direct table access across all operational tables
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'attendance',
    'departments',
    'leave_requests',
    'payroll',
    'payroll_history',
    'payroll_modifications',
    'employee_loans',
    'loan_repayments',
    'income',
    'expense',
    'accounting_categories',
    'audit_log'
  ]
  LOOP
    IF to_regclass('public.' || tbl) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
      EXECUTE format('DROP POLICY IF EXISTS "allow_app_access_%s" ON public.%I', tbl, tbl);
      EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', tbl);
    END IF;
  END LOOP;
END $$;

-- 6.4 Explicit RPC grants (internal helpers stay revoked from PUBLIC/anon/authenticated)
REVOKE ALL ON FUNCTION public.issue_app_session(text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._touch_app_session(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._insert_server_audit_log(text, text, text, text, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._verify_office_qr_secret_internal(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.normalize_cambodia_phone(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.parse_clock_to_seconds(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_verified_bound_actor(text, text, text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_actor_has_permission(text, text, text[], text, text) FROM PUBLIC;

REVOKE ALL ON FUNCTION public.app_revoke_session(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_list_own_sessions(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_revoke_own_session_by_id(text, text, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_revoke_other_own_sessions(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.verify_actor_session(text, text, text[], text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.check_app_bootstrap_status() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.verify_employee_pin_login(text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.bootstrap_first_admin(text, text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.verify_office_qr_secret(text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_get_secret_settings(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_upsert_secret_setting(text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_upsert_employee(text, text, boolean, text, text, text, text, text, text, double precision, text, text, text, text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_reset_employee_device(text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_delete_employee(text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.change_own_employee_pin(text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_fetch_scoped_table(text, text, text, integer, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_upsert_public_setting(text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_submit_day_off_preference(text, text, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_submit_day_off_swap(text, text, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_tag_attendance_shift(text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_record_attendance(text, text, text, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_upsert_leave_request(text, text, text, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_manage_department(text, text, text, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_write_accounting(text, text, text, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_write_payroll(text, text, text, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_write_loan(text, text, text, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_write_audit_log(text, text, jsonb) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.app_revoke_session(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.app_list_own_sessions(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.app_revoke_own_session_by_id(text, text, uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.app_revoke_other_own_sessions(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_actor_session(text, text, text[], text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_app_bootstrap_status() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_employee_pin_login(text, text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_office_qr_secret(text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_secret_settings(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_upsert_secret_setting(text, text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_upsert_employee(text, text, boolean, text, text, text, text, text, text, double precision, text, text, text, text, text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_reset_employee_device(text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_employee(text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.change_own_employee_pin(text, text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.app_fetch_scoped_table(text, text, text, integer, text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.app_upsert_public_setting(text, text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.app_submit_day_off_preference(text, text, jsonb) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.app_submit_day_off_swap(text, text, jsonb) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.app_tag_attendance_shift(text, text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.app_record_attendance(text, text, text, jsonb) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.app_upsert_leave_request(text, text, text, jsonb) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.app_manage_department(text, text, text, jsonb) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.app_write_accounting(text, text, text, jsonb) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.app_write_payroll(text, text, text, jsonb) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.app_write_loan(text, text, text, jsonb) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.app_write_audit_log(text, text, jsonb) TO anon, authenticated;

-- Only allow anon bootstrap_first_admin on a fresh uninitialized DB; revoke automatically once initialized
DO $$
DECLARE
  v_emp_exists boolean := false;
  v_boot_done boolean := false;
BEGIN
  SELECT EXISTS (SELECT 1 FROM public.employees) INTO v_emp_exists;
  SELECT EXISTS (
    SELECT 1 FROM public.settings
    WHERE config_name = 'Bootstrap_Admin_Completed'
      AND lower(btrim(config_value)) = 'true'
  ) INTO v_boot_done;

  IF v_emp_exists OR v_boot_done THEN
    REVOKE ALL ON FUNCTION public.bootstrap_first_admin(text, text, text, text, text) FROM anon, authenticated;
  ELSE
    GRANT EXECUTE ON FUNCTION public.bootstrap_first_admin(text, text, text, text, text) TO anon, authenticated;
  END IF;
END $$;

-- ============================================================================
-- SECTION 7: PERSISTENT SERVERLESS API RATE LIMITING (SERVICE ROLE ONLY)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.api_rate_limits (
  key text NOT NULL,
  window_start timestamptz NOT NULL,
  count integer NOT NULL DEFAULT 0,
  PRIMARY KEY (key, window_start)
);

CREATE INDEX IF NOT EXISTS idx_api_rate_limits_window_start
  ON public.api_rate_limits (window_start);

ALTER TABLE public.api_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.api_rate_limits FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.cleanup_api_rate_limits(
  p_older_than interval DEFAULT interval '1 hour'
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deleted integer := 0;
BEGIN
  DELETE FROM public.api_rate_limits
  WHERE window_start < now() - p_older_than;
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;

CREATE OR REPLACE FUNCTION public.check_and_increment_api_rate_limit(
  p_key text,
  p_window_seconds integer DEFAULT 60,
  p_max_count integer DEFAULT 8
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_key text := btrim(coalesce(p_key, ''));
  v_window integer := greatest(1, coalesce(p_window_seconds, 60));
  v_max integer := greatest(1, coalesce(p_max_count, 8));
  v_window_start timestamptz;
  v_count integer := 0;
BEGIN
  IF v_key = '' THEN
    RETURN jsonb_build_object('ok', false, 'allowed', false, 'count', 0, 'limit', v_max);
  END IF;

  v_window_start := to_timestamp(floor(extract(epoch FROM now()) / v_window) * v_window);

  INSERT INTO public.api_rate_limits (key, window_start, count)
  VALUES (v_key, v_window_start, 1)
  ON CONFLICT (key, window_start)
  DO UPDATE SET count = public.api_rate_limits.count + 1
  RETURNING count INTO v_count;

  -- Opportunistic cleanup of expired windows older than 1 hour
  IF v_count = 1 THEN
    PERFORM public.cleanup_api_rate_limits(interval '1 hour');
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'allowed', v_count <= v_max,
    'count', v_count,
    'limit', v_max,
    'window_start', v_window_start
  );
END;
$$;

REVOKE ALL ON FUNCTION public.cleanup_api_rate_limits(interval) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.check_and_increment_api_rate_limit(text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_api_rate_limits(interval) TO service_role;
GRANT EXECUTE ON FUNCTION public.check_and_increment_api_rate_limit(text, integer, integer) TO service_role;

