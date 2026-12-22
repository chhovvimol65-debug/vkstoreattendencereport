-- ============================================================================
-- Phase 3: Immediate Fixes (P1), Full Security Hardening (P2) &
--          Database Standardization + Performance (P3)
-- Project Ref: shlwtwruzondickivsoz
--
-- IMPORTANT DEPLOYMENT ORDER:
-- 1. Deploy updated application code (`server.ts` + frontend `src/`) AND ensure
--    `SUPABASE_SERVICE_ROLE_KEY` is configured in Server Environment Variables.
-- 2. Run this entire script once in Supabase Dashboard -> SQL Editor.
--
-- SAFETY GUARANTEES:
-- - Fully idempotent (safe to re-run).
-- - Zero destructive operations (never drops tables, columns, or rows).
-- - Foreign keys use `NOT VALID` so existing historical rows remain untouched.
-- - Existing plaintext 6-digit PINs are transparently upgraded to bcrypt hashes.
-- ============================================================================

-- Ensure pgcrypto is enabled for bcrypt PIN hashing
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- SECTION 1 (PRIORITY 1 + 3): SCHEMA STANDARDIZATION & INDEXES
-- ============================================================================

-- 1.1 Ensure `employees` required columns exist
ALTER TABLE IF EXISTS public.employees
  ADD COLUMN IF NOT EXISTS shift_assignment text NOT NULL DEFAULT 'shift1',
  ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now();

-- 1.2 Ensure `attendance` 2-shift + audit columns exist
ALTER TABLE IF EXISTS public.attendance
  ADD COLUMN IF NOT EXISTS shift_id text NOT NULL DEFAULT 'shift1',
  ADD COLUMN IF NOT EXISTS shift_label text,
  ADD COLUMN IF NOT EXISTS scheduled_start text,
  ADD COLUMN IF NOT EXISTS scheduled_end text,
  ADD COLUMN IF NOT EXISTS late_minutes integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS early_leave_minutes integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS gps_accuracy_meters double precision,
  ADD COLUMN IF NOT EXISTS within_radius boolean DEFAULT true,
  ADD COLUMN IF NOT EXISTS verification_method text DEFAULT 'QR_GPS';

-- 1.3 Ensure `payroll_history` includes NSSF, Tax & emp_name (Priority 3 parity with `payroll`)
ALTER TABLE IF EXISTS public.payroll_history
  ADD COLUMN IF NOT EXISTS emp_name text,
  ADD COLUMN IF NOT EXISTS nssf_deduction double precision NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS tax_deduction double precision NOT NULL DEFAULT 0;

-- 1.4 Ensure `audit_log` has actor_emp_id & details
ALTER TABLE IF EXISTS public.audit_log
  ADD COLUMN IF NOT EXISTS actor_emp_id text,
  ADD COLUMN IF NOT EXISTS details text;

-- 1.5 Performance indexes for date-windowed & scoped queries
CREATE INDEX IF NOT EXISTS idx_attendance_emp_date_shift
  ON public.attendance (emp_id, date DESC, shift_id);

CREATE INDEX IF NOT EXISTS idx_attendance_date
  ON public.attendance (date DESC);

CREATE INDEX IF NOT EXISTS idx_payroll_month_emp
  ON public.payroll (month_year DESC, emp_id);

CREATE INDEX IF NOT EXISTS idx_payroll_history_month_emp
  ON public.payroll_history (month_year DESC, emp_id);

CREATE INDEX IF NOT EXISTS idx_leave_requests_emp_status
  ON public.leave_requests (emp_id, status);

CREATE INDEX IF NOT EXISTS idx_audit_log_timestamp
  ON public.audit_log (timestamp DESC);

CREATE INDEX IF NOT EXISTS idx_income_date
  ON public.income (date DESC);

CREATE INDEX IF NOT EXISTS idx_expense_date
  ON public.expense (date DESC);

-- 1.6 Non-destructive Foreign Keys (`NOT VALID` preserves historical records while enforcing new writes)
DO $$
DECLARE
  v_has_emp_unique boolean := false;
  v_dup_count bigint := 0;
BEGIN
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

-- ============================================================================
-- SECTION 2 (PRIORITY 1 + 2): FIX `employees_public` VIEW & `pgcrypto` PIN HASHING
-- ============================================================================

