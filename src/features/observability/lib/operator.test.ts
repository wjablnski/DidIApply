import { describe, expect, it } from 'vitest';

import { isOperator, parseAdminEmails } from './operator';

describe('parseAdminEmails', () => {
  it('splits, trims and lowercases a comma-separated allowlist', () => {
    expect(parseAdminEmails('  Alice@Example.com , bob@ops.io ')).toEqual([
      'alice@example.com',
      'bob@ops.io',
    ]);
  });

  it('drops empty entries from stray commas', () => {
    expect(parseAdminEmails('a@x.io,,b@x.io,')).toEqual(['a@x.io', 'b@x.io']);
  });

  it('returns [] for null / undefined / empty string', () => {
    expect(parseAdminEmails(null)).toEqual([]);
    expect(parseAdminEmails(undefined)).toEqual([]);
    expect(parseAdminEmails('')).toEqual([]);
  });
});

describe('isOperator', () => {
  const allowlist = 'ops@didiapply.com, second@didiapply.com';

  it('admits a listed email, case- and space-insensitively', () => {
    expect(isOperator('ops@didiapply.com', allowlist)).toBe(true);
    expect(isOperator('OPS@DidIApply.com', allowlist)).toBe(true);
    expect(isOperator('  ops@didiapply.com  ', allowlist)).toBe(true);
    expect(isOperator('second@didiapply.com', allowlist)).toBe(true);
  });

  it('rejects an unlisted email', () => {
    expect(isOperator('random@user.com', allowlist)).toBe(false);
  });

  it('fails closed on an empty or absent allowlist — admits no one (Spec 20 §6, §9)', () => {
    expect(isOperator('ops@didiapply.com', '')).toBe(false);
    expect(isOperator('ops@didiapply.com', null)).toBe(false);
    expect(isOperator('ops@didiapply.com', undefined)).toBe(false);
    expect(isOperator('ops@didiapply.com', '   ')).toBe(false);
  });

  it('rejects an absent email even against a populated allowlist', () => {
    expect(isOperator(null, allowlist)).toBe(false);
    expect(isOperator(undefined, allowlist)).toBe(false);
    expect(isOperator('', allowlist)).toBe(false);
  });
});
