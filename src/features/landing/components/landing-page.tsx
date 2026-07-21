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
import { LocaleToggle } from '@/components/shared/locale-toggle';
import { ModeToggle } from '@/components/shared/mode-toggle';
import { BoardMock } from './board-mock';

/**
 * Public marketing landing page at `/` (Spec 08). Pure view over the shared
 * i18n catalogs; the only input is whether a session exists (CTA targets).
 */

function Logomark() {
  return (
    <span aria-hidden className="flex items-center gap-0.5">
      <span className="size-2 rounded-sm bg-pipeline-saved" />
      <span className="size-2 rounded-sm bg-pipeline-applied" />
      <span className="size-2 rounded-sm bg-pipeline-offer" />
    </span>
  );
}

export async function LandingPage({ authed }: { authed: boolean }) {
  const t = await getTranslations('landing');
  const ctaHref = authed ? '/dashboard' : '/login';

  const steps = [
    { title: t('how.step1Title'), body: t('how.step1Body') },
    { title: t('how.step2Title'), body: t('how.step2Body') },
    { title: t('how.step3Title'), body: t('how.step3Body') },
  ];

  const features = [
    { icon: Columns3Icon, title: t('features.kanbanTitle'), body: t('features.kanbanBody') },
    {
      icon: GhostIcon,
      title: t('features.ghostTitle'),
      body: t('features.ghostBody'),
      ghost: true,
    },
    { icon: BarChart3Icon, title: t('features.analyticsTitle'), body: t('features.analyticsBody') },
    { icon: PuzzleIcon, title: t('features.extensionTitle'), body: t('features.extensionBody') },
  ];

  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-6 py-4">
          <Link href="/" className="flex items-center gap-2 text-sm font-semibold">
            <Logomark />
            DidIApply
          </Link>
          <div className="flex items-center gap-2">
            <LocaleToggle />
            <ModeToggle />
            <Button
              variant="outline"
              size="sm"
              nativeButton={false}
              render={<Link href={ctaHref} />}
            >
              {authed ? t('header.goToDashboard') : t('header.signIn')}
            </Button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        <section className="mx-auto grid w-full max-w-6xl items-center gap-10 px-6 py-16 lg:grid-cols-2 lg:py-24">
          <div className="flex flex-col items-start gap-5">
            <p className="text-xs font-medium tracking-wide text-primary uppercase">
              {t('hero.eyebrow')}
            </p>
            <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
              {t('hero.title')}
            </h1>
            <p className="max-w-prose text-muted-foreground">{t('hero.subtitle')}</p>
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
          </div>
          <BoardMock />
        </section>

        <section id="how-it-works" className="border-t bg-muted/40">
          <div className="mx-auto w-full max-w-6xl px-6 py-16">
            <h2 className="text-2xl font-semibold tracking-tight">{t('how.title')}</h2>
            <p className="mt-1 text-muted-foreground">{t('how.subtitle')}</p>
            <ol className="mt-8 grid gap-4 md:grid-cols-3">
              {steps.map((step, index) => (
                <li key={step.title}>
                  <Card className="h-full">
                    <CardContent className="flex h-full flex-col gap-2">
                      <span className="font-mono text-sm text-primary tabular-nums">
                        {String(index + 1).padStart(2, '0')}
                      </span>
                      <h3 className="font-medium">{step.title}</h3>
                      <p className="text-sm text-muted-foreground">{step.body}</p>
                    </CardContent>
                  </Card>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="mx-auto w-full max-w-6xl px-6 py-16">
          <h2 className="text-2xl font-semibold tracking-tight">{t('features.title')}</h2>
          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            {features.map((feature) => (
              <Card key={feature.title}>
                <CardContent className="flex gap-4">
                  <span
                    className={
                      feature.ghost
                        ? 'flex size-10 shrink-0 items-center justify-center rounded-md bg-risk-soft text-risk'
                        : 'flex size-10 shrink-0 items-center justify-center rounded-md bg-accent text-primary'
                    }
                  >
                    <feature.icon className="size-5" />
                  </span>
                  <div>
                    <h3 className="font-medium">{feature.title}</h3>
                    <p className="mt-1 text-sm text-muted-foreground">{feature.body}</p>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        <section className="border-t">
          <div className="mx-auto flex w-full max-w-6xl flex-col items-center gap-4 px-6 py-16 text-center">
            <MousePointerClickIcon aria-hidden className="size-6 text-primary" />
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
        </section>
      </main>

      <footer className="border-t">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-6 py-6 text-sm text-muted-foreground">
          <span className="flex items-center gap-2">
            <Logomark />
            DidIApply — {t('footer.tagline')}
          </span>
          <Link href="/login" className="hover:text-foreground">
            {t('header.signIn')}
          </Link>
        </div>
      </footer>
    </div>
  );
}
