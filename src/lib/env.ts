/**
 * Runtime environment access.
 *
 * Getters throw only when CALLED (i.e. at request time), never at module import,
 * so `next build` succeeds without secrets present. Never expose the service-role
 * key to any client bundle — it is read server-side only.
 */

export interface SupabaseEnv {
  url: string;
  anonKey: string;
}

export function getSupabaseEnv(): SupabaseEnv {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error(
      'Missing Supabase env. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY (see .env.example).',
    );
  }
  return { url, anonKey };
}

export interface ServiceRoleEnv {
  url: string;
  serviceRoleKey: string;
}

/**
 * Service-role credentials — the key that bypasses RLS. Read server-side only,
 * at request time (never at import), and never in any code path that reaches the
 * browser. Its only sanctioned uses are the operator observability read (Spec 20)
 * and account erasure via the Admin API (Spec 19) — never job inserts, which go
 * through the user-scoped client so RLS applies.
 */
export function getServiceRoleEnv(): ServiceRoleEnv {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) {
    throw new Error(
      'Missing service-role env. Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (see .env.example).',
    );
  }
  return { url, serviceRoleKey };
}