-- 2.1 Migrate existing plaintext 6-digit PINs in `employees` to bcrypt hashes
UPDATE public.employees
SET
  login_pin = extensions.crypt(btrim(login_pin), extensions.gen_salt('bf')),
  updated_at = now()
WHERE btrim(coalesce(login_pin, '')) ~ '^\d{6}$';

-- 2.2 Fix `employees_public` 401/42501 error with explicit `security_invoker = false`
CREATE OR REPLACE VIEW public.employees_public
WITH (security_invoker = false) AS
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
  bound_device_id,
  bound_device_label,
  device_bound_at,
  shift_assignment,
  (
    login_pin IS NOT NULL
    AND (btrim(login_pin) ~ '^\d{6}$' OR btrim(login_pin) ~ '^\$2[aby]\$')
  ) AS has_pin
FROM public.employees;

GRANT SELECT ON public.employees_public TO anon, authenticated;

-- 2.3 Dedicated SECURITY DEFINER backup RPC for fetching `employees_public`
CREATE OR REPLACE FUNCTION public.get_employees_public()
RETURNS SETOF public.employees_public
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT * FROM public.employees_public ORDER BY emp_id ASC;
$$;

-- 2.4 Update `verify_employee_pin_login` to verify bcrypt hashes (and auto-upgrade any plaintext PIN)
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
  v_emp public.employees%ROWTYPE;
  v_other_emp public.employees%ROWTYPE;
  v_emp_count bigint := 0;
  v_was_unbound boolean := false;
  v_stored_pin text;
  v_pin_matches boolean := false;
  v_needs_pin_upgrade boolean := false;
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

  SELECT count(*) INTO v_emp_count FROM public.employees;
  IF v_emp_count = 0 THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'DB_EMPTY',
      'message', 'តារាង employees ក្នុង Supabase Database នៅទទេ (០ ជួរ)។ សូមចុចប៊ូតុង "បង្កើតគណនី Admin ដំបូង" ខាងក្រោម ដើម្បីចុះឈ្មោះ Admin ចូល Supabase ជាមុនសិន។'
    );
  END IF;

  SELECT * INTO v_emp
  FROM public.employees
  WHERE public.normalize_cambodia_phone(phone) = v_norm_phone
  LIMIT 1;

  IF NOT FOUND THEN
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
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'WRONG_PIN',
      'message', 'លេខកូដ PIN ៦ ខ្ទង់មិនត្រឹមត្រូវទេ។ សូមពិនិត្យម្តងទៀត ឬទាក់ទង Admin ដើម្បីកំណត់ PIN ថ្មី។'
    );
  END IF;

  -- Enforce 1-Account-1-Device
  IF coalesce(v_emp.bound_device_id, '') <> '' AND v_emp.bound_device_id <> p_device_id THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'DEVICE_LOCKED',
      'message', format('គណនី %s (%s) ត្រូវបានចងភ្ជាប់ជាមួយឧបករណ៍ផ្សេង (%s) រួចហើយ។ សូមទាក់ទង Admin ដើម្បី Reset ឧបករណ៍។',
        v_emp.name, v_emp.emp_id, coalesce(v_emp.bound_device_label, v_emp.bound_device_id))
    );
  END IF;

  -- Enforce 1-Device-1-Staff for non-Admin roles
  IF lower(coalesce(v_emp.role, 'staff')) <> 'admin' THEN
    SELECT * INTO v_other_emp
    FROM public.employees
    WHERE emp_id <> v_emp.emp_id
      AND lower(coalesce(role, 'staff')) <> 'admin'
      AND bound_device_id = p_device_id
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

  IF v_was_unbound OR v_needs_pin_upgrade THEN
    UPDATE public.employees
    SET
      bound_device_id = CASE WHEN v_was_unbound THEN p_device_id ELSE bound_device_id END,
      bound_device_label = CASE WHEN v_was_unbound THEN p_device_label ELSE bound_device_label END,
      device_bound_at = CASE WHEN v_was_unbound THEN now() ELSE device_bound_at END,
      login_pin = CASE WHEN v_needs_pin_upgrade THEN crypt(v_clean_pin, gen_salt('bf')) ELSE login_pin END,
      updated_at = now()
    WHERE id = v_emp.id
    RETURNING * INTO v_emp;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'was_unbound', v_was_unbound,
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
      'shift_assignment', coalesce(v_emp.shift_assignment, 'shift1'),
      'has_pin', true
    )
  );
