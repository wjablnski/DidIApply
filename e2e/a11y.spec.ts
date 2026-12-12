import { expect, test } from '@playwright/test';

import { analyze, summarize } from './axe';

/**
 * Accessibility gate (Spec 05 §6) — the Phase 6 "a11y + dark/light QA" item as a
 * CI check rather than a one-off manual sweep.
 *
 * Every public surface is audited in **both themes**, because half our colour
 * decisions are theme-scoped: contrast regressions hide in whichever theme the
 * author was not looking at. `colorScheme` drives `prefers-color-scheme`, which
 * is what next-themes resolves in its default `system` mode.
 *
 * Every context also runs with **reduced motion**. That is not a convenience to
 * stop flaky sampling mid-animation — it is the contract from Spec 08 §5a: with
 * reduced motion every element must already sit in its final state. Auditing
 * under it therefore proves both that the page is accessible *and* that the
 * reduced-motion path leaves nothing stuck at `opacity: 0`.
 *
 * The real `/dashboard` needs a Supabase session and is unreachable here, so the
 * board, cards, dialog and analytics are audited through `/preview` — the same
 * components over mock data, exposed to the test server by the **server-only**
 * `ENABLE_PREVIEW=1` and a 404 everywhere else (see `src/app/preview/page.tsx`).
 * That route is therefore **test infrastructure, not a demo**: when the board's
 * UI changes, its mock data and layout must be updated in step, or this gate goes
 * on passing against a page the product no longer resembles.
 */

/**
 * `WCAG_TAGS`, `analyze` and `summarize` live in `./axe` — the extension popup
 * audit (Spec 22 §4.3) shares them, so the two surfaces cannot drift onto
 * different conformance levels (§4.4).
 */

const SURFACES = [
  { name: 'landing', path: '/', ready: 'heading' },
  { name: 'login', path: '/login', ready: 'form' },
  { name: 'board + analytics (preview)', path: '/preview', ready: 'board' },
  // The first screen of the product, and the one screen nothing audited before
  // Phase 28: `/preview` always renders fixtures, so the empty board reaches the
  // gate only through `?rows=0` (Spec 26 §3.5).
  { name: 'empty board (preview)', path: '/preview?rows=0', ready: 'board' },
  // Recovery is reached by people who are already locked out and frustrated; it
  // is the worst surface on which to also be inaccessible (Spec 12).
  { name: 'password reset request', path: '/reset-password', ready: 'form' },
  { name: 'password reset confirm', path: '/reset-password/confirm', ready: 'password-form' },
  // The failure screen nobody chooses to visit (Spec 28) — reached via a path
  // that can never resolve, so it always renders `not-found.tsx`. `CardTitle`
  // is a plain styled `<div>` (Spec 07: shadcn primitives stay pristine), not
  // a heading, so this waits on the title text rather than a heading role.
  { name: 'not found', path: '/this-page-does-not-exist', ready: 'not-found' },
] as const;

const THEMES = ['light', 'dark'] as const;

for (const surface of SURFACES) {
  for (const theme of THEMES) {
    test(`${surface.name} has no WCAG A/AA violations — ${theme}`, async ({ browser }) => {
      const context = await browser.newContext({ colorScheme: theme, reducedMotion: 'reduce' });
      const page = await context.newPage();
      await page.goto(surface.path);

      // Wait for real content: auditing a skeleton passes trivially.
      if (surface.ready === 'form') {
        await expect(page.getByLabel('E-mail')).toBeVisible();
      } else if (surface.ready === 'password-form') {
        // The recovery confirm page has no email field — it is reached from a
        // link that already identified the account.
        await expect(page.getByLabel(/Nowe hasło|New password/)).toBeVisible();
      } else if (surface.ready === 'board') {
        await expect(page.getByText('preview · mock data')).toBeVisible();
      } else if (surface.ready === 'not-found') {
        await expect(page.getByText(/Nie znaleziono strony|Page not found/)).toBeVisible();
      } else {
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      }

      const results = await analyze(page);
      expect(summarize(results.violations)).toEqual([]);
      await context.close();
    });
  }
}

/**
 * The narrow board (Spec 29): below `sm` the board becomes one lane at a time,
 * a layout the desktop-viewport audits above never render. A phone-sized
 * viewport is the only way to reach the lane selector, the single column and
 * every surface that reflows at 390px (header, momentum cards, funnel/shape
 * bars) — audited in both themes, same as every other surface.
 */
const MOBILE_VIEWPORT = { width: 390, height: 844 };

for (const theme of THEMES) {
  test(`board + analytics (preview) has no WCAG A/AA violations — mobile ${theme}`, async ({
    browser,
  }) => {
    const context = await browser.newContext({
      colorScheme: theme,
      reducedMotion: 'reduce',
      viewport: MOBILE_VIEWPORT,
    });
    const page = await context.newPage();
    await page.goto('/preview');
    await expect(page.getByText('preview · mock data')).toBeVisible();

    const results = await analyze(page);
    expect(summarize(results.violations)).toEqual([]);
    await context.close();
  });
}

