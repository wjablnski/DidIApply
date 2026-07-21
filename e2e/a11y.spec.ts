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
 * Every context also runs with **reduced motion**. That is not a convenience to
 * stop flaky sampling mid-animation — it is the contract from Spec 08 §5a: with
 * reduced motion every element must already sit in its final state. Auditing
 * under it therefore proves both that the page is accessible *and* that the
 * reduced-motion path leaves nothing stuck at `opacity: 0`.
 *
 * **Coverage note:** the board, job cards and analytics are no longer audited
 * here. They used to be reachable through `/preview`, a mock-data route exposed
 * to the test server only; that route has been removed, and `/dashboard` needs a
 * real Supabase session that CI does not have. Contrast regressions on the board
 * are consequently *not* caught automatically — see Spec 05 §6.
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
