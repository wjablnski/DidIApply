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
  {
    // Indeed labels its off-site apply control "Aplikacja w witrynie firmy" — a
    // noun phrase that matches none of the apply vocabulary below, and would not
    // be worth widening the vocabulary for ("aplikacja" alone appears in plenty
    // of posting prose). Verified on all three sampled postings; the button is a
    // `<button>` carrying an `href` attribute, so both shapes are listed.
    matches: (host) => host === 'indeed.com' || host.endsWith('.indeed.com'),
    selectors: ['#applyButtonLinkContainer button', '#applyButtonLinkContainer a[href]'],
  },
  {
    matches: (host) => host === 'linkedin.com' || host.endsWith('.linkedin.com'),
    selectors: [
      '.jobs-apply-button',
      'button[class*="jobs-apply-button" i]',
      '[data-live-test-job-apply-button]',
    ],
  },
];

/** Elements that can plausibly be an apply control. */
export const CANDIDATE_SELECTOR =
  'button, a[href], [role="button"], input[type="submit"], input[type="button"]';

/**
 * Text that identifies an apply / submit-application control, Polish + English.
 * Kept deliberately narrow so it doesn't match unrelated "submit"/"send" buttons.
 */
const APPLY_TEXT =
  /(aplikuj|aplikow|z[łl][oó][zż]\s+aplikacj|wy[śs]lij\s+(zg[łl]oszenie|aplikacj)|\bapply\b|easy\s+apply|quick\s+apply|submit\s+application)/i;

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

/**
 * Longest plausible apply-button label ("Aplikuj przez LinkedIn" is 22 chars).
 * Anything longer is body copy from a container, not a control's label.
 */
const MAX_LABEL_LENGTH = 60;

/** The accessible label of a candidate element (aria-label > input value > text). */
function labelOf(el: Element): string {
  const aria = el.getAttribute('aria-label');
  if (aria) return aria;
  if (el instanceof HTMLInputElement) return el.value ?? '';
  return el.textContent ?? '';
}

/**
 * A control that wraps other controls is a container, not a button. Job boards
 * render result cards as one big link/button containing the title link *and* an
 * "Easy Apply" badge — matching apply text against such a card's `textContent`
 * would treat merely opening a posting as an apply click.
 */
function wrapsOtherControls(el: Element): boolean {
  return el.querySelector(CANDIDATE_SELECTOR) !== null;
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

/**
 * True when `el` itself is an apply control for `host`. A site selector is
 * conclusive; otherwise the element must look like an actual control — not a
 * card wrapping one, and not carrying a paragraph of text — before its label is
 * matched against the apply vocabulary.
 */
export function isApplyControl(el: Element, host: string): boolean {
  for (const selector of applySelectorsForHost(host)) {
    if (el.matches(selector)) return true;
  }
  if (wrapsOtherControls(el)) return false;
  const label = labelOf(el).replace(/\s+/g, ' ').trim();
  if (label.length > MAX_LABEL_LENGTH) return false;
  return isApplyText(label);
}

/**
 * Walk up from a clicked node to the apply control that contains it, if any.
 *
 * Auto-capture uses event delegation rather than binding to a single element:
 * job boards are SPAs that re-render (replacing any bound node), often render the
 * button late, and frequently show several apply buttons (sticky bar + inline).
 * Delegation is immune to all three.
 */
export function findApplyAncestor(start: Element, host: string): Element | null {
  let el: Element | null = start.closest(CANDIDATE_SELECTOR);
  while (el) {
    if (isApplyControl(el, host)) return el;
    el = el.parentElement?.closest(CANDIDATE_SELECTOR) ?? null;
  }
  return null;
}
