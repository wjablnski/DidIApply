import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

/**
 * The accessibility gate's shared vocabulary (Spec 22 §4.4).
 *
 * Extracted from `a11y.spec.ts` when the extension popup joined the gate. Two
 * lists of WCAG tags drift, and the day they do one surface is quietly held to a
 * lower standard than the other — which is the same class of invisible hole this
 * whole phase exists to close. One constant, one summariser, both suites.
 */

/** WCAG 2.1 A + AA — the level the project commits to (Spec 04 §8). */
export const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

export async function analyze(page: Page) {
  return new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
}

type Violations = Awaited<ReturnType<typeof analyze>>['violations'];

/**
 * One readable line per violation. Asserting on these strings (rather than the
 * raw axe objects) keeps a failure diff to the rule, the element and the fix,
 * instead of hundreds of lines of nested result JSON.
 */
export function summarize(violations: Violations): string[] {
  return violations.flatMap((v) =>
    v.nodes.map(
      (node) =>
        `${v.id} [${v.impact}] ${node.target.join(' ')}\n    ${node.html.slice(0, 200)}\n    ${node.failureSummary?.replace(/\n/g, ' ')}`,
    ),
  );
}
