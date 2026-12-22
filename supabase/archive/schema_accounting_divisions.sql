-- ============================================================================
-- Accounting Multi-Division, Actual Cash & QR Split Schema Migration
-- Safe / Idempotent: adds missing columns on `public.income` & `public.expense`
-- Run this script in Supabase Dashboard -> SQL Editor
-- ============================================================================

-- 1. Add division (`div1` | `div2` | `div3`), actual_cash_amount, and qr_amount to `income`
ALTER TABLE IF EXISTS public.income
  ADD COLUMN IF NOT EXISTS division text NOT NULL DEFAULT 'div1',
  ADD COLUMN IF NOT EXISTS actual_cash_amount double precision,
  ADD COLUMN IF NOT EXISTS qr_amount double precision NOT NULL DEFAULT 0;

-- 2. Add division (`div1` | `div2` | `div3`) to `expense`
ALTER TABLE IF EXISTS public.expense
  ADD COLUMN IF NOT EXISTS division text NOT NULL DEFAULT 'div1';

-- 3. Helpful non-destructive indexes for date & division filtering
CREATE INDEX IF NOT EXISTS idx_income_date_division
  ON public.income (date DESC, division);

CREATE INDEX IF NOT EXISTS idx_expense_date_division
  ON public.expense (date DESC, division);
