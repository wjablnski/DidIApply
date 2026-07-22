'use client';

import { useActionState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';

import { requestPasswordReset } from '@/features/auth/reset-actions';
import type { ResetRequestState } from '@/features/auth/reset-response';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const initialState: ResetRequestState = {};

/**
 * Step 1 of recovery (Spec 12 §3): ask for a link.
 *
 * On success the form is **replaced** by the confirmation rather than left
 * sitting under it. Leaving it in place invites a second submit, which spends
 * another email from the quota and teaches the user that nothing happened.
 */
export function ResetRequestForm() {
  const t = useTranslations('auth');
  const [state, formAction, pending] = useActionState(requestPasswordReset, initialState);

  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle>{t('reset.requestTitle')}</CardTitle>
        <CardDescription>
          {state.message ? t('reset.sent') : t('reset.requestDescription')}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {state.message ? (
          <Button
            variant="outline"
            className="w-full"
            nativeButton={false}
            render={<Link href="/login" />}
          >
            {t('reset.backToLogin')}
          </Button>
        ) : (
          <form action={formAction} className="grid gap-4" noValidate>
            <div className="grid gap-2">
              <Label htmlFor="reset-email">{t('emailLabel')}</Label>
              <Input
                id="reset-email"
                name="email"
                type="email"
                autoComplete="email"
                required
                aria-invalid={state.fieldErrors?.email ? true : undefined}
                aria-describedby={state.fieldErrors?.email ? 'reset-email-error' : undefined}
              />
              {state.fieldErrors?.email ? (
                <p id="reset-email-error" className="text-sm text-destructive">
                  {state.fieldErrors.email}
                </p>
              ) : null}
            </div>
            <Button type="submit" disabled={pending}>
              {pending ? t('reset.submitting') : t('reset.submit')}
            </Button>
            <Button variant="ghost" nativeButton={false} render={<Link href="/login" />}>
              {t('reset.backToLogin')}
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
