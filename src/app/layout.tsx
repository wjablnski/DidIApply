import type { Metadata, Viewport } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import { headers } from 'next/headers';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages, getTranslations } from 'next-intl/server';
import './globals.css';

import { CSP_NONCE_HEADER } from '@/lib/csp';
import { ThemeProvider } from '@/components/shared/theme-provider';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Toaster } from '@/components/ui/sonner';

/**
 * `latin-ext` is not optional here: **Polish is the default locale**, and
 * ą ć ę ł ń ś ź ż live in the extended range (only `ó` is in `latin`). With the
 * `latin` subset alone every one of those glyphs falls back to a system font
 * mid-word — "Łódź" renders in three typefaces — which is most of the product's
 * own UI copy, not an edge case.
 */
const geistSans = Geist({
  variable: '--font-sans',
  subsets: ['latin', 'latin-ext'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin', 'latin-ext'],
});

/**
 * Both themes are first-class (Spec 07), so the browser's own chrome has to
 * follow: `themeColor` is matched by `prefers-color-scheme` to the `--background`
 * token of each theme, and `colorScheme` makes native widgets (scrollbars, form
 * controls, the `<input type="search">` cancel button) render dark instead of a
 * light strip inside a dark page.
 */
export const viewport: Viewport = {
  colorScheme: 'light dark',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f5f7fb' },
    { media: '(prefers-color-scheme: dark)', color: '#0c0e14' },
  ],
};

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('metadata');
  return {
    title: t('title'),
    description: t('description'),
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const locale = await getLocale();
  const messages = await getMessages();
  // next-themes' pre-paint script is the one inline script Next does not
  // nonce for us (Spec 28 §4.2) — the value set on `x-nonce` by
  // `src/lib/supabase/middleware.ts` for this same request.
  const nonce = (await headers()).get(CSP_NONCE_HEADER) ?? undefined;

  return (
    <html
      lang={locale}
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <NextIntlClientProvider locale={locale} messages={messages}>
          <ThemeProvider
            attribute="class"
            defaultTheme="system"
            enableSystem
            disableTransitionOnChange
            nonce={nonce}
          >
            <TooltipProvider>{children}</TooltipProvider>
            <Toaster richColors position="top-right" />
          </ThemeProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
