'use client';

import { useActionState, useState } from 'react';
import { useTranslations } from 'next-intl';

import { setNewPassword } from '@/features/auth/reset-actions';
import type { NewPasswordState } from '@/features/auth/reset-response';
import { passwordFieldMessages, type FieldMessage } from '@/features/auth/password-feedback';
import { MIN_PASSWORD_LENGTH } from '@/features/auth/schema';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const initialState: NewPasswordState = {};

/**
 * Step 2 of recovery (Spec 12 §3): set the new password.
 *
 * Both checks run live, because the user cannot see what they typed in either
 * box and is about to depend on it — finding out only after a round trip that
 * the two disagreed is the worst moment to learn it.
 *
 * Which message wins is decided in `password-feedback.ts`, not here; the rule
 * that matters is that editing a field retires the previous submit's complaint
 * about it, so correcting the typo actually clears the error.
 */
export function NewPasswordForm() {
  const t = useTranslations('auth');
  const [state, formAction, pending] = useActionState(setNewPassword, initialState);
  const [values, setValues] = useState({ password: '', confirm: '' });
  const [touched, setTouched] = useState({ password: false, confirm: false });

  const edit = (field: 'password' | 'confirm') => (value: string) => {
    setValues((v) => ({ ...v, [field]: value }));
    setTouched((v) => ({ ...v, [field]: true }));
  };

  const messages = passwordFieldMessages({
    values,
    touched,
    serverErrors: state.fieldErrors,
  });

  const text = (message: FieldMessage | undefined) =>
    message === undefined ? undefined : message.source === 'live' ? t(message.key) : message.text;

  const passwordError = text(messages.password);
  const mismatch = text(messages.confirm);

  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle>{t('reset.confirmTitle')}</CardTitle>
        <CardDescription>{t('reset.confirmDescription')}</CardDescription>
      </CardHeader>
      <CardContent>
        <form action={formAction} className="grid gap-4" noValidate>
          <div className="grid gap-2">
            <Label htmlFor="new-password">{t('reset.newPassword')}</Label>
            <Input
              id="new-password"
              name="password"
              type="password"
              autoComplete="new-password"
              required
              minLength={MIN_PASSWORD_LENGTH}
              value={values.password}
              onChange={(e) => edit('password')(e.target.value)}
              aria-invalid={passwordError ? true : undefined}
              aria-describedby={passwordError ? 'new-password-error' : undefined}
            />
            {passwordError ? (
              <p id="new-password-error" className="text-sm text-destructive">
                {passwordError}
              </p>
            ) : null}
          </div>

          <div className="grid gap-2">
            <Label htmlFor="confirm-password">{t('reset.confirmPassword')}</Label>
            <Input
              id="confirm-password"
              name="confirm"
              type="password"
              autoComplete="new-password"
              required
              value={values.confirm}
              onChange={(e) => edit('confirm')(e.target.value)}
              aria-invalid={mismatch ? true : undefined}
              aria-describedby={mismatch ? 'confirm-password-error' : undefined}
            />
            {mismatch ? (
              <p id="confirm-password-error" className="text-sm text-destructive">
                {mismatch}
              </p>
            ) : null}
          </div>

          {state.error ? (
            <p role="alert" className="text-sm text-destructive">
              {state.error}
            </p>
          ) : null}

          <Button type="submit" disabled={pending}>
            {pending ? t('reset.saving') : t('reset.save')}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
