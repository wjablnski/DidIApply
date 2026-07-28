import { analyze, summarize } from '../axe';
import { EXTENSION_VERSION } from '../../extension/src/shared/version';
import { expect, test } from './fixtures';

/**
 * The extension actually loads, and its popup is usable (Spec 22 §4.3, 1–3).
 *
 * The popup is 100% shadcn/ui over the shared token file, and until now it was
 * the **only** surface the axe gate never audited — Spec 05 §6 audits three web
 * routes in both themes and stopped at the browser boundary. So a contrast or
 * labelling regression in the popup shipped with nothing objecting, on the
 * surface a user opens more often than the dashboard.
 *
 * These three tests are the ones that fail when the *build* is wrong rather than
 * the logic: a manifest Chrome rejects, a bundle the MV3 CSP refuses to execute,
 * a popup that renders but cannot be read. None of them is reachable from a unit
 * test, and all three are silent until someone installs the thing.
 */

/** Polish is the product default, and the popup's locale is no exception. */
const SIGN_IN_PROMPT = 'Zaloguj się, aby zapisywać oferty i widzieć ryzyko ghostingu.';

test('the built extension registers its worker and reports its own version', async ({
  serviceWorker,
  extensionId,
}) => {
  // The id the fixture derived from the worker URL is the id the runtime agrees
  // with — the whole harness hangs off that reading being right.
  expect(await serviceWorker.evaluate(() => chrome.runtime.id)).toBe(extensionId);

  // Fetched from the extension origin rather than read off disk: this is the
  // manifest Chrome parsed and accepted, not the one @crxjs meant to write.
  const manifest = await serviceWorker.evaluate(async () => {
    const response = await fetch(chrome.runtime.getURL('manifest.json'));
    return (await response.json()) as { manifest_version: number; version: string };
  });

  expect(manifest.manifest_version).toBe(3);
  // Spec 21 §2: the extension versions itself. A regression to `pkg.version`
  // would read `0.1.0` here — and a *lowered* version is the one mistake the
  // Chrome Web Store rejects outright.
  expect(manifest.version).toBe(EXTENSION_VERSION);
});

test('the popup renders its signed-out state under the real MV3 CSP', async ({ page, popupUrl }) => {
  // `script-src 'self'` is enforced only in a real extension origin, so a bundle
  // that inlines a script or evals passes every other check in the repo and
  // fails here. A CSP refusal surfaces as a console error, an uncaught error, or
  // simply nothing rendering — all three are covered below.
  const uncaught: string[] = [];
  const refusals: string[] = [];
  page.on('pageerror', (error) => uncaught.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' && /content security policy|refused to /i.test(message.text())) {
      refusals.push(message.text());
    }
  });

  await page.goto(popupUrl);

  // Signed out is the honest end state here: the harness has no Supabase session
  // and never fabricates one (§4.4). It is also the branch that proves the whole
  // round trip — the popup asked the worker, the worker asked the API, the answer
  // came back and changed what is on screen.
  await expect(page.getByText(SIGN_IN_PROMPT)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Zaloguj się' })).toBeVisible();
  await expect(page.getByText(`v${EXTENSION_VERSION}`)).toBeVisible();

  expect(refusals).toEqual([]);
  expect(uncaught).toEqual([]);
});

/**
 * The popup joins the a11y gate, at the same conformance level as the web pages
 * — that is what `../axe` is for, so the two lists cannot drift apart.
 */
for (const theme of ['light', 'dark'] as const) {
  test.describe(`popup a11y — ${theme}`, () => {
    test.use({ colorScheme: theme });

    test(`the popup has no WCAG 2.1 A/AA violations in ${theme} mode`, async ({
      page,
      popupUrl,
    }) => {
      // Audit it at popup size. A contrast failure is theme-dependent, but a
      // target-size or reflow failure is width-dependent, and 1280px wide is a
      // width no user ever sees this surface at.
      await page.setViewportSize({ width: 400, height: 600 });
      await page.goto(popupUrl);
      await expect(page.getByText(SIGN_IN_PROMPT)).toBeVisible();

      // Without this, a broken theme switch would quietly audit light twice and
      // report "both themes pass".
      const isDark = await page.evaluate(() =>
        document.documentElement.classList.contains('dark'),
      );
      expect(isDark, `the popup did not apply the ${theme} theme`).toBe(theme === 'dark');

      const results = await analyze(page);
      expect(summarize(results.violations)).toEqual([]);
    });
  });
}
