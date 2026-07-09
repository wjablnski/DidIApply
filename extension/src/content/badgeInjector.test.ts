import { describe, expect, it } from 'vitest';

import type { GhostReason } from '@/types/job';
import { injectOverlay, removeAllOverlays } from './badgeInjector';
import { OVERLAY_MARKER } from './styles';

const reasons: GhostReason[] = [{ code: 'reposted', label: 'Reposted', weight: 25, severity: 'high' }];

function freshDoc(): Document {
  const doc = document.implementation.createHTMLDocument('test');
  doc.body.innerHTML = '<h1 id="title">Engineer</h1>';
  return doc;
}

describe('injectOverlay', () => {
  it('inserts a Shadow-DOM host after the title with an accessible label', () => {
    const doc = freshDoc();
    const title = doc.getElementById('title')!;
    const host = injectOverlay(doc, title, 88, reasons);

    expect(host.hasAttribute(OVERLAY_MARKER)).toBe(true);
    expect(host.getAttribute('aria-label')).toContain('88/100');
    expect(host.getAttribute('role')).toBe('button');
    expect(title.nextElementSibling).toBe(host);
    expect(host.shadowRoot?.querySelector('.badge')?.textContent).toContain('88');
  });
});

describe('removeAllOverlays', () => {
  it('removes every injected overlay host from the document', () => {
    const doc = freshDoc();
    const title = doc.getElementById('title')!;
    injectOverlay(doc, title, 88, reasons);
    injectOverlay(doc, title, 91, reasons);
    expect(doc.querySelectorAll(`[${OVERLAY_MARKER}]`)).toHaveLength(2);

    removeAllOverlays(doc);
    expect(doc.querySelectorAll(`[${OVERLAY_MARKER}]`)).toHaveLength(0);
  });
});
