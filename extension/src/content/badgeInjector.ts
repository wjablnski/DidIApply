/**
 * Ghost overlay injection (Spec 03 §7). Builds a Shadow-DOM host next to the
 * job title so our styles/markup are isolated and identifiable for removal.
 * DOM-touching but pure w.r.t. chrome; unit-tested in jsdom.
 */

import type { GhostReason } from '@/types/job';
import { buildAriaLabel, OVERLAY_MARKER, overlayShadowCss } from './styles';

/** Inject a Shadow-DOM ghost badge after `target`, returning the host node. */
export function injectOverlay(
  doc: Document,
  target: Element,
  score: number,
  reasons: GhostReason[],
): Element {
  const host = doc.createElement('span');
  host.setAttribute(OVERLAY_MARKER, '');
  host.setAttribute('role', 'button');
  host.setAttribute('tabindex', '0');
  host.setAttribute('aria-label', buildAriaLabel(score, reasons));

  const shadow = host.attachShadow({ mode: 'open' });
  const style = doc.createElement('style');
  style.textContent = overlayShadowCss();
  const badge = doc.createElement('span');
  badge.className = 'badge';
  badge.textContent = `👻 ${score}`;
  shadow.append(style, badge);

  target.insertAdjacentElement('afterend', host);
  return host;
}

/** Remove every overlay host on the page (used as a safety net alongside the registry). */
export function removeAllOverlays(doc: Document): void {
  doc.querySelectorAll(`[${OVERLAY_MARKER}]`).forEach((node) => node.remove());
}
