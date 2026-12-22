-- ============================================================================
-- VK SMART ATTENDANCE: FLEXIBLE EMPLOYEE WORK SCHEDULE MIGRATION
-- Safe, Non-Destructive, Idempotent PostgreSQL Migration
--
-- Purpose:
-- 1. Add optional schedule-snapshot and late/early-leave columns on `public.attendance`
--    while preserving 100% of existing attendance records.
-- 2. Update `public.app_upsert_public_setting` to allow saving
--    `Employee_Weekly_Schedules_Json` under existing Phase 3 RBAC checks.
-- 3. Update `public.app_tag_attendance_shift` to allow dynamic multi-shift IDs
--    (`shift1`, `shift2`, `shift3`, ... matching `^shift[1-9][0-9]*$`).
-- 4. Update `public.app_record_attendance` to persist `scheduled_start`,
--    `scheduled_end`, `late_minutes`, and `early_leave_minutes`.
-- 5. Ensure composite index on `(emp_id, date, shift_id)` exists without dropping
--    existing data.
-- ============================================================================

-- 1. Non-destructive columns on `public.attendance`
ALTER TABLE public.attendance
  ADD COLUMN IF NOT EXISTS shift_id text NOT NULL DEFAULT 'shift1',
  ADD COLUMN IF NOT EXISTS shift_label text,
  ADD COLUMN IF NOT EXISTS scheduled_start text,
  ADD COLUMN IF NOT EXISTS scheduled_end text,
  ADD COLUMN IF NOT EXISTS late_minutes integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS early_leave_minutes integer NOT NULL DEFAULT 0;

-- Ensure index for multi-shift daily lookups exists (non-destructive)
CREATE INDEX IF NOT EXISTS attendance_emp_date_shift_idx
  ON public.attendance (emp_id, date, shift_id);

-- Optional safe migration check: if an old unique constraint strictly on `(emp_id, date)`
-- blocks multiple shifts per day, replace it ONLY when present with a composite index
-- on `(emp_id, date, shift_id)`. Zero rows are modified or deleted.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.attendance'::regclass
      AND conname = 'attendance_emp_id_date_key'
  ) THEN
    ALTER TABLE public.attendance DROP CONSTRAINT attendance_emp_id_date_key;
  END IF;
END $$;

-- 2. Update Verified Public Setting Upsert RPC (`Employee_Weekly_Schedules_Json`)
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

-- 3. Update Attendance Shift Tag RPC to allow shift1..shiftN (`^shift[1-9][0-9]*$`)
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

-- 4. Update Attendance Write RPC to persist schedule snapshot + late/early-leave minutes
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

-- 5. Re-apply explicit Phase 3 execute grants on updated RPCs
REVOKE ALL ON FUNCTION public.app_upsert_public_setting(text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_tag_attendance_shift(text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_record_attendance(text, text, text, jsonb) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.app_upsert_public_setting(text, text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.app_tag_attendance_shift(text, text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.app_record_attendance(text, text, text, jsonb) TO anon, authenticated;
