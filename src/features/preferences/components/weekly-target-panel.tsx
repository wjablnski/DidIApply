'use client';

import { useActionState, useId, useState } from 'react';
import { useTranslations } from 'next-intl';

import { setWeeklyTarget, type WeeklyTargetState } from '@/features/preferences/actions';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const initialState: WeeklyTargetState = {};

/**
 * The weekly application target (Spec 24 §4, item 6.3).
 *
 * A goal is the user's, so the product never invents one: the field starts at
 * whatever they last saved, **empty means no target**, and clearing it is a
 * supported action rather than an error — with no target, no target surface
 * renders on the board at all.
 *
 * The bounds (1–100) live in three places on purpose and none of them is this
 * input: the column has a `check` constraint, the Server Action re-parses with
 * Zod, and `type="number"` here is an affordance. The `min`/`max` attributes make
 * the browser helpful; they are not what makes the value safe.
 *
 * The field is **controlled**, and that is not a style choice. The action calls
 * `revalidatePath('/settings')`, so a successful save re-renders this page with a
 * new `target` — which on an uncontrolled input means `defaultValue` changing
 * under a live DOM node, and no defined answer to whether the box should show
 * what the user typed or what came back. Controlled state plus the prop-change
 * reset below makes the answer explicit: the saved value wins, and only when it
 * actually changes, so typing is never yanked out from under the user.
 */
export function WeeklyTargetPanel({ target }: { target: number | null }) {
  const t = useTranslations('settings');
  const [state, formAction, pending] = useActionState(setWeeklyTarget, initialState);
  const fieldId = useId();
  const messageId = useId();
  const [value, setValue] = useState(target === null ? '' : String(target));
  const [seeded, setSeeded] = useState(target);

  // Re-seed from the server when the stored target changes (React's documented
  // adjust-state-during-render pattern — an effect here would paint the stale
  // value first, and clearing the field would visibly flash the old number back).
  if (target !== seeded) {
    setSeeded(target);
    setValue(target === null ? '' : String(target));
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('target.title')}</CardTitle>
        <CardDescription>{t('target.description')}</CardDescription>
      </CardHeader>
      <CardContent>
        <form action={formAction} className="grid gap-4" noValidate>
          <div className="grid gap-2">
            <Label htmlFor={fieldId}>{t('target.label')}</Label>
            <Input
              id={fieldId}
              name="target"
              type="number"
              inputMode="numeric"
              min={1}
              max={100}
              step={1}
              className="max-w-32 font-mono tabular-nums"
              value={value}
              onChange={(event) => setValue(event.target.value)}
              placeholder={t('target.placeholder')}
              aria-describedby={messageId}
              aria-invalid={state.error ? true : undefined}
            />
            <p id={messageId} className="text-xs text-muted-foreground" role="status">
              {state.error ? (
                <span className="text-destructive">{state.error}</span>
              ) : state.saved ? (
                t('target.saved')
              ) : (
                t('target.hint')
              )}
            </p>
          </div>
          <Button type="submit" variant="outline" className="justify-self-start" disabled={pending}>
            {pending ? t('target.saving') : t('target.button')}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
