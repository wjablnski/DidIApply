import { describe, expect, it } from 'vitest';

import {
  DEFAULT_SETTINGS_TAB,
  SETTINGS_TABS,
  resolveSettingsTab,
} from './settings-tabs';

describe('resolveSettingsTab (Spec 19 §6.1)', () => {
  it('accepts every declared tab', () => {
    for (const tab of SETTINGS_TABS) {
      expect(resolveSettingsTab(tab)).toBe(tab);
    }
  });

  it('falls back to the first tab when the parameter is absent', () => {
    expect(resolveSettingsTab(undefined)).toBe(DEFAULT_SETTINGS_TAB);
    expect(DEFAULT_SETTINGS_TAB).toBe('preferences');
  });

  it('falls back rather than trusting an unknown value', () => {
    expect(resolveSettingsTab('billing')).toBe('preferences');
    expect(resolveSettingsTab('')).toBe('preferences');
    expect(resolveSettingsTab('<script>')).toBe('preferences');
  });

  it('takes the first entry of a repeated parameter', () => {
    expect(resolveSettingsTab(['account', 'data'])).toBe('account');
    expect(resolveSettingsTab([])).toBe('preferences');
  });

  it('never throws on a non-string value', () => {
    expect(resolveSettingsTab(null)).toBe('preferences');
    expect(resolveSettingsTab(42)).toBe('preferences');
    expect(resolveSettingsTab({ tab: 'account' })).toBe('preferences');
  });

  it('never lands a broken link on the irreversible tab', () => {
    // The delete panel is last on purpose — a fallback must not open it.
    expect(SETTINGS_TABS.at(-1)).toBe('account');
    expect(resolveSettingsTab('nonsense')).not.toBe('account');
  });
});
