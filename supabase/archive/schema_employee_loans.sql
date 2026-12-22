-- ============================================================================
-- Employee Loan Management & Automatic Payroll Repayment Schema Migration
-- Safe / Idempotent: Creates `public.employee_loans` and `public.loan_repayments`
-- Run this script in Supabase Dashboard -> SQL Editor
-- ============================================================================

-- 1. Employee Loans Table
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

-- 2. Loan Repayments History Table (Audit & Duplicate Deduction Guard)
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

-- Prevent duplicate automatic payroll deductions for the same loan in the same month
CREATE UNIQUE INDEX IF NOT EXISTS idx_loan_repayments_unique_monthly_payroll
  ON public.loan_repayments (loan_id, month_year)
  WHERE payment_type = 'payroll_deduction' AND month_year IS NOT NULL;

-- 3. Enable RLS + App Access Policies (matches existing schema_auth_device_binding.sql)
ALTER TABLE public.employee_loans ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "allow_app_access_employee_loans" ON public.employee_loans;
CREATE POLICY "allow_app_access_employee_loans"
  ON public.employee_loans FOR ALL TO anon, authenticated
  USING (true) WITH CHECK (true);

ALTER TABLE public.loan_repayments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "allow_app_access_loan_repayments" ON public.loan_repayments;
CREATE POLICY "allow_app_access_loan_repayments"
  ON public.loan_repayments FOR ALL TO anon, authenticated
  USING (true) WITH CHECK (true);
