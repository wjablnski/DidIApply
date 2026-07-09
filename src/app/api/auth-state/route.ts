import { NextResponse } from 'next/server';

import { createSupabaseServerClient } from '@/lib/supabase/server';

/**
 * Lightweight session probe for the Chrome extension (Spec 03 §GET_AUTH_STATE).
 * The extension calls this with the user's cookie to show sign-in status in the
 * popup. No secrets leave the server; only `{ signedIn, email }` is returned.
 */
export async function GET() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return NextResponse.json({ signedIn: Boolean(user), email: user?.email });
}
