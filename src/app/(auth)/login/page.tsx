import { LoginForm } from '@/features/auth/components/login-form';
import { LocaleToggle } from '@/components/shared/locale-toggle';
import { ModeToggle } from '@/components/shared/mode-toggle';

export default function LoginPage() {
  return (
    <main className="flex min-h-full flex-1 flex-col items-center justify-center gap-6 p-6">
      <div className="absolute top-4 right-4 flex items-center gap-2">
        <LocaleToggle />
        <ModeToggle />
      </div>
      <LoginForm />
    </main>
  );
}
