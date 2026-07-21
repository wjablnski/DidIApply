import { ResetRequestForm } from '@/features/auth/components/reset-request-form';
import { AppHeader } from '@/components/shared/app-header';
import { LocaleToggle } from '@/components/shared/locale-toggle';
import { ModeToggle } from '@/components/shared/mode-toggle';

/** Step 1 of password recovery (Spec 12 §3). */
export default function ResetPasswordPage() {
  return (
    <main className="flex flex-1 flex-col">
      <AppHeader>
        <LocaleToggle />
        <ModeToggle />
      </AppHeader>
      <div className="flex flex-1 items-center justify-center p-6">
        <ResetRequestForm />
      </div>
    </main>
  );
}