END;
$$;

-- 2.5 Update `bootstrap_first_admin` to store bcrypt-hashed PIN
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
  v_emp public.employees%ROWTYPE;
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

  SELECT count(*) INTO v_count FROM public.employees;
  IF v_count > 0 THEN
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

  RETURN jsonb_build_object(
    'ok', true,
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
      'shift_assignment', coalesce(v_emp.shift_assignment, 'shift1'),
      'has_pin', true
    )
  );
END;
$$;

-- 2.6 Fix `admin_upsert_employee` (`salary_type` on UPDATE + bcrypt PIN hashing)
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
  SELECT * INTO v_actor
  FROM public.employees
  WHERE emp_id = p_actor_emp_id
    AND lower(coalesce(status, '')) = 'active'
    AND bound_device_id = p_actor_device_id
  LIMIT 1;

  IF NOT FOUND OR NOT public.app_actor_has_permission(
    p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager'],
    CASE WHEN p_is_create THEN 'emp_add' ELSE 'emp_edit' END, NULL
  ) THEN
    RETURN jsonb_build_object('ok', false, 'message', 'អ្នកមិនមានសិទ្ធិគ្រប់គ្រងព័ត៌មានបុគ្គលិកទេ។');
  END IF;

  IF lower(coalesce(v_actor.role, '')) <> 'admin' AND lower(coalesce(p_role, 'staff')) IN ('admin', 'manager') THEN
    RETURN jsonb_build_object('ok', false, 'message', 'មានតែ Admin ប៉ុណ្ណោះដែលមានសិទ្ធិកំណត់តួនាទី Admin ឬ Manager។');
  END IF;

  IF p_is_create THEN
    IF v_clean_pin !~ '^\d{6}$' THEN
      RETURN jsonb_build_object('ok', false, 'message', 'សូមបញ្ចូលលេខកូដ PIN ៦ ខ្ទង់ (0-9)។');
    END IF;

    INSERT INTO public.employees (
      id, emp_id, name, gender, department, position, role, base_salary,
      salary_type, status, phone, email, username, shift_assignment, login_pin
    ) VALUES (
      gen_random_uuid(), p_emp_id, btrim(p_name), coalesce(p_gender, 'Male'),
      p_department, p_position, p_role, coalesce(p_base_salary, 0),
      coalesce(p_salary_type, 'KHR'), v_norm_status, btrim(p_phone),
      nullif(btrim(coalesce(p_email, '')), ''), nullif(btrim(coalesce(p_username, '')), ''),
      coalesce(p_shift_assignment, 'shift1'), crypt(v_clean_pin, gen_salt('bf'))
    )
    RETURNING * INTO v_saved;
  ELSE
    SELECT * INTO v_existing FROM public.employees WHERE emp_id = p_emp_id LIMIT 1;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('ok', false, 'message', 'រកមិនឃើញបុគ្គលិកនេះក្នុង Supabase ទេ។');
    END IF;

    IF lower(coalesce(v_actor.role, '')) <> 'admin' AND lower(coalesce(v_existing.role, '')) IN ('admin', 'manager') THEN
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
      updated_at = now()
    WHERE emp_id = p_emp_id
    RETURNING * INTO v_saved;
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

-- ============================================================================
-- SECTION 3 (PRIORITY 2 + 3): RBAC PERMISSION HELPER & VERIFIED READ/WRITE RPCs
-- ============================================================================

-- 3.1 Server-side Permission Checker (respects Role defaults + `User_Custom_Permissions_Json`)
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
SET search_path = public
AS $$
DECLARE
  v_emp public.employees%ROWTYPE;
  v_role text;
  v_custom_raw text;
  v_custom jsonb;
  v_emp_perm jsonb;
