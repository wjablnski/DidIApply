import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import {
  BarChart3Icon,
  Columns3Icon,
  GhostIcon,
  MousePointerClickIcon,
  PuzzleIcon,
} from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { AppHeader, Logomark } from '@/components/shared/app-header';
import { LocaleToggle } from '@/components/shared/locale-toggle';
import { ModeToggle } from '@/components/shared/mode-toggle';
import { BoardMock } from './board-mock';
import { LiftOnHover, Reveal } from '@/components/shared/motion';

/**
 * Public marketing landing page at `/` (Spec 08). Stays a Server Component over
 * the shared i18n catalogs; the only input is whether a session exists (CTA
 * targets). Animation lives in the small client primitives it composes, which
 * receive already-translated strings — see Spec 08 §5a.
 *
 * Colour is earned, not sprinkled (§5a): the three how-it-works steps carry the
 * hues of the three pipeline stages they *are*, and each feature icon takes the
 * hue of the thing it describes. Hues sit on markers and icon tiles rather than
 * on text, so the AA contrast the a11y gate enforces is never in question.
 */

export async function LandingPage({
  authed,
  deleted = false,
}: {
  authed: boolean;
  /** Arrived here from a completed account deletion (Spec 19 §4) — show a
   * one-line confirmation, since the account they'd expect to see is gone. */
  deleted?: boolean;
}) {
  const t = await getTranslations('landing');
  const ctaHref = authed ? '/dashboard' : '/login';

  const steps = [
    { title: t('how.step1Title'), body: t('how.step1Body'), marker: 'bg-pipeline-saved' },
    { title: t('how.step2Title'), body: t('how.step2Body'), marker: 'bg-pipeline-applied' },
    { title: t('how.step3Title'), body: t('how.step3Body'), marker: 'bg-pipeline-interviewing' },
  ];

  const features = [
    {
      icon: Columns3Icon,
      title: t('features.kanbanTitle'),
      body: t('features.kanbanBody'),
      tile: 'bg-pipeline-applied/12 text-pipeline-applied',
    },
    {
      icon: GhostIcon,
      title: t('features.ghostTitle'),
      body: t('features.ghostBody'),
      // The one place the semantic trio is allowed outside a score (Spec 07 §4).
      tile: 'bg-risk-soft text-risk',
    },
    {
      icon: BarChart3Icon,
      title: t('features.analyticsTitle'),
      body: t('features.analyticsBody'),
      tile: 'bg-chart-2/12 text-chart-2',
    },
    {
      icon: PuzzleIcon,
      title: t('features.extensionTitle'),
      body: t('features.extensionBody'),
      tile: 'bg-accent text-primary',
    },
  ];

  return (
    <div className="flex flex-1 flex-col">
      <AppHeader>
        <LocaleToggle />
        <ModeToggle />
        <Button variant="outline" nativeButton={false} render={<Link href={ctaHref} />}>
          {authed ? t('header.goToDashboard') : t('header.signIn')}
        </Button>
      </AppHeader>

      {deleted ? (
        <div className="border-b bg-muted/50">
          <p
            role="status"
            className="mx-auto w-full max-w-6xl px-6 py-3 text-sm text-muted-foreground"
          >
            {t('deletedNotice')}
          </p>
        </div>
      ) : null}

      <main className="flex-1">
        <section className="mx-auto grid w-full max-w-6xl items-center gap-10 px-6 py-16 lg:grid-cols-2 lg:py-24">
          <div className="flex flex-col items-start gap-5">
            {/* Above the fold, so these reveal on mount rather than on scroll —
                a hero that waits for an IntersectionObserver never fires. */}
            <Reveal trigger="mount">
              <span className="inline-flex items-center gap-2 rounded-full bg-accent px-3 py-1 text-xs font-medium tracking-wide text-accent-foreground uppercase">
                <span className="size-1.5 rounded-full bg-primary" />
                {t('hero.eyebrow')}
              </span>
            </Reveal>
            <Reveal trigger="mount" index={1}>
              <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
                {t('hero.title')}
              </h1>
            </Reveal>
            <Reveal trigger="mount" index={2}>
              <p className="max-w-prose text-muted-foreground">{t('hero.subtitle')}</p>
            </Reveal>
            <Reveal trigger="mount" index={3}>
              <div className="flex flex-wrap gap-3">
                <Button size="lg" nativeButton={false} render={<Link href={ctaHref} />}>
                  {authed ? t('hero.ctaPrimaryAuthed') : t('hero.ctaPrimary')}
                </Button>
                <Button
                  variant="ghost"
                  size="lg"
                  nativeButton={false}
                  render={<a href="#how-it-works" />}
                >
                  {t('hero.ctaSecondary')}
                </Button>
              </div>
            </Reveal>
          </div>
          <Reveal trigger="mount" index={2}>
            <BoardMock />
          </Reveal>
        </section>

        <section id="how-it-works" className="border-t bg-muted/40">
          <div className="mx-auto w-full max-w-6xl px-6 py-16">
            <Reveal>
              <h2 className="text-2xl font-semibold tracking-tight">{t('how.title')}</h2>
              <p className="mt-1 text-muted-foreground">{t('how.subtitle')}</p>
            </Reveal>
            <ol className="mt-8 grid gap-4 md:grid-cols-3">
              {steps.map((step, index) => (
                <li key={step.title}>
                  {/* The numbering is real information here: these are three
                      ordered stages, not three parallel points. */}
                  <Reveal index={index} className="h-full">
                    <LiftOnHover>
                      <Card className="h-full">
                        <CardContent className="flex h-full flex-col gap-2">
                          <span className="flex items-center gap-2">
                            <span className={`size-2 rounded-sm ${step.marker}`} />
                            <span className="font-mono text-sm text-muted-foreground tabular-nums">
                              {String(index + 1).padStart(2, '0')}
                            </span>
                          </span>
                          <h3 className="font-medium">{step.title}</h3>
                          <p className="text-sm text-muted-foreground">{step.body}</p>
                        </CardContent>
                      </Card>
                    </LiftOnHover>
                  </Reveal>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="mx-auto w-full max-w-6xl px-6 py-16">
          <Reveal>
            <h2 className="text-2xl font-semibold tracking-tight">{t('features.title')}</h2>
          </Reveal>
          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            {features.map((feature, index) => (
              <Reveal key={feature.title} index={index} className="h-full">
                <LiftOnHover>
                  <Card className="h-full">
                    <CardContent className="flex gap-4">
                      <span
                        className={`flex size-10 shrink-0 items-center justify-center rounded-md ${feature.tile}`}
                      >
                        <feature.icon className="size-5" />
                      </span>
                      <div>
                        <h3 className="font-medium">{feature.title}</h3>
                        <p className="mt-1 text-sm text-muted-foreground">{feature.body}</p>
                      </div>
                    </CardContent>
                  </Card>
                </LiftOnHover>
              </Reveal>
            ))}
          </div>
        </section>

        <section className="border-t">
          <Reveal>
            <div className="mx-auto flex w-full max-w-6xl flex-col items-center gap-4 px-6 py-16 text-center">
              <span className="flex size-11 items-center justify-center rounded-full bg-accent text-primary">
                <MousePointerClickIcon aria-hidden className="size-5" />
              </span>
              <h2 className="max-w-xl text-2xl font-semibold tracking-tight text-balance">
                {t('how.step2Body')}
              </h2>
              <Button
                size="lg"
                variant="outline"
                nativeButton={false}
                render={<Link href={ctaHref} />}
              >
                {authed ? t('hero.ctaPrimaryAuthed') : t('hero.ctaPrimary')}
              </Button>
            </div>
          </Reveal>
        </section>
      </main>

      <footer className="border-t">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-6 py-6 text-sm text-muted-foreground">
          <span className="flex items-center gap-2">
            <Logomark />
            DidIApply — {t('footer.tagline')}
          </span>
          <div className="flex items-center gap-4">
            <Link href="/privacy" className="hover:text-foreground">
              {t('footer.privacy')}
            </Link>
            <Link href="/login" className="hover:text-foreground">
              {t('header.signIn')}
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
