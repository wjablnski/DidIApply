import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { getSupabaseEnv } from '@/lib/env';

/**
 * Server-side Supabase client bound to the caller's session cookies.
 * All DB access still runs under RLS (anon key + user session) — the service-role
 * key is never used here. See Spec 02 §3.
 */
export async function createSupabaseServerClient() {
  const cookieStore = await cookies();
  const { url, anonKey } = getSupabaseEnv();

  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // `setAll` was called from a Server Component. Safe to ignore: the
          // session is refreshed by the middleware (see lib/supabase/middleware.ts).
        }
      },
    },
  });
}
