-- ============================================================================
-- VK SMART ATTENDANCE - PHASE 4: INTEGRITY, RBAC & SESSION HARDENING
-- Safe, Non-Destructive, Idempotent PostgreSQL Migration
-- Project Ref: shlwtwruzondickivsoz
--
-- DEPLOYMENT ORDER:
-- 1. Deploy updated application code (`server.ts`, `api/`, `src/`) first.
-- 2. Run this entire script once in Supabase Dashboard -> SQL Editor.
--
-- WHAT THIS MIGRATION FIXES:
-- 1. Adds `scan_days`, `paid_leave_days`, `paid_day_off_days`, `unpaid_day_off_days`
--    to `public.payroll` and `public.payroll_history` (preserving all existing rows).
-- 2. Ensures flexible work schedule columns exist on `public.attendance` and
--    updates `app_fetch_scoped_table` so `scheduled_start`, `scheduled_end`,
--    `late_minutes`, and `early_leave_minutes` are returned during sync.
-- 3. Aligns `app_upsert_public_setting`, `app_tag_attendance_shift`, and
--    `app_record_attendance` with flexible schedule rules + server-side QR check.
-- 4. Splits `app_write_payroll` permission checks per action (`payroll_generate`,
--    `payroll_send`, `payroll_adjust`, `payroll_finalize`) and blocks editing
--    already-Finalized payroll rows.
-- 5. Introduces per-login hashed session tokens (`public.app_sessions`), redacts
--    raw `bound_device_id` from `employees_public` / `get_employees_public()`,
--    and adds `verify_actor_session` + `app_revoke_session` RPCs.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- SECTION 1: NON-DESTRUCTIVE SCHEMA ADDITIONS
-- ============================================================================

ALTER TABLE IF EXISTS public.payroll
  ADD COLUMN IF NOT EXISTS scan_days double precision NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS paid_leave_days double precision NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS paid_day_off_days double precision NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS unpaid_day_off_days double precision NOT NULL DEFAULT 0;

ALTER TABLE IF EXISTS public.payroll_history
  ADD COLUMN IF NOT EXISTS scan_days double precision NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS paid_leave_days double precision NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS paid_day_off_days double precision NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS unpaid_day_off_days double precision NOT NULL DEFAULT 0;

ALTER TABLE IF EXISTS public.attendance
  ADD COLUMN IF NOT EXISTS shift_id text NOT NULL DEFAULT 'shift1',
  ADD COLUMN IF NOT EXISTS shift_label text,
  ADD COLUMN IF NOT EXISTS scheduled_start text,
  ADD COLUMN IF NOT EXISTS scheduled_end text,
  ADD COLUMN IF NOT EXISTS late_minutes integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS early_leave_minutes integer NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS attendance_emp_date_shift_idx
  ON public.attendance (emp_id, date, shift_id);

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

-- ============================================================================
-- SECTION 2: SERVER-ISSUED SESSION TOKENS & REDACTED PUBLIC EMPLOYEE VIEW
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.app_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash text NOT NULL UNIQUE,
  emp_id text NOT NULL,
  device_id text NOT NULL,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '30 days'),
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_app_sessions_emp_id
  ON public.app_sessions (emp_id);

CREATE INDEX IF NOT EXISTS idx_app_sessions_expires_at
  ON public.app_sessions (expires_at);

ALTER TABLE public.app_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_sessions FROM anon, authenticated, PUBLIC;

-- Internal helper: issue a per-login opaque token (not exposed to anon/authenticated)
CREATE OR REPLACE FUNCTION public.issue_app_session(
  p_emp_id text,
  p_device_id text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_raw_token text;
  v_token_hash text;
BEGIN
  v_raw_token := encode(extensions.gen_random_bytes(32), 'hex');
  v_token_hash := encode(extensions.digest(v_raw_token, 'sha256'), 'hex');

  -- Keep table compact by cleaning up expired/old revoked sessions for this employee
  DELETE FROM public.app_sessions
  WHERE emp_id = p_emp_id
    AND (expires_at <= now() OR (revoked_at IS NOT NULL AND revoked_at < now() - interval '1 day'));

  INSERT INTO public.app_sessions (
    token_hash, emp_id, device_id, expires_at
  ) VALUES (
    v_token_hash, p_emp_id, p_device_id, now() + interval '30 days'
  );

  RETURN v_raw_token;
END;
$$;

REVOKE ALL ON FUNCTION public.issue_app_session(text, text) FROM PUBLIC, anon, authenticated;

-- Revoke session on explicit logout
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

-- Redact raw `bound_device_id` from `employees_public` while exposing `is_device_bound`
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

GRANT SELECT ON public.employees_public TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_employees_public()
RETURNS SETOF public.employees_public
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT * FROM public.employees_public ORDER BY emp_id ASC;
$$;

-- Verify active session token + role + bound device match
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
      AND lower(coalesce(e.role, 'staff')) = ANY(p_allowed_roles)
      AND coalesce(e.bound_device_id, '') <> ''
      AND s.device_id = e.bound_device_id
  ) INTO v_ok;

  RETURN v_ok;
