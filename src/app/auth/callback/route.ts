import { NextResponse, type NextRequest } from 'next/server';

import { createSupabaseServerClient } from '@/lib/supabase/server';
import { safeRedirect } from '@/features/auth/redirect';

/**
 * Auth callback (Spec 12 §2) — where every emailed link lands.
 *
 * With `@supabase/ssr` the link carries a **code that must be exchanged for a
 * session server-side**, and until this route existed there was nowhere to do
 * that. Password recovery cannot work without it, and it is also what a sign-up
 * confirmation link needs, which is why "check your email" has been sent since
 * Phase 2 with no route built to receive the click.
 *
 * The redirect target is deliberately **not** taken verbatim from the query
 * string — see `features/auth/redirect.ts` for why an open redirect here is worth
 * more to an attacker than a normal one.
 */

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get('code');
  const next = safeRedirect(searchParams.get('next'));

  if (!code) {
    // A link with no code is expired, already used, or hand-edited. Say so on the
    // login page rather than dumping the user somewhere with no explanation.
    return NextResponse.redirect(`${origin}/login?error=auth_link_invalid`);
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    return NextResponse.redirect(`${origin}/login?error=auth_link_invalid`);
  }

  return NextResponse.redirect(`${origin}${next}`);
}
