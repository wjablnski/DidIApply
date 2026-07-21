import { describe, expect, it } from 'vitest';

import { POLICIES, subjectForEmail, subjectForIp, subjectForUser } from './policies';

describe('POLICIES', () => {
  it('gives every policy a stable name, a positive limit and a positive window', () => {
    for (const policy of Object.values(POLICIES)) {
      expect(policy.name).toMatch(/^[a-z][a-z0-9_]*$/);
      expect(policy.limit).toBeGreaterThan(0);
      expect(policy.windowSeconds).toBeGreaterThan(0);
    }
  });

  it('keeps bucket names unique — they are database keys', () => {
    const names = Object.values(POLICIES).map((p) => p.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it('limits the auth surface harder than the parse surface (Spec 09 §5)', () => {
    // Sign-in is the surface worth attacking; parsing is the surface used in bulk.
    expect(POLICIES.authIp.limit).toBeLessThan(POLICIES.parseJobIp.limit);
    expect(POLICIES.authEmail.limit).toBeLessThan(POLICIES.authIp.limit);
    expect(POLICIES.authEmail.windowSeconds).toBeGreaterThan(POLICIES.authIp.windowSeconds);
  });

  it('lets the IP bucket absorb more than one account can spend', () => {
    // Several people behind one NAT must not throttle each other before the
    // per-account ceiling has done its job.
    expect(POLICIES.parseJobIp.limit).toBeGreaterThan(POLICIES.parseJobUser.limit);
  });
});

describe('subjectForIp', () => {
  it('namespaces the address', () => {
    expect(subjectForIp('203.0.113.7')).toBe('ip:203.0.113.7');
  });

  it('pools missing IPs under a shared subject rather than exempting them', () => {
    // "no header ⇒ no limit" is exactly the hole an attacker would arrange.
    expect(subjectForIp(null)).toBe('ip:unknown');
    expect(subjectForIp(undefined)).toBe('ip:unknown');
    expect(subjectForIp('   ')).toBe('ip:unknown');
  });
});

describe('subjectForUser', () => {
  it('namespaces the user id', () => {
    expect(subjectForUser('4f1c…')).toBe('user:4f1c…');
  });

  it('cannot collide with an IP subject', () => {
    expect(subjectForUser('203.0.113.7')).not.toBe(subjectForIp('203.0.113.7'));
  });
});

describe('subjectForEmail', () => {
  it('never stores the address in plaintext', () => {
    const subject = subjectForEmail('victim@example.com');
    expect(subject).not.toContain('victim');
    expect(subject).not.toContain('example.com');
    expect(subject).toMatch(/^email:[0-9a-f]{64}$/);
  });

  it('is stable, and case- and whitespace-insensitive', () => {
    const canonical = subjectForEmail('user@example.com');
    expect(subjectForEmail('USER@Example.COM')).toBe(canonical);
    expect(subjectForEmail('  user@example.com  ')).toBe(canonical);
  });

  it('separates different addresses', () => {
    expect(subjectForEmail('a@example.com')).not.toBe(subjectForEmail('b@example.com'));
  });
});
