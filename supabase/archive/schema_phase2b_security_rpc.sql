-- ============================================================================
-- Phase 2B-1 Security Hardening: Server/RPC Auth, QR Verification & RLS Secrets
-- Project Ref: shlwtwruzondickivsoz
--
-- IMPORTANT DEPLOYMENT ORDER:
-- 1. Deploy updated backend/frontend code AND configure SUPABASE_SERVICE_ROLE_KEY
--    in Server Environment Variables (AI Studio Secrets / Vercel Env / .env).
-- 2. Run this script in Supabase Dashboard -> SQL Editor.
--
-- This script is idempotent and preserves all existing data.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Helper: Normalize Cambodia / E.164 phone numbers inside PostgreSQL
-- ----------------------------------------------------------------------------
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

-- ----------------------------------------------------------------------------
-- 2. Safe Public Employee View (excludes `login_pin`, exposes `has_pin`)
-- ----------------------------------------------------------------------------
ALTER TABLE IF EXISTS public.employees
  ADD COLUMN IF NOT EXISTS shift_assignment text NOT NULL DEFAULT 'shift1',
  ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now();

CREATE OR REPLACE VIEW public.employees_public AS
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
  (login_pin IS NOT NULL AND btrim(login_pin) ~ '^\d{6}$') AS has_pin
FROM public.employees;

GRANT SELECT ON public.employees_public TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 3. Bootstrap Status Check RPC (no employee rows or PINs exposed)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.check_app_bootstrap_status()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count bigint := 0;
  v_has_cols boolean := false;
