'use client';

import { useActionState, useId, useState } from 'react';
import { useTranslations } from 'next-intl';

import { deleteAccount, type DeleteAccountState } from '@/features/account/actions';
import { emailConfirmationMatches } from '@/features/account/lib/delete-confirm';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const initialState: DeleteAccountState = {};

/**
 * Danger zone (Spec 19 §4, GDPR Art. 17).
 *
 * Erasure is irreversible and cascades, so the button is armed only when the user
 * retypes their own email — a deliberate, legible act a mis-click cannot produce.
 * The gate is duplicated by design: the *same* pure predicate
 * (`emailConfirmationMatches`) enables the button here, and the Server Action
 * re-checks it server-side against the session's own email. The client gate is a
 * courtesy; the server gate is the one that matters, and the id it deletes is
 * always the session's — never anything from this form.
 *
 * Semantic red here is the `destructive` token (a genuinely dangerous action),
 * not the ghost-risk trio — those are reserved for a posting's score (Spec 07 §4).
 */
export function DeleteAccountPanel({ email }: { email: string }) {
  const t = useTranslations('settings');
  const [state, formAction, pending] = useActionState(deleteAccount, initialState);
  const [typed, setTyped] = useState('');
  const fieldId = useId();
  const errorId = useId();

  const matches = emailConfirmationMatches(typed, email);

  return (
    <Card className="ring-destructive/30">
      <CardHeader>
        <CardTitle className="text-destructive">{t('danger.title')}</CardTitle>
        <CardDescription>{t('danger.description')}</CardDescription>
      </CardHeader>
      <CardContent>
        <form action={formAction} className="grid gap-4" noValidate>
          <div className="grid gap-2">
            <Label htmlFor={fieldId}>{t('danger.confirmLabel')}</Label>
            <Input
              id={fieldId}
              name="confirmEmail"
              type="email"
              autoComplete="off"
              placeholder={t('danger.confirmPlaceholder')}
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              aria-describedby={state.error ? errorId : undefined}
              aria-invalid={state.error ? true : undefined}
            />
            <p className="text-xs text-muted-foreground">{t('danger.confirmHint', { email })}</p>
          </div>
          {state.error ? (
            <p id={errorId} role="alert" className="text-sm text-destructive">
              {state.error}
            </p>
          ) : null}
          <Button type="submit" variant="destructive" disabled={!matches || pending}>
            {pending ? t('danger.deleting') : t('danger.button')}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
