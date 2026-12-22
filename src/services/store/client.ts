import { createClient } from '@supabase/supabase-js';
import { getSafeSupabaseClientArgs } from '../../config/supabaseEnv';

// Centralized Supabase configuration from environment variables (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY)
export const {
  url: SUPABASE_CLIENT_URL,
  anonKey: SUPABASE_CLIENT_ANON_KEY,
  env: SUPABASE_ENV,
} = getSafeSupabaseClientArgs();

if (!SUPABASE_ENV.isConfigured) {
  console.error(`[Store] ${SUPABASE_ENV.errorMessage}`);
}

export const supabase = createClient(SUPABASE_CLIENT_URL, SUPABASE_CLIENT_ANON_KEY);
