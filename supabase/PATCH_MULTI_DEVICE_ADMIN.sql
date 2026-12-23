-- ============================================================================
-- VK Smart Attendance & HR — Multi-Device Admin SQL Patch
-- Run this script once in Supabase Dashboard -> SQL Editor on existing projects
-- (Safe & idempotent — includes the exact same functions as MASTER_MIGRATION.sql)
-- ============================================================================

-- 1. Store human-readable device label per active session
ALTER TABLE public.app_sessions
  ADD COLUMN IF NOT EXISTS device_label text;

-- 2. Issue session token with device_label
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

-- 3. Active device list & remote revoke RPCs (strictly scoped to actor's own sessions)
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

-- 4. Allow multi-device active sessions for Admin in core session validators (keep 1-device lock for non-Admin)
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

-- 5. Allow Admin login from unlimited devices & pass current device_id + device_label to session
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

-- 6. Explicit grants for new/updated functions
REVOKE ALL ON FUNCTION public.issue_app_session(text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.app_list_own_sessions(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_revoke_own_session_by_id(text, text, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_revoke_other_own_sessions(text, text) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.app_list_own_sessions(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.app_revoke_own_session_by_id(text, text, uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.app_revoke_other_own_sessions(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_actor_session(text, text, text[], text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_employee_pin_login(text, text, text, text) TO anon, authenticated;
