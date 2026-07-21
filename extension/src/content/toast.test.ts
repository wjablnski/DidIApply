import { afterEach, describe, expect, it } from 'vitest';

import { injectToast, removeAllToasts, TOAST_MARKER, toastShadowCss } from './toast';

afterEach(() => {
  document.body.innerHTML = '';
});

describe('toastShadowCss', () => {
  it('isolates the host and positions the toast', () => {
    const css = toastShadowCss();
    expect(css).toContain(':host { all: initial; }');
    expect(css).toContain('position: fixed');
  });
});

describe('injectToast', () => {
  it('appends a marked shadow-DOM host carrying the text', () => {
    const host = injectToast(document, 'Saved to DidIApply');
    expect(host.hasAttribute(TOAST_MARKER)).toBe(true);
    expect(host.getAttribute('role')).toBe('status');
    expect(host.shadowRoot?.textContent).toContain('Saved to DidIApply');
    expect(document.querySelectorAll(`[${TOAST_MARKER}]`)).toHaveLength(1);
  });
});

describe('removeAllToasts', () => {
  it('removes every injected toast', () => {
    injectToast(document, 'one');
    injectToast(document, 'two');
    expect(document.querySelectorAll(`[${TOAST_MARKER}]`)).toHaveLength(2);
    removeAllToasts(document);
    expect(document.querySelectorAll(`[${TOAST_MARKER}]`)).toHaveLength(0);
  });
});
