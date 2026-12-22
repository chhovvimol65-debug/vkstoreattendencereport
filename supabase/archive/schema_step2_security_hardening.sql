-- ============================================================================
-- VK SMART ATTENDANCE - STEP 2: CRITICAL SECURITY HARDENING MIGRATION
-- Safe, Non-Destructive, Idempotent PostgreSQL Migration
-- Project Ref: shlwtwruzondickivsoz
--
-- DEPLOYMENT ORDER:
-- 1. Deploy updated application code (`server.ts`, `api/`, `src/`) first.
-- 2. Review this entire script and run it once in Supabase Dashboard -> SQL Editor.
--
-- WHAT THIS MIGRATION FIXES:
-- 1. PIN Brute-Force Lockout: Adds `failed_pin_attempts` & `pin_locked_until` on
--    `public.employees` (5 wrong attempts -> 15-minute lockout) and resets on
--    successful login or Admin PIN update. Preserves 10-year persistent sessions.
-- 2. Employee Directory Privacy: Revokes anonymous (`anon`) access to
--    `public.employees_public` and `public.get_employees_public()`. Adds scoped
--    `'employees'` support inside `public.app_fetch_scoped_table` so Staff only
--    see coworkers' non-sensitive fields (salary, phone, email redacted).
-- 3. Removes Hardcoded QR Fallback: Updates `public.verify_office_qr_secret`
--    to reject empty/unconfigured `Office_QR_Secret` instead of falling back
--    to `'OFFQR-VKSTORE-01'`.
-- 4. Server-Authoritative Attendance (`app_record_attendance`):
--    For non-Admin & non-`att_manual` actors:
--    - Requires non-empty `qr_token` verified against `verify_office_qr_secret`.
--    - Computes Haversine GPS distance on server against `Store_Latitude`,
--      `Store_Longitude`, `Allowed_Radius_Meters`, and `Max_GPS_Accuracy_Meters`
--      in `public.settings` (ignores client `within_radius` / `distance_meters`).
--    - Uses authoritative server Phnom Penh clock (`Asia/Phnom_Penh`) for
--      `date`, `check_in`, `check_out`, `work_hours`, `late_minutes`, and
--      `early_leave_minutes`.
--    - Returns `{ ok: true, record: ... }` so client displays server values.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- SECTION 1: NON-DESTRUCTIVE LOCKOUT COLUMNS & PERSISTENT SESSION PRESERVATION
-- ============================================================================

ALTER TABLE IF EXISTS public.employees
  ADD COLUMN IF NOT EXISTS failed_pin_attempts integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS pin_locked_until timestamptz;

-- Ensure `issue_app_session` preserves persistent 10-year sessions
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

  DELETE FROM public.app_sessions
  WHERE emp_id = p_emp_id
    AND (expires_at <= now() OR (revoked_at IS NOT NULL AND revoked_at < now() - interval '1 day'));

  INSERT INTO public.app_sessions (
    token_hash, emp_id, device_id, expires_at
  ) VALUES (
    v_token_hash, p_emp_id, p_device_id, now() + interval '10 years'
  );

  RETURN v_raw_token;
END;
$$;

