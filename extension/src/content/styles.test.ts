import { describe, expect, it } from 'vitest';

import type { GhostReason } from '@/types/job';
import { buildAriaLabel, OVERLAY_MARKER, overlayShadowCss, shouldInject } from './styles';

const reason = (label: string): GhostReason => ({ code: label, label, weight: 10, severity: 'low' });

describe('shouldInject', () => {
  it('injects only for high_risk with the toggle on', () => {
    expect(shouldInject('high_risk', true)).toBe(true);
    expect(shouldInject('high_risk', false)).toBe(false);
    expect(shouldInject('caution', true)).toBe(false);
    expect(shouldInject('clear', true)).toBe(false);
  });
});

describe('buildAriaLabel', () => {
  it('includes the score and up to two reason labels', () => {
    expect(buildAriaLabel(85, [reason('Reposted'), reason('Evergreen'), reason('Vague')])).toBe(
      'DidIApply · 85/100 — Reposted; Evergreen',
    );
  });

  it('omits the reason suffix when there are none', () => {
    expect(buildAriaLabel(70, [])).toBe('DidIApply · 70/100');
  });
});

describe('overlayShadowCss', () => {
  it('returns scoped styles for the badge', () => {
    const css = overlayShadowCss();
    expect(css).toContain(':host');
    expect(css).toContain('.badge');
  });
});

describe('OVERLAY_MARKER', () => {
  it('is a stable data attribute', () => {
    expect(OVERLAY_MARKER).toBe('data-didiapply-overlay');
  });
});