END;
$$;

-- Server-side RBAC helper using session token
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
    AND coalesce(e.bound_device_id, '') <> ''
    AND s.device_id = e.bound_device_id
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  v_role := lower(coalesce(v_emp.role, 'staff'));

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

-- Server route verification RPC (used by `server.ts` & `api/telegram/notify.ts`)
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
    AND coalesce(e.bound_device_id, '') <> ''
    AND s.device_id = e.bound_device_id
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'ok', false,
      'status', 401,
      'message', 'សម័យប្រើប្រាស់មិនត្រឹមត្រូវ ឬឧបករណ៍មិនត្រូវគ្នា។'
    );
  END IF;

  v_role_lower := lower(coalesce(v_emp.role, 'staff'));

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

-- ============================================================================
-- SECTION 3: UPDATE LOGIN, BOOTSTRAP & ADMIN EMPLOYEE RPCs FOR SESSION TOKENS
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
  v_emp public.employees%ROWTYPE;
  v_other_emp public.employees%ROWTYPE;
  v_emp_count bigint := 0;
  v_was_unbound boolean := false;
  v_stored_pin text;
  v_pin_matches boolean := false;
  v_needs_pin_upgrade boolean := false;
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

  IF coalesce(v_emp.bound_device_id, '') <> '' AND v_emp.bound_device_id <> p_device_id THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'DEVICE_LOCKED',
      'message', format('គណនី %s (%s) ត្រូវបានចងភ្ជាប់ជាមួយឧបករណ៍ផ្សេង (%s) រួចហើយ។ សូមទាក់ទង Admin ដើម្បី Reset ឧបករណ៍។',
        v_emp.name, v_emp.emp_id, coalesce(v_emp.bound_device_label, v_emp.bound_device_id))
    );
  END IF;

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

  v_session_token := public.issue_app_session(v_emp.emp_id, v_emp.bound_device_id);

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

  v_session_token := public.issue_app_session(v_emp.emp_id, v_emp.bound_device_id);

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

  UPDATE public.app_sessions
  SET revoked_at = now()
  WHERE emp_id = p_target_emp_id AND revoked_at IS NULL;

  DELETE FROM public.employees WHERE emp_id = p_target_emp_id;
  RETURN jsonb_build_object('ok', true);
END;
$$;

-- ============================================================================
-- SECTION 4: FIX `app_fetch_scoped_table` (ATTENDANCE SCHEDULE COLUMNS)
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

-- ============================================================================
-- SECTION 5: ALIGN FLEXIBLE WORK SCHEDULE & ATTENDANCE VALIDATION RPCs
-- ============================================================================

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
  v_actor_emp public.employees%ROWTYPE;
  v_log_id text := btrim(coalesce(p_payload->>'log_id', ''));
  v_updated integer := 0;
  v_typed public.attendance%ROWTYPE;
  v_shift_id text := coalesce(nullif(lower(btrim(p_payload->>'shift_id')), ''), 'shift1');
  v_scheduled_start text := nullif(btrim(p_payload->>'scheduled_start'), '');
  v_scheduled_end text := nullif(btrim(p_payload->>'scheduled_end'), '');
  v_late_minutes integer := greatest(0, coalesce((p_payload->>'late_minutes')::integer, 0));
  v_early_leave_minutes integer := greatest(0, coalesce((p_payload->>'early_leave_minutes')::integer, 0));
  v_status text := coalesce(nullif(btrim(p_payload->>'status'), ''), 'Present');
  v_method text := coalesce(nullif(btrim(p_payload->>'verification_method'), ''), 'QR_GPS');
  v_within boolean := coalesce((p_payload->>'within_radius')::boolean, true);
  v_qr_res jsonb;
