/**
 * Apply-control detection (Spec 03 §12) — pure DOM query helpers that locate the
 * primary "Apply" button/link on a job page, so auto-capture can save the posting
 * when the user clicks it. Strategy: known per-site selectors first, then a
 * language-aware text heuristic (Polish + English). No chrome/network access;
 * unit-tested in jsdom under the coverage gate.
 */

/** Per-host CSS selectors for the primary apply control (best-effort; verified against fixtures). */
const APPLY_SELECTORS: Array<{ matches: (host: string) => boolean; selectors: string[] }> = [
  {
    matches: (host) => host === 'justjoin.it' || host.endsWith('.justjoin.it'),
    selectors: [
      'a[href*="/apply"]',
      'button[data-test*="apply" i]',
      'a[data-test*="apply" i]',
      'button[data-testid*="apply" i]',
    ],
  },
  {
    matches: (host) => host === 'pracuj.pl' || host.endsWith('.pracuj.pl'),
    selectors: [
      '[data-test="button-apply"]',
      '[data-test="section-offer-apply"] a',
      'a[data-test*="apply" i]',
      'button[data-test*="apply" i]',
    ],
  },
];

/** Elements that can plausibly be an apply control. */
const CANDIDATE_SELECTOR = 'button, a[href], [role="button"], input[type="submit"], input[type="button"]';

/**
 * Text that identifies an apply / submit-application control, Polish + English.
 * Kept deliberately narrow so it doesn't match unrelated "submit"/"send" buttons.
 */
const APPLY_TEXT =
  /(aplikuj|aplikowa[cć]|z[łl][oó][zż]\s+aplikacj|wy[śs]lij\s+(zg[łl]oszenie|aplikacj)|\bapply\b|easy\s+apply|quick\s+apply|submit\s+application)/i;

/** True when a control's accessible text reads as an apply action. */
export function isApplyText(text: string | null | undefined): boolean {
  if (!text) return false;
  return APPLY_TEXT.test(text.replace(/\s+/g, ' ').trim());
}

/** Site-specific apply selectors for a hostname (empty when the site is unknown). */
export function applySelectorsForHost(host: string): string[] {
  const entry = APPLY_SELECTORS.find((e) => e.matches(host.toLowerCase()));
  return entry ? entry.selectors : [];
}

/** The accessible label of a candidate element (aria-label > input value > text). */
function labelOf(el: Element): string {
  const aria = el.getAttribute('aria-label');
  if (aria) return aria;
  if (el instanceof HTMLInputElement) return el.value ?? '';
  return el.textContent ?? '';
}

/**
 * Find the primary apply control for `host` within `root`. Tries the site's known
 * selectors first, then the first candidate whose accessible text matches the
 * apply-text heuristic. Returns null when the page exposes no apply control.
 */
export function findApplyControl(root: ParentNode, host: string): Element | null {
  for (const selector of applySelectorsForHost(host)) {
    const el = root.querySelector(selector);
    if (el) return el;
  }
  for (const el of Array.from(root.querySelectorAll(CANDIDATE_SELECTOR))) {
    if (isApplyText(labelOf(el))) return el;
  }
  return null;
}
