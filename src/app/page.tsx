import { createSupabaseServerClient } from '@/lib/supabase/server';
import { LandingPage } from '@/features/landing/components/landing-page';

/**
 * Public marketing landing page (Spec 08). Visible to everyone; the session
 * only decides where the CTAs point (login vs dashboard).
 */
export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ account?: string }>;
}) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Account deletion redirects here with `?account=deleted` so the visitor gets a
  // one-line confirmation instead of a bare marketing page (Spec 19 §4).
  const { account } = await searchParams;

  return <LandingPage authed={Boolean(user)} deleted={account === 'deleted'} />;
}
