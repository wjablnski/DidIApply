import Link from 'next/link';
import { getFormatter, getTranslations } from 'next-intl/server';

import { createSupabaseServerClient } from '@/lib/supabase/server';
import { AppHeader } from '@/components/shared/app-header';
import { LocaleToggle } from '@/components/shared/locale-toggle';
import { ModeToggle } from '@/components/shared/mode-toggle';
import { Button } from '@/components/ui/button';

/**
 * Public privacy policy (Spec 19 §5). Reachable without a session — a logged-out
 * visitor and the Chrome Web Store review (4.4) both have to read it — so it is
 * deliberately **not** in `PROTECTED_PREFIXES`.
 *
 * The copy is a **flagged template**, not fabricated legal advice: the review
 * banner and the `[BRACKETED]` placeholders (controller, address, contact) make
 * plain that a qualified adviser must complete and check it before it is relied
 * on. `lastUpdated` is a fixed constant — the policy's own revision date, not
 * today's — so it is defined at module scope (never `new Date()` during render).
 */
const LAST_UPDATED = new Date('2026-07-27T00:00:00.000Z');

export default async function PrivacyPage() {
  const t = await getTranslations('privacy');
  const format = await getFormatter();

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const manageHref = user ? '/settings' : '/login';

  const sections = [
    { title: t('controllerTitle'), body: t('controllerBody') },
    { title: t('dataTitle'), body: t('dataBody') },
    { title: t('extensionTitle'), body: t('extensionBody') },
    { title: t('useTitle'), body: t('useBody') },
    { title: t('processorsTitle'), body: t('processorsBody') },
    { title: t('retentionTitle'), body: t('retentionBody') },
    { title: t('rightsTitle'), body: t('rightsBody') },
    { title: t('securityTitle'), body: t('securityBody') },
    { title: t('cookiesTitle'), body: t('cookiesBody') },
    { title: t('changesTitle'), body: t('changesBody') },
  ];

  return (
    <div className="flex flex-1 flex-col">
      <AppHeader>
        <LocaleToggle />
        <ModeToggle />
        <Button variant="outline" nativeButton={false} render={<Link href="/" />}>
          {t('backHome')}
        </Button>
      </AppHeader>

      <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-12">
        <article className="flex flex-col gap-6">
          <header className="flex flex-col gap-2">
            <h1 className="font-heading text-3xl font-semibold tracking-tight text-balance">
              {t('title')}
            </h1>
            <p className="text-sm text-muted-foreground">
              {t('lastUpdated', { date: format.dateTime(LAST_UPDATED, { dateStyle: 'long' }) })}
            </p>
          </header>

          {/* Neutral panel, not the amber caution token — the semantic trio is
              reserved for ghost risk (Spec 07 §4). The ⚠️ carries the warning. */}
          <p className="rounded-lg border border-dashed bg-muted/50 px-4 py-3 text-sm text-muted-foreground">
            {t('reviewFlag')}
          </p>

          <p className="text-muted-foreground">{t('intro')}</p>

          {sections.map((section) => (
            <section key={section.title} className="flex flex-col gap-1.5">
              <h2 className="font-heading text-lg font-medium">{section.title}</h2>
              <p className="text-sm leading-relaxed text-muted-foreground">{section.body}</p>
            </section>
          ))}

          <div className="pt-2">
            <Button nativeButton={false} render={<Link href={manageHref} />}>
              {t('manageCta')}
            </Button>
          </div>
        </article>
      </main>
    </div>
  );
}
