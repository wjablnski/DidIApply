import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/**
 * Accessibility gate (Spec 05 §6) — the Phase 6 "a11y + dark/light QA" item as a
 * CI check rather than a one-off manual sweep.
 *
 * Every public surface is audited in **both themes**, because half our colour
 * decisions are theme-scoped: contrast regressions hide in whichever theme the
 * author was not looking at. `colorScheme` drives `prefers-color-scheme`, which
 * is what next-themes resolves in its default `system` mode.
 *
 * The real `/dashboard` needs a Supabase session and is unreachable here, so the
 * board, cards and analytics are audited through `/preview` (same components,
 * mock data) — see the note in `src/app/preview/page.tsx`.
 */

/** WCAG 2.1 A + AA — the level the project commits to (Spec 04 §8). */
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

async function analyze(page: Page) {
  return new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
}

/**
 * One readable line per violation. Asserting on these strings (rather than the
 * raw axe objects) keeps a failure diff to the rule, the element and the fix,
 * instead of hundreds of lines of nested result JSON.
 */
function summarize(violations: Awaited<ReturnType<typeof analyze>>['violations']): string[] {
  return violations.flatMap((v) =>
    v.nodes.map(
      (node) =>
        `${v.id} [${v.impact}] ${node.target.join(' ')}\n    ${node.html.slice(0, 200)}\n    ${node.failureSummary?.replace(/\n/g, ' ')}`,
    ),
  );
}

const SURFACES = [
  { name: 'landing', path: '/', ready: 'heading' },
  { name: 'login', path: '/login', ready: 'form' },
  { name: 'board + analytics (preview)', path: '/preview', ready: 'board' },
] as const;

const THEMES = ['light', 'dark'] as const;

for (const surface of SURFACES) {
  for (const theme of THEMES) {
    test(`${surface.name} has no WCAG A/AA violations — ${theme}`, async ({ browser }) => {
      const context = await browser.newContext({ colorScheme: theme });
      const page = await context.newPage();
      await page.goto(surface.path);

      // Wait for real content: auditing a skeleton passes trivially.
      if (surface.ready === 'form') {
        await expect(page.getByLabel('E-mail')).toBeVisible();
      } else if (surface.ready === 'board') {
        await expect(page.getByText('preview · mock data')).toBeVisible();
      } else {
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      }

      const results = await analyze(page);
      expect(summarize(results.violations)).toEqual([]);
      await context.close();
    });
  }
}

test('the job detail dialog is accessible once opened', async ({ page }) => {
  // Dialogs are a classic a11y gap (focus trap, labelling) and only exist after
  // an interaction, so the static page audits above can never reach this.
  await page.goto('/preview');
  await page.getByRole('button', { name: /Senior|Frontend|Developer/ }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();

  const results = await analyze(page);
  expect(summarize(results.violations)).toEqual([]);
});