BEGIN
  IF coalesce(btrim(p_actor_emp_id), '') = '' OR coalesce(btrim(p_actor_device_id), '') = '' THEN
    RETURN false;
  END IF;

  SELECT * INTO v_emp
  FROM public.employees
  WHERE emp_id = p_actor_emp_id
    AND lower(coalesce(status, '')) = 'active'
    AND bound_device_id = p_actor_device_id
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  v_role := lower(coalesce(v_emp.role, 'staff'));

  -- Admin always has full system permission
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
        v_emp_perm := v_custom -> p_actor_emp_id;
        IF v_emp_perm IS NOT NULL THEN
          IF p_action_key IS NOT NULL AND (v_emp_perm -> 'actions' ? p_action_key) THEN
            RETURN coalesce((v_emp_perm -> 'actions' ->> p_action_key)::boolean, false);
          END IF;
          IF p_view_key IS NOT NULL AND (v_emp_perm -> 'views' ? p_view_key) THEN
            RETURN coalesce((v_emp_perm -> 'views' ->> p_view_key)::boolean, false);
          END IF;
        END IF;
      EXCEPTION WHEN others THEN
        -- Fall through to default role check if JSON is malformed
      END;
    END IF;
  END IF;

  RETURN (v_role = ANY(p_allowed_roles));
END;
$$;

-- 3.2 Update admin_reset_employee_device & admin_delete_employee to respect permission helper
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

  DELETE FROM public.employees WHERE emp_id = p_target_emp_id;
  RETURN jsonb_build_object('ok', true);
END;
$$;

-- 3.3 Scoped Read RPC (Enforces server-side RBAC + row-level emp_id filtering)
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
        WHERE (v_all OR emp_id = p_actor_emp_id)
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
        WHERE (v_all OR emp_id = p_actor_emp_id)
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
        AND (v_all OR emp_id = p_actor_emp_id)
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
      WHERE (v_all OR emp_id = p_actor_emp_id)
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
      WHERE (v_all OR emp_id = p_actor_emp_id)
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
      WHERE (v_all OR emp_id = p_actor_emp_id)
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
      WHERE (v_all OR emp_id = p_actor_emp_id)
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
      WHERE (v_all OR emp_id = p_actor_emp_id)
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

-- 3.4 Verified Public Setting Upsert RPC (blocks direct anon tampering on `settings`)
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

  IF p_config_name IN ('Office_QR_Secret', 'Telegram_Bot_Token', 'Accounting_Telegram_Bot_Token') THEN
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