test('the job detail dialog is accessible once opened', async ({ browser }) => {
  // Dialogs are a classic a11y gap (focus trap, labelling) and only exist after
  // an interaction, so the static page audits above can never reach this.
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto('/preview');
  await page
    .getByRole('button', { name: /Senior|Frontend|Developer/ })
    .first()
    .click();
  await expect(page.getByRole('dialog')).toBeVisible();

  const results = await analyze(page);
  expect(summarize(results.violations)).toEqual([]);
  await context.close();
});

/**
 * The period range picker (Spec 34 §2.2) is a shadcn calendar inside a popover:
 * like the dialogs, it only exists after a click, so the static audits never
 * see it. Audited in both themes because the calendar draws its own selected
 * and in-range day colours.
 */
for (const theme of THEMES) {
  test(`the period calendar is accessible once opened — ${theme}`, async ({ browser }) => {
    const context = await browser.newContext({ colorScheme: theme, reducedMotion: 'reduce' });
    await context.addCookies([
      { name: 'NEXT_LOCALE', value: 'en', url: 'http://localhost:3000' },
    ]);
    const page = await context.newPage();
    await page.goto('/preview');

    await page.getByRole('button', { name: /^Date range:/ }).click();
    await expect(page.getByText('Pick the first day')).toBeVisible();

    const results = await analyze(page);
    expect(summarize(results.violations)).toEqual([]);
    await context.close();
  });
}

/**
 * The add-job form (Spec 11) is eleven inputs behind a trigger, which is both the
 * densest labelling surface in the app and unreachable by the static audits above
 * — they only see the button. Its error state is audited too: `aria-describedby`
 * and `aria-invalid` only appear after a failed submit, so auditing the pristine
 * form would miss exactly the wiring most likely to be wrong.
 */
test('the add-job form is accessible, including its error state', async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  // The product is Polish-default, so a test naming English copy would silently
  // never find its target. Pin the locale rather than hardcoding one language's
  // strings by accident.
  await context.addCookies([
    { name: 'NEXT_LOCALE', value: 'en', url: 'http://localhost:3000' },
  ]);
  const page = await context.newPage();
  await page.goto('/preview');

  await page.getByRole('button', { name: 'Add job' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  // Open the disclosure so the optional fields are audited too, not just the
  // three that render collapsed.
  await page.getByText('More details (optional)').click();
  expect(summarize((await analyze(page)).violations)).toEqual([]);

  // Now the failure path: submit empty so every error binding is live.
  await page.getByRole('button', { name: 'Add to board' }).click();
  await expect(page.getByText('Enter the job title.')).toBeVisible();
  expect(summarize((await analyze(page)).violations)).toEqual([]);

  await context.close();
});

/**
 * Reduced motion must leave the page fully readable, including the sections that
 * animate in on scroll. Without this, a `whileInView` reveal that never fires is
 * indistinguishable from working code — the content is in the DOM, just at zero
 * opacity, for exactly the users who opted out of motion.
 */
test('reduced motion leaves every animated section visible', async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto('/');

  const animated = page.locator('[data-motion]');
  const count = await animated.count();
  expect(count).toBeGreaterThan(0);

  for (let i = 0; i < count; i++) {
    const opacity = await animated.nth(i).evaluate((el) => getComputedStyle(el).opacity);
    expect(opacity, `[data-motion] #${i} is transparent under reduced motion`).toBe('1');
  }

  await context.close();
});

/**
 * Response headers (Spec 28 §4) — the static ones from `next.config.ts` apply to
 * every route, and the nonce-carrying CSP is set per-request in
 * `src/lib/supabase/middleware.ts`. `csp.test.ts` unit-tests the string the CSP
 * is built from; this proves the header actually reaches a real response, on a
 * fresh nonce every time (an unchanging nonce would mean the header froze at
 * build time rather than being generated per request).
 */
test('every response carries the Spec 28 security headers', async ({ page }) => {
  const response = await page.goto('/');
  expect(response).not.toBeNull();
  const headers = response!.headers();

  expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['permissions-policy']).toContain('camera=()');

  const csp = headers['content-security-policy-report-only'];
  expect(csp).toBeTruthy();
  expect(csp).toContain(`frame-ancestors 'none'`);
  const nonceMatch = csp.match(/'nonce-([^']+)'/);
  expect(nonceMatch).not.toBeNull();

  const second = await page.goto('/');
  const secondNonce = second!
    .headers()
    ['content-security-policy-report-only'].match(/'nonce-([^']+)'/);
  expect(secondNonce![1]).not.toBe(nonceMatch![1]);
});
