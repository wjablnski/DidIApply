import { NewPasswordForm } from '@/features/auth/components/new-password-form';
import { AppHeader } from '@/components/shared/app-header';
import { LocaleToggle } from '@/components/shared/locale-toggle';
import { ModeToggle } from '@/components/shared/mode-toggle';

/**
 * Step 2 of password recovery (Spec 12 §6).
 *
 * Reached **already signed in** — a Supabase recovery link establishes a session
 * before the new password is set — which is why this path is exempt from the
 * middleware's signed-in redirect. Without that exemption the user is bounced to
 * the dashboard and the reset silently does nothing.
 */
export default function ResetPasswordConfirmPage() {
  return (
    <main className="flex flex-1 flex-col">
      <AppHeader>
        <LocaleToggle />
        <ModeToggle />
      </AppHeader>
      <div className="flex flex-1 items-center justify-center p-6">
        <NewPasswordForm />
      </div>
    </main>
  );
}
