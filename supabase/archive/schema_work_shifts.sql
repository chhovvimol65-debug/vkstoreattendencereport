-- Optional / Recommended Schema Migration for 2-Shift Working Hours System
-- Note: The application also persists shift assignments and tags safely via `settings`
-- (`Shift_Schedule_Config_Json`, `Employee_Shifts_Json`, `Attendance_Shift_Tags_Json`),
-- so the app works immediately even before running this SQL.
-- Run this script in Supabase SQL Editor when you are ready to store native columns
-- and allow 2 attendance rows per employee per date (`shift1` + `shift2`).

-- 1. Store employee shift assignment (`shift1`, `shift2`, or `both`)
ALTER TABLE public.employees
  ADD COLUMN IF NOT EXISTS shift_assignment TEXT NOT NULL DEFAULT 'shift1';

-- 2. Store shift identifier and label on each attendance scan row
ALTER TABLE public.attendance
  ADD COLUMN IF NOT EXISTS shift_id TEXT NOT NULL DEFAULT 'shift1',
  ADD COLUMN IF NOT EXISTS shift_label TEXT;

-- 3. If your `attendance` table currently enforces a unique constraint or index on (emp_id, date),
-- replace it with (emp_id, date, shift_id) so 2-shift employees can store 2 rows per day:
-- (Inspect constraints first in Supabase Table Editor / pg_indexes before dropping any custom index)
-- ALTER TABLE public.attendance DROP CONSTRAINT IF EXISTS attendance_emp_id_date_key;
-- CREATE UNIQUE INDEX IF NOT EXISTS attendance_emp_date_shift_uidx
--   ON public.attendance (emp_id, date, shift_id);
