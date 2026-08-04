import { describe, expect, it } from 'vitest';

import { resolveDisplayName } from './display-name';

describe('resolveDisplayName', () => {
  it('prefers Google\'s full_name', () => {
    const name = resolveDisplayName(
      { full_name: 'Ada Lovelace', name: 'Ada', email: 'ada@example.com' },
      'ada@example.com',
    );
    expect(name).toBe('Ada Lovelace');
  });

  it('falls back to name when full_name is absent', () => {
    const name = resolveDisplayName({ name: 'Grace Hopper' }, 'grace@example.com');
    expect(name).toBe('Grace Hopper');
  });

  it('falls back to user_name when GitHub reports a null name', () => {
    const name = resolveDisplayName({ name: null, user_name: 'octocat' }, 'octocat@example.com');
    expect(name).toBe('octocat');
  });

  it('resolves a Facebook-shaped identity from its name field', () => {
    const name = resolveDisplayName({ name: 'Mark Z' }, 'mark@example.com');
    expect(name).toBe('Mark Z');
  });

  it('falls back to the email local part when metadata carries no name at all', () => {
    const name = resolveDisplayName({}, 'first.last@example.com');
    expect(name).toBe('first.last');
  });

  it('falls back to the email local part when metadata is null', () => {
    const name = resolveDisplayName(null, 'someone@example.com');
    expect(name).toBe('someone');
  });

  it('ignores a whitespace-only name and falls back', () => {
    const name = resolveDisplayName({ full_name: '   ', name: '' }, 'user@example.com');
    expect(name).toBe('user');
  });

  it('returns the full email if it somehow has no local part', () => {
    const name = resolveDisplayName({}, '@example.com');
    expect(name).toBe('@example.com');
  });
});
