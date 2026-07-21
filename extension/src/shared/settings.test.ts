import { describe, expect, it } from 'vitest';

import { DEFAULT_SETTINGS, mergeSettings } from './settings';

describe('mergeSettings', () => {
  it('returns defaults for non-object input', () => {
    expect(mergeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(mergeSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(mergeSettings('nope')).toEqual(DEFAULT_SETTINGS);
  });

  it('keeps valid boolean fields and fills the rest with defaults', () => {
    expect(mergeSettings({ showGhostIndicators: false })).toEqual({
      showGhostIndicators: false,
      autoScan: true,
      autoCapture: true,
    });
    expect(mergeSettings({ autoScan: false })).toEqual({
      showGhostIndicators: true,
      autoScan: false,
      autoCapture: true,
    });
    expect(mergeSettings({ autoCapture: false })).toEqual({
      showGhostIndicators: true,
      autoScan: true,
      autoCapture: false,
    });
  });

  it('ignores non-boolean field values', () => {
    expect(mergeSettings({ showGhostIndicators: 'yes', autoScan: 1, autoCapture: 'no' })).toEqual(
      DEFAULT_SETTINGS,
    );
  });

  it('returns a fresh object (no shared reference with defaults)', () => {
    expect(mergeSettings(null)).not.toBe(DEFAULT_SETTINGS);
  });
});