BEGIN
  IF NOT public.is_verified_bound_actor(p_actor_emp_id, p_actor_device_id, ARRAY['admin', 'manager', 'finance', 'staff']) THEN
    RETURN jsonb_build_object('ok', false, 'message', 'សម័យប្រើប្រាស់មិនត្រឹមត្រូវ ឬឧបករណ៍មិនត្រូវគ្នា។');
  END IF;

  SELECT * INTO v_actor_emp FROM public.employees WHERE emp_id = btrim(p_actor_emp_id) LIMIT 1;

  IF v_target_emp <> p_actor_emp_id AND NOT v_can_manual THEN
    RETURN jsonb_build_object('ok', false, 'message', 'អ្នកមិនមានសិទ្ធិស្កេនវត្តមានជំនួសបុគ្គលិកផ្សេងទេ។');
  END IF;

  IF v_status NOT IN ('Present', 'Late', 'Half Day', 'On Leave') THEN
    v_status := 'Present';
  END IF;

  -- Non-Admin strict attendance verification (when QR token is supplied or strict employee scan)
  IF NOT v_is_admin AND NOT v_can_manual THEN
    IF NOT v_within THEN
      RETURN jsonb_build_object('ok', false, 'message', 'អ្នកស្ថិតនៅក្រៅកាំអនុញ្ញាតរបស់ក្រុមហ៊ុន។ មិនអាចកត់ត្រាវត្តមានបានទេ។');
    END IF;
    IF p_payload ? 'qr_token' AND coalesce(btrim(p_payload->>'qr_token'), '') <> '' THEN
      v_qr_res := public.verify_office_qr_secret(p_payload->>'qr_token');
      IF NOT coalesce((v_qr_res->>'matched')::boolean, false) THEN
        RETURN jsonb_build_object('ok', false, 'message', coalesce(v_qr_res->>'reason', 'QR Code ការិយាល័យមិនត្រឹមត្រូវទេ។'));
      END IF;
    END IF;
    v_method := 'QR_GPS';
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
        v_status,
        (p_payload->>'latitude')::double precision,
        (p_payload->>'longitude')::double precision,
        (p_payload->>'latitude')::double precision,
        (p_payload->>'longitude')::double precision,
        (p_payload->>'distance_meters')::double precision,
        v_within,
        v_within,
        (p_payload->>'gps_accuracy_meters')::double precision,
        coalesce(nullif(btrim(p_payload->>'device_id'), ''), v_actor_emp.bound_device_id),
        p_payload->>'device_label',
        v_method,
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
        v_status,
        (p_payload->>'latitude')::double precision,
        (p_payload->>'longitude')::double precision,
        (p_payload->>'latitude')::double precision,
        (p_payload->>'longitude')::double precision,
        (p_payload->>'distance_meters')::double precision,
        v_within,
        v_within,
        (p_payload->>'gps_accuracy_meters')::double precision,
        coalesce(nullif(btrim(p_payload->>'device_id'), ''), v_actor_emp.bound_device_id),
        p_payload->>'device_label',
        v_method,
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
      verification_method = coalesce(v_method, verification_method),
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
        verification_method = coalesce(v_method, verification_method),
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