REVOKE ALL ON FUNCTION public.issue_app_session(text, text) FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- SECTION 2: PIN BRUTE-FORCE PROTECTION & ADMIN PIN RESET UNLOCK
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
  v_next_attempts integer := 0;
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

  IF v_emp.pin_locked_until IS NOT NULL AND v_emp.pin_locked_until > now() THEN
    v_lock_mins := greatest(1, ceil(extract(epoch FROM (v_emp.pin_locked_until - now())) / 60.0)::integer);
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'PIN_LOCKED',
      'message', format('គណនីនេះត្រូវបានចាក់សោបណ្តោះអាសន្នដោយសារបញ្ចូល PIN ខុសច្រើនដង។ សូមរង់ចាំ %s នាទីទៀត ឬទាក់ទង Admin។', v_lock_mins)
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
    v_next_attempts := coalesce(v_emp.failed_pin_attempts, 0) + 1;
    IF v_next_attempts >= 5 THEN
      UPDATE public.employees
      SET
        failed_pin_attempts = 0,
        pin_locked_until = now() + interval '15 minutes',
        updated_at = now()
      WHERE id = v_emp.id;

      RETURN jsonb_build_object(
        'ok', false,
        'code', 'PIN_LOCKED',
        'message', 'អ្នកបានបញ្ចូលលេខកូដ PIN ខុស ៥ ដងជាប់គ្នា។ គណនីត្រូវបានចាក់សោរយៈពេល ១៥ នាទីដើម្បីសុវត្ថិភាព។'
      );
    ELSE
      UPDATE public.employees
      SET
        failed_pin_attempts = v_next_attempts,
        pin_locked_until = NULL,
        updated_at = now()
      WHERE id = v_emp.id;

      RETURN jsonb_build_object(
        'ok', false,
        'code', 'WRONG_PIN',
        'message', format('លេខកូដ PIN ៦ ខ្ទង់មិនត្រឹមត្រូវទេ (នៅសល់ %s ដងទៀតមុនពេលចាក់សោបណ្តោះអាសន្ន)។', 5 - v_next_attempts)
      );
    END IF;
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

  IF v_was_unbound OR v_needs_pin_upgrade OR coalesce(v_emp.failed_pin_attempts, 0) > 0 OR v_emp.pin_locked_until IS NOT NULL THEN
    UPDATE public.employees
    SET
      bound_device_id = CASE WHEN v_was_unbound THEN p_device_id ELSE bound_device_id END,
      bound_device_label = CASE WHEN v_was_unbound THEN p_device_label ELSE bound_device_label END,
      device_bound_at = CASE WHEN v_was_unbound THEN now() ELSE device_bound_at END,
      login_pin = CASE WHEN v_needs_pin_upgrade THEN crypt(v_clean_pin, gen_salt('bf')) ELSE login_pin END,
      failed_pin_attempts = 0,
      pin_locked_until = NULL,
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

-- Unlock PIN brute-force counter whenever Admin updates an employee's PIN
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

