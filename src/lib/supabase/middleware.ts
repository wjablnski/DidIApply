import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { getSupabaseEnv } from '@/lib/env';
import { buildCsp, buildNonce, CSP_NONCE_HEADER } from '@/lib/csp';
// Route classification lives in features/auth so it can be unit-tested; this
// module needs a live Supabase client and is outside the coverage gate.
import { isAuthRoute, isProtectedRoute } from '@/features/auth/routes';

/**
 * Refreshes the Supabase auth session on every request and enforces route
 * protection. Must run in Next.js middleware so cookies can be rewritten.
 *
 * Also generates the per-request CSP nonce (Spec 28 §4.2) here — the one
 * place that sees every request — and carries it two ways: as an `x-nonce`
 * request header a Server Component can read via `headers()` (for
 * `next-themes`' pre-paint script), and baked into the
 * `Content-Security-Policy-Report-Only` response header. Report-only for now
 * (Spec 28 §4.3) — a policy that silently breaks the app is worse than none.
 */
export async function updateSession(request: NextRequest): Promise<NextResponse> {
  const { url, anonKey } = getSupabaseEnv();
  const nonce = buildNonce();
  const csp = buildCsp(nonce, url);

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(CSP_NONCE_HEADER, nonce);

  let response = NextResponse.next({ request: { headers: requestHeaders } });

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.next({ request: { headers: requestHeaders } });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;

  if (!user && isProtectedRoute(pathname)) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = '/login';
    redirectUrl.searchParams.set('redirectedFrom', pathname);
    const redirect = NextResponse.redirect(redirectUrl);
    redirect.headers.set('Content-Security-Policy-Report-Only', csp);
    return redirect;
  }

  if (user && isAuthRoute(pathname)) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = '/dashboard';
    redirectUrl.search = '';
    const redirect = NextResponse.redirect(redirectUrl);
    redirect.headers.set('Content-Security-Policy-Report-Only', csp);
    return redirect;
  }

  response.headers.set('Content-Security-Policy-Report-Only', csp);
  return response;
}
