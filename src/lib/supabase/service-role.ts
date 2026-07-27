import { createClient } from '@supabase/supabase-js';

import { getServiceRoleEnv } from '@/lib/env';

/**
 * Service-role Supabase client — **bypasses RLS.** The only sanctioned readers
 * are operator-only surfaces: the observability dashboard (Spec 20 §6), which
 * reads the RLS-locked `parse_failures` table, and account erasure (Spec 19).
 *
 * It must **never** be imported into a Client Component or any module that
 * reaches the browser bundle. No session cookies, no token refresh — it is not a
 * user session, it is a privileged server-only reader that reads and (for Spec
 * 19) deletes, and writes nothing else with these privileges.
 */
export function createSupabaseServiceRoleClient() {
  const { url, serviceRoleKey } = getServiceRoleEnv();
  return createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