-- ============================================================================
-- SECTION 6: GRANULAR RBAC + DAY-BREAKDOWN PERSISTENCE IN `app_write_payroll`
-- ============================================================================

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
  v_target_status text := coalesce(p_payload->>'status', 'Draft');
  v_existing_status text;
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
      AND emp_id = p_actor_emp_id
      AND status <> 'Finalized';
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
      scan_days = coalesce((p_payload->>'scan_days')::double precision, 0),
      paid_leave_days = coalesce((p_payload->>'paid_leave_days')::double precision, 0),
      paid_day_off_days = coalesce((p_payload->>'paid_day_off_days')::double precision, 0),
      unpaid_day_off_days = coalesce((p_payload->>'unpaid_day_off_days')::double precision, 0),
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
      status = v_target_status,
      payment_status = coalesce(p_payload->>'payment_status', 'Pending'),
      review_status = coalesce(p_payload->>'review_status', 'Pending'),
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
          nssf_deduction, tax_deduction, loan_deduction, other_deductions, net_salary,
          status, payment_status, review_status, sent_to_employee, sent_at, sent_by,
          reviewed_at, employee_comment
        ) VALUES (
          p_payload->>'payroll_id', p_payload->>'emp_id', p_payload->>'emp_name', p_payload->>'department',
          p_payload->>'month_year', v_pay.from_date, v_pay.to_date,
          coalesce((p_payload->>'days_worked')::double precision, 0),
          coalesce((p_payload->>'scan_days')::double precision, 0),
          coalesce((p_payload->>'paid_leave_days')::double precision, 0),
          coalesce((p_payload->>'paid_day_off_days')::double precision, 0),
          coalesce((p_payload->>'unpaid_day_off_days')::double precision, 0),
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
          v_target_status,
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
          days_worked, scan_days, paid_leave_days, paid_day_off_days, unpaid_day_off_days,
          total_hours, base_salary, calculated_salary, allowances, ot_pay,
          nssf_deduction, tax_deduction, loan_deduction, other_deductions, net_salary,
          status, payment_status, review_status, sent_to_employee, sent_at, sent_by,
          reviewed_at, employee_comment
        ) VALUES (
          v_pay.id, p_payload->>'payroll_id', p_payload->>'emp_id', p_payload->>'emp_name',
          p_payload->>'department', p_payload->>'month_year', v_pay.from_date, v_pay.to_date,
          coalesce((p_payload->>'days_worked')::double precision, 0),
          coalesce((p_payload->>'scan_days')::double precision, 0),
          coalesce((p_payload->>'paid_leave_days')::double precision, 0),
          coalesce((p_payload->>'paid_day_off_days')::double precision, 0),
          coalesce((p_payload->>'unpaid_day_off_days')::double precision, 0),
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
          v_target_status,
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
    IF NOT v_can_finalize THEN
      RETURN jsonb_build_object('ok', false, 'message', 'អ្នកមិនមានសិទ្ធិបិទបញ្ជីប្រាក់ខែចុងក្រោយ (Finalize) ទេ។');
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
        nssf_deduction, tax_deduction, loan_deduction, other_deductions, net_salary,
        review_status, finalized_date, status
      ) VALUES (
        p_payload->>'archive_id', p_payload->>'emp_id', p_payload->>'name',
        coalesce(p_payload->>'emp_name', p_payload->>'name'), p_payload->>'department',
        p_payload->>'month_year', v_hist.from_date, v_hist.to_date,
        coalesce((p_payload->>'days_worked')::double precision, 0),
        coalesce((p_payload->>'scan_days')::double precision, 0),
        coalesce((p_payload->>'paid_leave_days')::double precision, 0),
        coalesce((p_payload->>'paid_day_off_days')::double precision, 0),
        coalesce((p_payload->>'unpaid_day_off_days')::double precision, 0),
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
        days_worked, scan_days, paid_leave_days, paid_day_off_days, unpaid_day_off_days,
        total_hours, base_salary, calculated_salary, allowances, ot_pay,
        nssf_deduction, tax_deduction, loan_deduction, other_deductions, net_salary,
        review_status, finalized_date, status
      ) VALUES (
        v_hist.id, p_payload->>'archive_id', p_payload->>'emp_id', p_payload->>'name',
        coalesce(p_payload->>'emp_name', p_payload->>'name'), p_payload->>'department',
        p_payload->>'month_year', v_hist.from_date, v_hist.to_date,
        coalesce((p_payload->>'days_worked')::double precision, 0),
        coalesce((p_payload->>'scan_days')::double precision, 0),
        coalesce((p_payload->>'paid_leave_days')::double precision, 0),
        coalesce((p_payload->>'paid_day_off_days')::double precision, 0),
        coalesce((p_payload->>'unpaid_day_off_days')::double precision, 0),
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

-- ============================================================================
-- SECTION 7: EXPLICIT FUNCTION GRANTS
-- ============================================================================

REVOKE ALL ON FUNCTION public.app_revoke_session(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.verify_actor_session(text, text, text[], text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_employees_public() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_verified_bound_actor(text, text, text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_actor_has_permission(text, text, text[], text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.verify_employee_pin_login(text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.bootstrap_first_admin(text, text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_upsert_employee(text, text, boolean, text, text, text, text, text, text, double precision, text, text, text, text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_reset_employee_device(text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_delete_employee(text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_fetch_scoped_table(text, text, text, integer, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_upsert_public_setting(text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_tag_attendance_shift(text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_record_attendance(text, text, text, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_write_payroll(text, text, text, jsonb) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.app_revoke_session(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_actor_session(text, text, text[], text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_employees_public() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_employee_pin_login(text, text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bootstrap_first_admin(text, text, text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_upsert_employee(text, text, boolean, text, text, text, text, text, text, double precision, text, text, text, text, text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_reset_employee_device(text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_employee(text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.app_fetch_scoped_table(text, text, text, integer, text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.app_upsert_public_setting(text, text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.app_tag_attendance_shift(text, text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.app_record_attendance(text, text, text, jsonb) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.app_write_payroll(text, text, text, jsonb) TO anon, authenticated;
