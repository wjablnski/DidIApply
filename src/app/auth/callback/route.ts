import { NextResponse, type NextRequest } from 'next/server';

import { createSupabaseServerClient } from '@/lib/supabase/server';
import { safeRedirect } from '@/features/auth/redirect';
import { resolveDisplayName } from '@/features/auth/lib/display-name';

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
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    return NextResponse.redirect(`${origin}/login?error=auth_link_invalid`);
  }

  // Spec 31 §4.1: an OAuth identity carries a name Supabase never writes to our
  // own `public.users` row. `handle_new_user` only ever inserts `id, email`
  // (Phase 2), so this is the one place a first-time OAuth sign-in can fill it
  // in — `.is('display_name', null)` makes it a fill, never an overwrite, so a
  // name the user later sets of their own accord is never clobbered by a
  // provider's on a subsequent sign-in.
  const user = data.user;
  const identity = user?.identities?.[0];
  if (user && identity && identity.provider !== 'email') {
    const displayName = resolveDisplayName(user.user_metadata ?? null, user.email ?? '');
    await supabase
      .from('users')
      .update({ display_name: displayName })
      .eq('id', user.id)
      .is('display_name', null);
  }

  return NextResponse.redirect(`${origin}${next}`);
}
