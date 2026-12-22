-- ============================================================================
-- Smart Attendance & HR Management System
-- Supabase Project Ref: shlwtwruzondickivsoz
-- Run this script in Supabase Dashboard -> SQL Editor (Safe / Idempotent)
-- ============================================================================

-- 1. Add 6-Digit Login PIN & Single-Device Binding columns to `employees`
ALTER TABLE IF EXISTS public.employees
  ADD COLUMN IF NOT EXISTS login_pin text,
  ADD COLUMN IF NOT EXISTS auth_user_id uuid,
  ADD COLUMN IF NOT EXISTS username text,
  ADD COLUMN IF NOT EXISTS gender text DEFAULT 'Male',
  ADD COLUMN IF NOT EXISTS bound_device_id text,
  ADD COLUMN IF NOT EXISTS bound_device_label text,
  ADD COLUMN IF NOT EXISTS device_bound_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_employees_phone
  ON public.employees (phone);

CREATE INDEX IF NOT EXISTS idx_employees_bound_device_id
  ON public.employees (bound_device_id);

-- 2. Add GPS, Accuracy, Device & Live Camera Selfie columns to `attendance`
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
  ADD COLUMN IF NOT EXISTS verification_method text DEFAULT 'QR_GPS';

-- 3. Add optional metadata columns on `departments`, `leave_requests`, `payroll`, `audit_log`
ALTER TABLE IF EXISTS public.departments
  ADD COLUMN IF NOT EXISTS manager_name text;

ALTER TABLE IF EXISTS public.leave_requests
  ADD COLUMN IF NOT EXISTS department text;

ALTER TABLE IF EXISTS public.payroll
  ADD COLUMN IF NOT EXISTS emp_name text,
  ADD COLUMN IF NOT EXISTS department text,
  ADD COLUMN IF NOT EXISTS sent_to_employee boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS sent_by text,
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS employee_comment text;

ALTER TABLE IF EXISTS public.audit_log
  ADD COLUMN IF NOT EXISTS details text;

-- 4. Create `payroll_modifications` table for permanent Pay Slip edit audit trail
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

-- 5. Seed Max_GPS_Accuracy_Meters and Office_QR_Secret defaults in `settings` if missing
INSERT INTO public.settings (config_name, config_value, updated_at)
VALUES
  ('Max_GPS_Accuracy_Meters', '300', now()),
  ('Office_QR_Secret', 'OFFQR-VKSTORE-01', now())
ON CONFLICT (config_name) DO NOTHING;

-- 6. Enable RLS + full app read/write policies across ALL tables
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'employees',
    'attendance',
    'departments',
    'leave_requests',
    'payroll',
    'payroll_history',
    'payroll_modifications',
    'income',
    'expense',
    'accounting_categories',
    'audit_log',
    'settings'
  ]
  LOOP
    IF to_regclass('public.' || tbl) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
      EXECUTE format('DROP POLICY IF EXISTS "allow_app_access_%s" ON public.%I', tbl, tbl);
      EXECUTE format(
        'CREATE POLICY "allow_app_access_%s" ON public.%I FOR ALL TO anon, authenticated USING (true) WITH CHECK (true)',
        tbl,
        tbl
      );
    END IF;
  END LOOP;
END $$;
