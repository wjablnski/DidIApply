import { describe, expect, it } from 'vitest';

import { emailConfirmationMatches } from './delete-confirm';

describe('emailConfirmationMatches', () => {
  it('matches the exact account email', () => {
    expect(emailConfirmationMatches('user@example.com', 'user@example.com')).toBe(true);
  });

  it('ignores case', () => {
    expect(emailConfirmationMatches('User@Example.COM', 'user@example.com')).toBe(true);
  });

  it('ignores surrounding whitespace from a copy-paste', () => {
    expect(emailConfirmationMatches('  user@example.com  ', 'user@example.com')).toBe(true);
  });

  it('rejects a different address', () => {
    expect(emailConfirmationMatches('other@example.com', 'user@example.com')).toBe(false);
  });

  it('rejects an empty confirmation, even against an empty account email', () => {
    expect(emailConfirmationMatches('', 'user@example.com')).toBe(false);
    expect(emailConfirmationMatches('   ', '')).toBe(false);
    expect(emailConfirmationMatches('', '')).toBe(false);
  });
});