-- 3.5 Atomic Day-Off Preference & Swap RPCs (prevents concurrent JSON overwrite race conditions!)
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

  IF v_target_emp <> p_actor_emp_id AND NOT public.app_actor_has_permission(
    p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager'], 'dayoff_manage', NULL
  ) THEN
    RETURN jsonb_build_object('ok', false, 'message', 'អ្នកមិនមានសិទ្ធិផ្ញើសំណើ Day Off ជំនួសបុគ្គលិកផ្សេងទេ។');
  END IF;

  -- Row-level lock prevents concurrent race conditions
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

  IF v_req_emp <> p_actor_emp_id AND NOT public.app_actor_has_permission(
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

-- 3.6 Atomic Attendance Shift Tag RPC (no concurrency overwrite!)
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

-- 3.7 Attendance Write RPC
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
  v_log_id text := btrim(coalesce(p_payload->>'log_id', ''));
  v_updated integer := 0;
  v_typed public.attendance%ROWTYPE;
  v_shift_id text := coalesce(nullif(lower(btrim(p_payload->>'shift_id')), ''), 'shift1');
  v_scheduled_start text := nullif(btrim(p_payload->>'scheduled_start'), '');
  v_scheduled_end text := nullif(btrim(p_payload->>'scheduled_end'), '');
  v_late_minutes integer := greatest(0, coalesce((p_payload->>'late_minutes')::integer, 0));
  v_early_leave_minutes integer := greatest(0, coalesce((p_payload->>'early_leave_minutes')::integer, 0));
BEGIN
  IF NOT public.is_verified_bound_actor(p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager', 'finance', 'staff']) THEN
    RETURN jsonb_build_object('ok', false, 'message', 'សម័យប្រើប្រាស់មិនត្រឹមត្រូវ ឬឧបករណ៍មិនត្រូវគ្នា។');
  END IF;

  IF v_target_emp <> p_actor_emp_id AND NOT v_can_manual THEN
    RETURN jsonb_build_object('ok', false, 'message', 'អ្នកមិនមានសិទ្ធិស្កេនវត្តមានជំនួសបុគ្គលិកផ្សេងទេ។');
  END IF;

  IF p_mode = 'check_in' THEN
    IF v_shift_id !~ '^shift[1-9][0-9]*$' THEN
      v_shift_id := 'shift1';
    END IF;

    v_typed := jsonb_populate_record(NULL::public.attendance, jsonb_build_object(
      'id', gen_random_uuid()::text,
      'date', nullif(btrim(p_payload->>'date'), ''),
      'check_in', nullif(btrim(p_payload->>'check_in'), '')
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
        p_payload->>'emp_name',
        v_typed.date,
        v_typed.check_in,
        coalesce(p_payload->>'status', 'Present'),
        (p_payload->>'latitude')::double precision,
        (p_payload->>'longitude')::double precision,
        (p_payload->>'latitude')::double precision,
        (p_payload->>'longitude')::double precision,
        (p_payload->>'distance_meters')::double precision,
        coalesce((p_payload->>'within_radius')::boolean, true),
        coalesce((p_payload->>'within_radius')::boolean, true),
        (p_payload->>'gps_accuracy_meters')::double precision,
        p_payload->>'device_id',
        p_payload->>'device_label',
        coalesce(p_payload->>'verification_method', 'QR_GPS'),
        v_shift_id,
        p_payload->>'shift_label',
        v_scheduled_start,
        v_scheduled_end,
        v_late_minutes
      );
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
        p_payload->>'emp_name',
        v_typed.date,
        v_typed.check_in,
        coalesce(p_payload->>'status', 'Present'),
        (p_payload->>'latitude')::double precision,
        (p_payload->>'longitude')::double precision,
        (p_payload->>'latitude')::double precision,
        (p_payload->>'longitude')::double precision,
        (p_payload->>'distance_meters')::double precision,
        coalesce((p_payload->>'within_radius')::boolean, true),
        coalesce((p_payload->>'within_radius')::boolean, true),
        (p_payload->>'gps_accuracy_meters')::double precision,
        p_payload->>'device_id',
        p_payload->>'device_label',
        coalesce(p_payload->>'verification_method', 'QR_GPS'),
        v_shift_id,
        p_payload->>'shift_label',
        v_scheduled_start,
        v_scheduled_end,
        v_late_minutes
      );
    END;
    RETURN jsonb_build_object('ok', true);
  END IF;

  IF p_mode = 'check_out' THEN
    v_typed := jsonb_populate_record(NULL::public.attendance, jsonb_build_object(
      'check_out', nullif(btrim(p_payload->>'check_out'), '')
    ));

    UPDATE public.attendance
    SET
      check_out = v_typed.check_out,
      work_hours = (p_payload->>'work_hours')::double precision,
      gps_accuracy_meters = coalesce((p_payload->>'gps_accuracy_meters')::double precision, gps_accuracy_meters),
      verification_method = coalesce(p_payload->>'verification_method', verification_method),
      early_leave_minutes = v_early_leave_minutes
    WHERE log_id = v_log_id
      AND (v_can_manual OR emp_id = p_actor_emp_id);
    GET DIAGNOSTICS v_updated = ROW_COUNT;

    IF v_updated = 0 AND coalesce(p_payload->>'date', '') <> '' THEN
      UPDATE public.attendance
      SET
        check_out = v_typed.check_out,
        work_hours = (p_payload->>'work_hours')::double precision,
        gps_accuracy_meters = coalesce((p_payload->>'gps_accuracy_meters')::double precision, gps_accuracy_meters),
        verification_method = coalesce(p_payload->>'verification_method', verification_method),
        early_leave_minutes = v_early_leave_minutes
      WHERE emp_id = v_target_emp
        AND date::text = left(btrim(p_payload->>'date'), 10)
        AND check_out IS NULL
        AND (v_can_manual OR emp_id = p_actor_emp_id);
    END IF;
    RETURN jsonb_build_object('ok', true);
  END IF;

  RETURN jsonb_build_object('ok', false, 'message', 'Invalid attendance mode.');
END;
$$;

-- 3.8 Leave Requests Write RPC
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
    IF v_target_emp <> p_actor_emp_id AND NOT v_can_approve THEN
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

-- 3.9 Departments Write RPC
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

-- 3.10 Accounting Write RPC (`income` & `expense`)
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

-- 3.11 Payroll & Payroll History / Modification Write RPC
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
  v_can_payroll boolean :=
    public.app_actor_has_permission(p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager', 'finance'], 'payroll_generate', NULL)
    OR public.app_actor_has_permission(p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager', 'finance'], 'payroll_adjust', NULL)
    OR public.app_actor_has_permission(p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager', 'finance'], 'payroll_send', NULL)
    OR public.app_actor_has_permission(p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager', 'finance'], 'payroll_finalize', NULL);
  v_updated integer := 0;
  v_pay public.payroll%ROWTYPE;
  v_hist public.payroll_history%ROWTYPE;
BEGIN
  IF p_action = 'review_payslip' THEN
    IF NOT public.is_verified_bound_actor(p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager', 'finance', 'staff']) THEN
      RETURN jsonb_build_object('ok', false, 'message', 'Unauthorized.');
    END IF;
    UPDATE public.payroll
    SET
      review_status = p_payload->>'review_status',
      reviewed_at = (p_payload->>'reviewed_at')::timestamptz,
      employee_comment = p_payload->>'employee_comment'
    WHERE payroll_id = p_payload->>'payroll_id'
      AND emp_id = p_actor_emp_id;
    RETURN jsonb_build_object('ok', true);
  END IF;

  IF NOT v_can_payroll THEN
    RETURN jsonb_build_object('ok', false, 'message', 'អ្នកមិនមានសិទ្ធិគ្រប់គ្រងទិន្នន័យប្រាក់ខែទេ។');
  END IF;

  IF p_action = 'delete_drafts' THEN
    DELETE FROM public.payroll
    WHERE month_year = p_payload->>'month_year'
      AND status = 'Draft';
    RETURN jsonb_build_object('ok', true);
  END IF;

  IF p_action = 'upsert_payroll' THEN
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
      days_worked = coalesce((p_payload->>'days_worked')::double precision, 0),
      total_hours = coalesce((p_payload->>'total_hours')::double precision, 0),
      base_salary = coalesce((p_payload->>'base_salary')::double precision, 0),
      calculated_salary = coalesce((p_payload->>'calculated_salary')::double precision, 0),
      allowances = coalesce((p_payload->>'allowances')::double precision, 0),
      ot_pay = coalesce((p_payload->>'ot_pay')::double precision, 0),
      nssf_deduction = coalesce((p_payload->>'nssf_deduction')::double precision, 0),
      tax_deduction = coalesce((p_payload->>'tax_deduction')::double precision, 0),
      loan_deduction = coalesce((p_payload->>'loan_deduction')::double precision, 0),
      other_deductions = coalesce((p_payload->>'other_deductions')::double precision, 0),
      net_salary = coalesce((p_payload->>'net_salary')::double precision, 0),
      status = coalesce(p_payload->>'status', 'Draft'),
      payment_status = coalesce(p_payload->>'payment_status', 'Pending'),
      review_status = coalesce(p_payload->>'review_status', 'Pending'),
      sent_to_employee = coalesce((p_payload->>'sent_to_employee')::boolean, false),
      sent_at = (p_payload->>'sent_at')::timestamptz,
      sent_by = p_payload->>'sent_by',
      reviewed_at = (p_payload->>'reviewed_at')::timestamptz,
      employee_comment = p_payload->>'employee_comment'
    WHERE payroll_id = p_payload->>'payroll_id';
    GET DIAGNOSTICS v_updated = ROW_COUNT;

    IF v_updated = 0 THEN
      BEGIN
        INSERT INTO public.payroll (
          payroll_id, emp_id, emp_name, department, month_year, from_date, to_date,
          days_worked, total_hours, base_salary, calculated_salary, allowances, ot_pay,
          nssf_deduction, tax_deduction, loan_deduction, other_deductions, net_salary,
          status, payment_status, review_status, sent_to_employee, sent_at, sent_by,
          reviewed_at, employee_comment
        ) VALUES (
          p_payload->>'payroll_id', p_payload->>'emp_id', p_payload->>'emp_name', p_payload->>'department',
          p_payload->>'month_year', v_pay.from_date, v_pay.to_date,
          coalesce((p_payload->>'days_worked')::double precision, 0),
          coalesce((p_payload->>'total_hours')::double precision, 0),
          coalesce((p_payload->>'base_salary')::double precision, 0),
          coalesce((p_payload->>'calculated_salary')::double precision, 0),
          coalesce((p_payload->>'allowances')::double precision, 0),
          coalesce((p_payload->>'ot_pay')::double precision, 0),
          coalesce((p_payload->>'nssf_deduction')::double precision, 0),
          coalesce((p_payload->>'tax_deduction')::double precision, 0),
          coalesce((p_payload->>'loan_deduction')::double precision, 0),
          coalesce((p_payload->>'other_deductions')::double precision, 0),
          coalesce((p_payload->>'net_salary')::double precision, 0),
          coalesce(p_payload->>'status', 'Draft'),
          coalesce(p_payload->>'payment_status', 'Pending'),
          coalesce(p_payload->>'review_status', 'Pending'),
          coalesce((p_payload->>'sent_to_employee')::boolean, false),
          (p_payload->>'sent_at')::timestamptz,
          p_payload->>'sent_by',
          (p_payload->>'reviewed_at')::timestamptz,
          p_payload->>'employee_comment'
        );
      EXCEPTION WHEN SQLSTATE '23502' THEN
        INSERT INTO public.payroll (
          id, payroll_id, emp_id, emp_name, department, month_year, from_date, to_date,
          days_worked, total_hours, base_salary, calculated_salary, allowances, ot_pay,
          nssf_deduction, tax_deduction, loan_deduction, other_deductions, net_salary,
          status, payment_status, review_status, sent_to_employee, sent_at, sent_by,
          reviewed_at, employee_comment
        ) VALUES (
          v_pay.id, p_payload->>'payroll_id', p_payload->>'emp_id', p_payload->>'emp_name',
          p_payload->>'department', p_payload->>'month_year', v_pay.from_date, v_pay.to_date,
          coalesce((p_payload->>'days_worked')::double precision, 0),
          coalesce((p_payload->>'total_hours')::double precision, 0),
          coalesce((p_payload->>'base_salary')::double precision, 0),
          coalesce((p_payload->>'calculated_salary')::double precision, 0),
          coalesce((p_payload->>'allowances')::double precision, 0),
          coalesce((p_payload->>'ot_pay')::double precision, 0),
          coalesce((p_payload->>'nssf_deduction')::double precision, 0),
          coalesce((p_payload->>'tax_deduction')::double precision, 0),
          coalesce((p_payload->>'loan_deduction')::double precision, 0),
          coalesce((p_payload->>'other_deductions')::double precision, 0),
          coalesce((p_payload->>'net_salary')::double precision, 0),
          coalesce(p_payload->>'status', 'Draft'),
          coalesce(p_payload->>'payment_status', 'Pending'),
          coalesce(p_payload->>'review_status', 'Pending'),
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
    v_hist := jsonb_populate_record(NULL::public.payroll_history, jsonb_build_object(
      'id', gen_random_uuid()::text,
      'from_date', nullif(btrim(p_payload->>'from_date'), ''),
      'to_date', nullif(btrim(p_payload->>'to_date'), '')
    ));
    BEGIN
      INSERT INTO public.payroll_history (
        archive_id, emp_id, name, emp_name, department, month_year, from_date, to_date,
        days_worked, total_hours, base_salary, calculated_salary, allowances, ot_pay,
        nssf_deduction, tax_deduction, loan_deduction, other_deductions, net_salary,
        review_status, finalized_date, status
      ) VALUES (
        p_payload->>'archive_id', p_payload->>'emp_id', p_payload->>'name',
        coalesce(p_payload->>'emp_name', p_payload->>'name'), p_payload->>'department',
        p_payload->>'month_year', v_hist.from_date, v_hist.to_date,
        coalesce((p_payload->>'days_worked')::double precision, 0),
        coalesce((p_payload->>'total_hours')::double precision, 0),
        coalesce((p_payload->>'base_salary')::double precision, 0),
        coalesce((p_payload->>'calculated_salary')::double precision, 0),
        coalesce((p_payload->>'allowances')::double precision, 0),
        coalesce((p_payload->>'ot_pay')::double precision, 0),
        coalesce((p_payload->>'nssf_deduction')::double precision, 0),
        coalesce((p_payload->>'tax_deduction')::double precision, 0),
        coalesce((p_payload->>'loan_deduction')::double precision, 0),
        coalesce((p_payload->>'other_deductions')::double precision, 0),
        coalesce((p_payload->>'net_salary')::double precision, 0),
        coalesce(p_payload->>'review_status', 'Approved'),
        coalesce((p_payload->>'finalized_date')::timestamptz, now()),
        coalesce(p_payload->>'status', 'Finalized & Locked')
      );
    EXCEPTION WHEN SQLSTATE '23502' THEN
      INSERT INTO public.payroll_history (
        id, archive_id, emp_id, name, emp_name, department, month_year, from_date, to_date,
        days_worked, total_hours, base_salary, calculated_salary, allowances, ot_pay,
        nssf_deduction, tax_deduction, loan_deduction, other_deductions, net_salary,
        review_status, finalized_date, status
      ) VALUES (
        v_hist.id, p_payload->>'archive_id', p_payload->>'emp_id', p_payload->>'name',
        coalesce(p_payload->>'emp_name', p_payload->>'name'), p_payload->>'department',
        p_payload->>'month_year', v_hist.from_date, v_hist.to_date,
        coalesce((p_payload->>'days_worked')::double precision, 0),
        coalesce((p_payload->>'total_hours')::double precision, 0),
        coalesce((p_payload->>'base_salary')::double precision, 0),
        coalesce((p_payload->>'calculated_salary')::double precision, 0),
        coalesce((p_payload->>'allowances')::double precision, 0),
        coalesce((p_payload->>'ot_pay')::double precision, 0),
        coalesce((p_payload->>'nssf_deduction')::double precision, 0),
        coalesce((p_payload->>'tax_deduction')::double precision, 0),
        coalesce((p_payload->>'loan_deduction')::double precision, 0),
        coalesce((p_payload->>'other_deductions')::double precision, 0),
        coalesce((p_payload->>'net_salary')::double precision, 0),
        coalesce(p_payload->>'review_status', 'Approved'),
        coalesce((p_payload->>'finalized_date')::timestamptz, now()),
        coalesce(p_payload->>'status', 'Finalized & Locked')
      );
    END;
    RETURN jsonb_build_object('ok', true);
  END IF;

  IF p_action = 'insert_modification' THEN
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
      coalesce((p_payload->>'net_before')::double precision, 0),
      coalesce((p_payload->>'net_after')::double precision, 0),
      coalesce(p_payload->'changes', '[]'::jsonb)
    )
    ON CONFLICT (id) DO NOTHING;
    RETURN jsonb_build_object('ok', true);
  END IF;

  RETURN jsonb_build_object('ok', false, 'message', 'Invalid payroll action.');
END;
$$;

-- 3.12 Employee Loans & Repayments Write RPC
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
    ON CONFLICT (repayment_id) DO NOTHING;
    RETURN jsonb_build_object('ok', true);
  END IF;

  RETURN jsonb_build_object('ok', false, 'message', 'Invalid loan action.');
END;
$$;

-- 3.13 Audit Log Write RPC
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
-- SECTION 4 (PRIORITY 2): LOCK DOWN DIRECT ANON ACCESS ON SENSITIVE TABLES
-- ============================================================================

-- 4.1 Settings: read-only for public non-secret keys; all writes go through verified RPCs
ALTER TABLE public.settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "allow_app_access_settings" ON public.settings;
DROP POLICY IF EXISTS "settings_non_secret_write" ON public.settings;
DROP POLICY IF EXISTS "settings_public_read" ON public.settings;

CREATE POLICY "settings_public_read"
  ON public.settings FOR SELECT TO anon, authenticated
  USING (config_name NOT IN ('Office_QR_Secret', 'Telegram_Bot_Token', 'Accounting_Telegram_Bot_Token'));

REVOKE INSERT, UPDATE, DELETE ON public.settings FROM anon, authenticated;

-- 4.2 Revoke direct `anon`/`authenticated` table access across all operational tables
--     (All legitimate operations run via verified SECURITY DEFINER RPCs above)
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

-- 4.3 Grant explicit execution permissions for Phase 3 RPCs
REVOKE ALL ON FUNCTION public.get_employees_public() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_actor_has_permission(text, text, text[], text, text) FROM PUBLIC;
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

GRANT EXECUTE ON FUNCTION public.get_employees_public() TO anon, authenticated;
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
