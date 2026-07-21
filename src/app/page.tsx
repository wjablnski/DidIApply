import { createSupabaseServerClient } from '@/lib/supabase/server';
import { LandingPage } from '@/features/landing/components/landing-page';

/**
 * Public marketing landing page (Spec 08). Visible to everyone; the session
 * only decides where the CTAs point (login vs dashboard).
 */
export default async function Home() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return <LandingPage authed={Boolean(user)} />;
}
