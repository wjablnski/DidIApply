'use client';

import { useActionState, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';

import { authenticate, type AuthActionState } from '@/features/auth/actions';
import { OAuthButtons } from '@/features/auth/components/oauth-buttons';
import { LoginInput, MIN_PASSWORD_LENGTH } from '@/features/auth/schema';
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
  const [values, setValues] = useState({ email: '', password: '' });

  /*
    A server-reported error stays on screen only while the field is still
    wrong: as soon as what the user typed satisfies the rule, the message
    disappears (no need to resubmit to find out you fixed it).

    Both checks run the *same* `LoginInput` schema the Server Action uses, so
    the live feedback and the authoritative validation can never disagree —
    a second, hand-written client rule would drift the moment one side changes.
  */
  const emailError = LoginInput.shape.email.safeParse(values.email).success
    ? undefined
    : state.fieldErrors?.email;
  const passwordError = LoginInput.shape.password.safeParse(values.password).success
    ? undefined
    : state.fieldErrors?.password;

  function onChange(field: 'email' | 'password') {
    return (event: React.ChangeEvent<HTMLInputElement>) => {
      const { value } = event.target;
      setValues((prev) => ({ ...prev, [field]: value }));
    };
  }

  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle>{t('welcomeTitle')}</CardTitle>
        <CardDescription>{t('welcomeDescription')}</CardDescription>
      </CardHeader>
      <CardContent>
        <OAuthButtons />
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
              value={values.email}
              onChange={onChange('email')}
              aria-invalid={emailError ? true : undefined}
              aria-describedby={emailError ? 'email-error' : undefined}
            />
            <FieldError id="email-error" message={emailError} />
          </div>
          <div className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-2">
              <Label htmlFor="password">{t('passwordLabel')}</Label>
              {/* Next to the field it is about, which is where someone realises
                  they have forgotten it — not buried under the submit button. */}
              <Link
                href="/reset-password"
                className="rounded-sm text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                {t('reset.link')}
              </Link>
            </div>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              minLength={MIN_PASSWORD_LENGTH}
              required
              value={values.password}
              onChange={onChange('password')}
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
