/**
 * Route classification for the session guard (Spec 12 §6).
 *
 * Pure and separate from `lib/supabase/middleware.ts` so it can be tested: the
 * middleware itself needs a live Supabase client and is outside the unit gate,
 * but *which routes are guarded* is exactly the judgement worth pinning down.
 */

/**
 * Routes that require an authenticated session.
 *
 * `/admin` is the cheap gate the middleware can do (signed in vs not). The real
 * operator check — "does this user hold the `operator` role" (the `has_role` RPC
 * against the RLS-locked `user_roles` table) — is a second, stricter gate that
 * lives in the route and returns `notFound()` (a 404, not a 403) to a signed-in
 * non-operator (Spec 20 §6).
 */
export const PROTECTED_PREFIXES = ['/dashboard', '/settings', '/admin'] as const;

/** Auth routes an already-authenticated user should be bounced away from. */
export const AUTH_PREFIXES = ['/login', '/reset-password'] as const;

/**
 * Auth routes that must stay reachable **while signed in**.
 *
 * A Supabase recovery link establishes a session *before* the new password is
 * set, so the user arrives at the confirm page already authenticated. Without
 * this exemption the guard bounces them to `/dashboard` and they can never
 * finish the reset — a flow that appears to succeed and silently does nothing,
 * leaving them locked out again the next time they sign out.
 *
 * Invisible to anyone testing while logged out, which is why it is tested.
 */
export const AUTH_EXEMPT = ['/reset-password/confirm'] as const;

function matches(pathname: string, prefixes: readonly string[]): boolean {
  // Exact match, or a real path segment beneath it. Plain `startsWith` would
  // make `/loginx` an auth route and `/dashboard.evil` a protected one.
  return prefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export function isProtectedRoute(pathname: string): boolean {
  return matches(pathname, PROTECTED_PREFIXES);
}

export function isAuthRoute(pathname: string): boolean {
  if (matches(pathname, AUTH_EXEMPT)) return false;
  return matches(pathname, AUTH_PREFIXES);
}
