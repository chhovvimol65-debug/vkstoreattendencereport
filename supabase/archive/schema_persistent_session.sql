-- ============================================================================
-- VK SMART ATTENDANCE - PERSISTENT USER SESSION MIGRATION (NON-DESTRUCTIVE)
-- Safe, Idempotent PostgreSQL Migration for Supabase SQL Editor
--
-- PURPOSE:
-- Keeps authenticated user sessions valid across Mobile/Desktop refreshes and
-- long-term usage until the user explicitly logs out (`app_revoke_session`),
-- or an Admin explicitly deactivates the account or resets the bound device.
-- ============================================================================

-- 1. Extend active, non-revoked sessions so they do not expire after 30 days
UPDATE public.app_sessions
SET expires_at = GREATEST(expires_at, now() + interval '10 years')
WHERE revoked_at IS NULL
  AND expires_at > now();

-- 2. Update `issue_app_session` to issue long-lived sessions (10 years)
--    Sessions are still strictly revoked on explicit Logout (`app_revoke_session`),
--    Admin device reset (`admin_reset_employee_device`), or deactivation.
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