BEGIN
  SELECT count(*) INTO v_count FROM public.employees;

  SELECT (count(*) = 2) INTO v_has_cols
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'employees'
    AND column_name IN ('login_pin', 'bound_device_id');

  RETURN jsonb_build_object(
    'is_db_empty', (v_count = 0),
    'missing_schema_columns', (NOT v_has_cols),
    'employee_count', v_count
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 4. Phone + 6-Digit PIN Login & Single-Device Binding RPC
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.verify_employee_pin_login(
  p_phone text,
  p_pin text,
  p_device_id text,
  p_device_label text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_norm_phone text := public.normalize_cambodia_phone(p_phone);
  v_clean_pin text := regexp_replace(coalesce(p_pin, ''), '\D', '', 'g');
  v_emp public.employees%ROWTYPE;
  v_other_emp public.employees%ROWTYPE;
  v_emp_count bigint := 0;
  v_was_unbound boolean := false;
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

  IF btrim(coalesce(v_emp.login_pin, '')) !~ '^\d{6}$' THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'NO_PIN_SET',
      'message', format('គណនី %s មិនទាន់បានកំណត់លេខកូដ PIN ៦ ខ្ទង់នៅក្នុង Supabase Database នៅឡើយទេ។ សូមទាក់ទង Admin ដើម្បីកំណត់ PIN ជាមុនសិន។', v_emp.name)
    );
  END IF;

  IF btrim(v_emp.login_pin) <> v_clean_pin THEN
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

  IF v_was_unbound THEN
    UPDATE public.employees
    SET
      bound_device_id = p_device_id,
      bound_device_label = p_device_label,
      device_bound_at = now(),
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

-- ----------------------------------------------------------------------------
-- 5. Bootstrap First Admin RPC (only allowed when employees has 0 rows)
-- ----------------------------------------------------------------------------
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
SET search_path = public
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
    'active', btrim(p_phone), v_clean_pin, p_device_id, p_device_label, now()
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

-- ----------------------------------------------------------------------------
-- 6. Office QR Code Verification RPC (Office_QR_Secret never sent to Staff)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.verify_office_qr_secret(p_qr_raw text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_trimmed text := btrim(coalesce(p_qr_raw, ''));
  v_prefix text := 'SMARTATTEND:OFFICE:V1:';
  v_scanned_secret text := '';
  v_expected_secret text := '';
  v_json jsonb;
BEGIN
  IF v_trimmed = '' THEN
    RETURN jsonb_build_object(
      'matched', false,
      'reason', 'QR Code នេះមិនមែនជា QR Code ប្រព័ន្ធវត្តមានការិយាល័យទេ។'
    );
  END IF;

  IF left(v_trimmed, length(v_prefix)) = v_prefix THEN
    v_scanned_secret := btrim(substr(v_trimmed, length(v_prefix) + 1));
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

  SELECT btrim(coalesce(config_value, '')) INTO v_expected_secret
  FROM public.settings
  WHERE config_name = 'Office_QR_Secret'
  LIMIT 1;

  IF coalesce(v_expected_secret, '') = '' THEN
    v_expected_secret := 'OFFQR-VKSTORE-01';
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

-- ----------------------------------------------------------------------------
-- 7. Admin-Only Secret Settings & Employee Management RPCs
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_verified_bound_actor(
  p_actor_emp_id text,
  p_actor_device_id text,
  p_allowed_roles text[]
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ok boolean := false;
BEGIN
  IF coalesce(btrim(p_actor_emp_id), '') = '' OR coalesce(btrim(p_actor_device_id), '') = '' THEN
    RETURN false;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.employees e
    WHERE e.emp_id = p_actor_emp_id
      AND lower(coalesce(e.status, '')) = 'active'
      AND lower(coalesce(e.role, 'staff')) = ANY(p_allowed_roles)
      AND e.bound_device_id = p_actor_device_id
  ) INTO v_ok;

  RETURN v_ok;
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
SET search_path = public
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

  IF NOT FOUND OR lower(coalesce(v_actor.role, 'staff')) NOT IN ('admin', 'manager') THEN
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
      coalesce(p_shift_assignment, 'shift1'), v_clean_pin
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
      status = v_norm_status,
      phone = btrim(p_phone),
      email = nullif(btrim(coalesce(p_email, '')), ''),
      username = nullif(btrim(coalesce(p_username, '')), ''),
      shift_assignment = coalesce(p_shift_assignment, shift_assignment),
      login_pin = CASE WHEN v_clean_pin ~ '^\d{6}$' THEN v_clean_pin ELSE login_pin END,
      updated_at = now()
    WHERE emp_id = p_emp_id
    RETURNING * INTO v_saved;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'id', v_saved.id,
    'has_pin', (v_saved.login_pin IS NOT NULL AND btrim(v_saved.login_pin) ~ '^\d{6}$')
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
  IF NOT public.is_verified_bound_actor(p_actor_emp_id, p_actor_device_id, ARRAY['admin']) THEN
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
  IF NOT public.is_verified_bound_actor(p_actor_emp_id, p_actor_device_id, ARRAY['admin']) THEN
    RETURN jsonb_build_object('ok', false, 'message', 'មានតែ Admin ប៉ុណ្ណោះដែលមានសិទ្ធិលុបបុគ្គលិក។');
  END IF;

  DELETE FROM public.employees WHERE emp_id = p_target_emp_id;
  RETURN jsonb_build_object('ok', true);
END;
$$;

-- ----------------------------------------------------------------------------
-- 8. Lock Down Direct Table Access on `employees` (PIN protected) & `settings` Secrets
-- ----------------------------------------------------------------------------
ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.employees FROM anon, authenticated;
DROP POLICY IF EXISTS "allow_app_access_employees" ON public.employees;

ALTER TABLE public.settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "allow_app_access_settings" ON public.settings;
DROP POLICY IF EXISTS "settings_public_read" ON public.settings;
DROP POLICY IF EXISTS "settings_non_secret_write" ON public.settings;

CREATE POLICY "settings_public_read"
  ON public.settings FOR SELECT TO anon, authenticated
  USING (config_name NOT IN ('Office_QR_Secret', 'Telegram_Bot_Token', 'Accounting_Telegram_Bot_Token'));

CREATE POLICY "settings_non_secret_write"
  ON public.settings FOR ALL TO anon, authenticated
  USING (config_name NOT IN ('Office_QR_Secret', 'Telegram_Bot_Token', 'Accounting_Telegram_Bot_Token'))
  WITH CHECK (config_name NOT IN ('Office_QR_Secret', 'Telegram_Bot_Token', 'Accounting_Telegram_Bot_Token'));

-- Grant explicit RPC execution permissions
REVOKE ALL ON FUNCTION public.normalize_cambodia_phone(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.check_app_bootstrap_status() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.verify_employee_pin_login(text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.bootstrap_first_admin(text, text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.verify_office_qr_secret(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_verified_bound_actor(text, text, text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_get_secret_settings(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_upsert_secret_setting(text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_upsert_employee(text, text, boolean, text, text, text, text, text, text, double precision, text, text, text, text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_reset_employee_device(text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_delete_employee(text, text, text) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.check_app_bootstrap_status() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_employee_pin_login(text, text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bootstrap_first_admin(text, text, text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_office_qr_secret(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_secret_settings(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_upsert_secret_setting(text, text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_upsert_employee(text, text, boolean, text, text, text, text, text, text, double precision, text, text, text, text, text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_reset_employee_device(text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_employee(text, text, text) TO anon, authenticated;