-- ============================================================================
-- SECTION 3: REMOVE HARDCODED QR SECRET FALLBACK
-- ============================================================================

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
    RETURN jsonb_build_object(
      'matched', false,
      'reason', 'មិនទាន់បានកំណត់ Office QR Secret នៅក្នុង Settings ទេ។ សូមឱ្យ Admin បង្កើត QR Code ការិយាល័យជាមុនសិន។'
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

-- ============================================================================
-- SECTION 4: RESTRICT ANON EMPLOYEE DIRECTORY ACCESS & ADD SCOPED EMPLOYEES RPC
-- ============================================================================

REVOKE ALL ON public.employees_public FROM anon, PUBLIC;
REVOKE ALL ON FUNCTION public.get_employees_public() FROM anon, PUBLIC;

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
-- SECTION 5: SERVER-AUTHORITATIVE ATTENDANCE RECORDING
-- ============================================================================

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

  -- Parse client-supplied coordinates (if any)
  BEGIN
    v_lat := nullif(btrim(p_payload->>'latitude'), '')::double precision;
    v_lng := nullif(btrim(p_payload->>'longitude'), '')::double precision;
    v_acc := nullif(btrim(p_payload->>'gps_accuracy_meters'), '')::double precision;
  EXCEPTION WHEN others THEN
    RETURN jsonb_build_object('ok', false, 'message', 'ទិន្នន័យកូអរដោនេ GPS មិនត្រឹមត្រូវទេ។');
  END;

  -- Compute server-side Haversine distance whenever coordinates exist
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

  -- Verify QR token whenever supplied, OR mandate QR + GPS + server clock for non-Admin/non-manual actors
  IF v_strict_server THEN
    IF coalesce(btrim(p_payload->>'qr_token'), '') = '' THEN
      RETURN jsonb_build_object('ok', false, 'message', 'សូមស្កេន QR Code នៅការិយាល័យជាមុនសិន មុនពេលកត់ត្រាវត្តមាន។');
    END IF;
    v_qr_res := public.verify_office_qr_secret(p_payload->>'qr_token');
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

    v_method := 'QR_GPS';
  ELSIF p_payload ? 'qr_token' AND coalesce(btrim(p_payload->>'qr_token'), '') <> '' THEN
    v_qr_res := public.verify_office_qr_secret(p_payload->>'qr_token');
    IF NOT coalesce((v_qr_res->>'matched')::boolean, false) THEN
      RETURN jsonb_build_object('ok', false, 'message', coalesce(v_qr_res->>'reason', 'QR Code ការិយាល័យមិនត្រឹមត្រូវទេ។'));
    END IF;
  END IF;

  -- Load shift configuration from settings for server-side late/early calculation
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
  v_dow_key := CASE extract(dow FROM v_pp_ts)::integer
    WHEN 0 THEN 'sun'
    WHEN 1 THEN 'mon'
    WHEN 2 THEN 'tue'
    WHEN 3 THEN 'wed'
    WHEN 4 THEN 'thu'
    WHEN 5 THEN 'fri'
    ELSE 'sat'
  END;

  IF p_mode = 'check_in' THEN
    IF v_shift_id !~ '^shift[1-9][0-9]*$' THEN
      v_shift_id := 'shift1';
    END IF;

    IF v_strict_server THEN
      v_date_str := v_server_date_str;
      v_check_in_str := v_server_time_str;

      IF v_emp_weekly IS NOT NULL AND coalesce((v_emp_weekly->>'enabled')::boolean, false) THEN
        IF v_emp_weekly ? 'graceMinutes' AND nullif(v_emp_weekly->>'graceMinutes', '') IS NOT NULL THEN
          v_grace_min := greatest(0, least(120, (v_emp_weekly->>'graceMinutes')::integer));
        END IF;

        v_flex_cfg := v_emp_weekly -> 'flexibleShift';
        IF v_flex_cfg IS NOT NULL AND coalesce((v_flex_cfg->>'enabled')::boolean, false) THEN
          v_is_flexible := true;
          v_scheduled_start := coalesce(nullif(btrim(v_flex_cfg->>'coreStartTime'), ''), v_scheduled_start, '10:00');
          v_scheduled_end := coalesce(nullif(btrim(v_flex_cfg->>'coreEndTime'), ''), v_scheduled_end, '15:00');
        ELSE
          v_day_slots := v_emp_weekly -> 'days' -> v_dow_key -> 'shifts';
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

    RETURN jsonb_build_object('ok', true, 'record', to_jsonb(v_saved));
  END IF;

  IF p_mode = 'check_out' THEN
    SELECT * INTO v_open_row
    FROM public.attendance
    WHERE log_id = v_log_id
      AND (v_can_manual OR emp_id = p_actor_emp_id)
    LIMIT 1;

    IF NOT FOUND THEN
      SELECT * INTO v_open_row
      FROM public.attendance
      WHERE emp_id = v_target_emp
        AND date::text = coalesce(nullif(left(btrim(p_payload->>'date'), 10), ''), v_server_date_str)
        AND check_out IS NULL
        AND (v_can_manual OR emp_id = p_actor_emp_id)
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
      IF v_emp_weekly IS NOT NULL
         AND coalesce((v_emp_weekly->>'enabled')::boolean, false)
         AND coalesce((v_emp_weekly->'flexibleShift'->>'enabled')::boolean, false) THEN
        DECLARE
          v_flex_req_mins integer := greatest(60, round(coalesce((v_emp_weekly->'flexibleShift'->>'requiredHoursPerDay')::double precision, 8.0) * 60.0)::integer);
          v_flex_grace integer := greatest(0, least(120, coalesce((v_emp_weekly->>'graceMinutes')::integer, v_grace_min)));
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
      AND (v_can_manual OR emp_id = p_actor_emp_id)
    RETURNING * INTO v_saved;
    GET DIAGNOSTICS v_updated = ROW_COUNT;

    RETURN jsonb_build_object('ok', true, 'record', to_jsonb(v_saved));
  END IF;

  RETURN jsonb_build_object('ok', false, 'message', 'Invalid attendance mode.');
END;
$$;

-- ============================================================================
-- SECTION 6: EXPLICIT FUNCTION GRANTS
-- ============================================================================

REVOKE ALL ON FUNCTION public.parse_clock_to_seconds(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.verify_employee_pin_login(text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_upsert_employee(text, text, boolean, text, text, text, text, text, text, double precision, text, text, text, text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.verify_office_qr_secret(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_fetch_scoped_table(text, text, text, integer, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_record_attendance(text, text, text, jsonb) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.verify_employee_pin_login(text, text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_upsert_employee(text, text, boolean, text, text, text, text, text, text, double precision, text, text, text, text, text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_office_qr_secret(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.app_fetch_scoped_table(text, text, text, integer, text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.app_record_attendance(text, text, text, jsonb) TO anon, authenticated;
