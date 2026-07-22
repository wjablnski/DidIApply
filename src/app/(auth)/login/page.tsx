import { getTranslations } from 'next-intl/server';
import { Columns3Icon, GhostIcon, PuzzleIcon } from 'lucide-react';

import { LoginForm } from '@/features/auth/components/login-form';
import { AppHeader } from '@/components/shared/app-header';
import { Reveal } from '@/components/shared/motion';
import { LocaleToggle } from '@/components/shared/locale-toggle';
import { ModeToggle } from '@/components/shared/mode-toggle';

/**
 * Sign-in page (Phase 8 page-level polish). A two-column hero on desktop: the
 * product's promise on the left, the form on the right — the same brand mark,
 * eyebrow and claim the landing page uses, so a visitor arriving from `/` lands
 * somewhere that clearly belongs to the same product. Stacks form-first on
 * mobile, where the pitch is noise between the user and the task.
 *
 * Copy is reused from the `landing` catalog rather than duplicated: these are
 * the same three propositions, and a second copy would drift.
 *
 * Everything here is above the fold, so the reveals fire on mount: a sign-in
 * form that waits for a scroll observer would never appear (Spec 08 §5a).
 */
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const t = await getTranslations('landing');
  const tAuth = await getTranslations('auth');
  // The auth callback sends expired/used links here rather than dumping the user
  // somewhere with no explanation (Spec 12 §2).
  const { error } = await searchParams;
  const linkError = error === 'auth_link_invalid' ? tAuth('reset.linkInvalid') : null;

  const points = [
    { icon: Columns3Icon, label: t('features.kanbanTitle') },
    { icon: GhostIcon, label: t('features.ghostTitle'), ghost: true },
    { icon: PuzzleIcon, label: t('features.extensionTitle') },
  ];

  return (
    <main className="flex flex-1 flex-col">
      {/* The shared header — same brand, same padding, same container on every
          surface. A page-local copy is how the paddings drifted apart. */}
      <AppHeader>
        <LocaleToggle />
        <ModeToggle />
      </AppHeader>

      <div className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-10 px-6 py-10 lg:grid-cols-2 lg:gap-16">
        {/* Pitch second in the DOM order on mobile so the form comes first. */}
        <Reveal trigger="mount" className="order-2 flex flex-col items-start gap-5 lg:order-1">
          <p className="text-xs font-medium tracking-wide text-primary uppercase">
            {t('hero.eyebrow')}
          </p>
          <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
            {t('hero.title')}
          </h1>
          <p className="max-w-prose text-sm text-muted-foreground">{t('hero.subtitle')}</p>
          <ul className="flex flex-col gap-3">
            {points.map((point) => (
              <li key={point.label} className="flex items-center gap-3 text-sm">
                <span
                  className={
                    point.ghost
                      ? 'flex size-8 shrink-0 items-center justify-center rounded-md bg-risk-soft text-risk'
                      : 'flex size-8 shrink-0 items-center justify-center rounded-md bg-accent text-primary'
                  }
                >
                  <point.icon aria-hidden className="size-4" />
                </span>
                {point.label}
              </li>
            ))}
          </ul>
        </Reveal>

        <Reveal
          trigger="mount"
          index={1}
          className="order-1 flex justify-center lg:order-2 lg:justify-end"
        >
          <div className="flex w-full max-w-sm flex-col gap-3">
          {linkError ? (
            <p
              role="alert"
              className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              {linkError}
            </p>
          ) : null}
          <LoginForm />
        </div>
        </Reveal>
      </div>
    </main>
  );
}
