/**
 * Ghost overlay presentation (Spec 03 §6, §7) — pure helpers: the inject
 * predicate, the Shadow-DOM stylesheet, and the accessible label. No DOM access
 * here (that's `badgeInjector.ts`); unit-tested under the coverage gate.
 */

import type { GhostBand, GhostReason } from '@/types/job';

/** Marker attribute on every injected host node, so `removeAll` can find them. */
export const OVERLAY_MARKER = 'data-didiapply-overlay';

/** Inject the overlay only for high-risk postings with the toggle on (Spec 03 §7). */
export function shouldInject(band: GhostBand, showGhostIndicators: boolean): boolean {
  return band === 'high_risk' && showGhostIndicators;
}

/** Accessible label built from the posting's own ghost reasons (data, not hardcoded copy). */
export function buildAriaLabel(score: number, reasons: GhostReason[]): string {
  const top = reasons.slice(0, 2).map((reason) => reason.label);
  const suffix = top.length > 0 ? ` — ${top.join('; ')}` : '';
  return `DidIApply · ${score}/100${suffix}`;
}

/** Scoped stylesheet for the Shadow DOM overlay (isolated from the host page). */
export function overlayShadowCss(): string {
  return `
    :host { all: initial; }
    .badge {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      margin-left: 6px;
      padding: 1px 8px;
      border-radius: 999px;
      font: 600 12px/1.5 system-ui, sans-serif;
      color: #fff;
      background: #dc2626;
      cursor: pointer;
      vertical-align: middle;
    }
  `;
}
