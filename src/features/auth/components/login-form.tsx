'use client';

import { useActionState } from 'react';
import { useTranslations } from 'next-intl';

import { authenticate, type AuthActionState } from '@/features/auth/actions';
import { MIN_PASSWORD_LENGTH } from '@/features/auth/schema';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const initialState: AuthActionState = {};

/** Inline, localized field error wired to its input via `aria-describedby`. */
function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="text-sm text-destructive">
      {message}
    </p>
  );
}

export function LoginForm() {
  const t = useTranslations('auth');
  const [state, formAction, pending] = useActionState(authenticate, initialState);
  const emailError = state.fieldErrors?.email;
  const passwordError = state.fieldErrors?.password;

  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle>{t('welcomeTitle')}</CardTitle>
        <CardDescription>{t('welcomeDescription')}</CardDescription>
      </CardHeader>
      <CardContent>
        {/*
          `noValidate` on purpose: the browser's native bubbles are styled by the
          browser, worded by the browser, and localized to the *browser's*
          language — so a Polish UI would pop an English "Please fill out this
          field". Validation is the Server Action's job (one schema, one source
          of truth, already translated); the constraint attributes stay on the
          inputs so assistive tech still announces them.
        */}
        <form action={formAction} noValidate className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="email">{t('emailLabel')}</Label>
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              required
              aria-invalid={emailError ? true : undefined}
              aria-describedby={emailError ? 'email-error' : undefined}
            />
            <FieldError id="email-error" message={emailError} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="password">{t('passwordLabel')}</Label>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              minLength={MIN_PASSWORD_LENGTH}
              required
              aria-invalid={passwordError ? true : undefined}
              aria-describedby={passwordError ? 'password-error' : undefined}
            />
            <FieldError id="password-error" message={passwordError} />
          </div>

          {state.error ? (
            <p role="alert" className="text-sm text-destructive">
              {state.error}
            </p>
          ) : null}
          {state.message ? (
            <p role="status" className="text-sm text-muted-foreground">
              {state.message}
            </p>
          ) : null}

          <div className="flex flex-col gap-2">
            <Button type="submit" name="intent" value="signin" disabled={pending}>
              {pending ? t('pleaseWait') : t('signIn')}
            </Button>
            <Button
              type="submit"
              name="intent"
              value="signup"
              variant="outline"
              disabled={pending}
            >
              {t('createAccount')}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
