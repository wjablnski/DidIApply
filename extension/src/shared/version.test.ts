import { describe, expect, it } from 'vitest';

import { EXTENSION_VERSION } from './version';

describe('EXTENSION_VERSION', () => {
  it('is dot-separated integers only, as the Chrome manifest requires', () => {
    // Chrome rejects a manifest whose version carries a pre-release tag
    // (`1.0.0-beta`) or non-integer parts, and the store enforces monotonicity
    // on this string alone (Spec 21 §2). Guard the format at the source so a bad
    // bump fails a test here rather than a submission later.
    expect(EXTENSION_VERSION).toMatch(/^\d+(\.\d+){0,3}$/);
    for (const part of EXTENSION_VERSION.split('.')) {
      expect(Number(part)).toBeLessThanOrEqual(65535); // Chrome's per-part ceiling
    }
  });

  it('is pinned at the first published version (Spec 21 §5)', () => {
    // 1.0.0 is the one number that cannot be renumbered once the store has it.
    // If this ever changes it is a deliberate release bump, not a typo.
    expect(EXTENSION_VERSION).toBe('1.0.0');
  });
});
