import { afterEach, describe, expect, it, vi } from 'vitest';

import { POLICIES, type RateLimitPolicy } from './policies';
import { enforce, enforceAll, type RateLimitDecision, type RateLimitStore } from './rate-limit';

const ALLOW: RateLimitDecision = { allowed: true, remaining: 9, retryAfter: 0 };
const DENY: RateLimitDecision = { allowed: false, remaining: 0, retryAfter: 43 };

/** An in-memory stand-in for the Postgres counter, so the rules are tested alone. */
function fakeStore(decisions: Record<string, RateLimitDecision> = {}): RateLimitStore {
  return vi.fn(async (policy: RateLimitPolicy, subject: string) => {
    return decisions[`${policy.name}|${subject}`] ?? ALLOW;
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('enforce', () => {
  it('passes the policy and subject through to the store', async () => {
    const store = fakeStore();
    await enforce(POLICIES.authIp, 'ip:203.0.113.7', store);
    expect(store).toHaveBeenCalledWith(POLICIES.authIp, 'ip:203.0.113.7');
  });

  it('returns the store decision when allowed', async () => {
    await expect(enforce(POLICIES.authIp, 'ip:1.2.3.4', fakeStore())).resolves.toEqual(ALLOW);
  });

  it('propagates a denial with its retryAfter', async () => {
    const store = fakeStore({ 'auth_ip|ip:1.2.3.4': DENY });
    await expect(enforce(POLICIES.authIp, 'ip:1.2.3.4', store)).resolves.toEqual(DENY);
  });

  it('fails OPEN when the store is unreachable', async () => {
    // A broken limiter must not lock every user out of their own board.
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const store: RateLimitStore = async () => {
      throw new Error('connection refused');
    };

    const decision = await enforce(POLICIES.authIp, 'ip:1.2.3.4', store);
    expect(decision.allowed).toBe(true);
    expect(decision.retryAfter).toBe(0);
  });

  it('logs the store failure rather than swallowing it silently', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const store: RateLimitStore = async () => {
      throw new Error('connection refused');
    };

    await enforce(POLICIES.authIp, 'ip:1.2.3.4', store);
    expect(warn).toHaveBeenCalledOnce();
    expect(String(warn.mock.calls[0][0])).toContain('auth_ip');
  });

  it('reports the fail-open with the policy name when the store is unreachable (Spec 20)', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const report = vi.fn();
    const store: RateLimitStore = async () => {
      throw new Error('connection refused');
    };

    await enforce(POLICIES.authIp, 'ip:1.2.3.4', store, report);
    expect(report).toHaveBeenCalledOnce();
    expect(report).toHaveBeenCalledWith('auth_ip');
  });

  it('does not report a fail-open on a normal allow or deny', async () => {
    const report = vi.fn();
    await enforce(POLICIES.authIp, 'ip:1.2.3.4', fakeStore(), report);
    await enforce(POLICIES.authIp, 'ip:1.2.3.4', fakeStore({ 'auth_ip|ip:1.2.3.4': DENY }), report);
    expect(report).not.toHaveBeenCalled();
  });
});

describe('enforceAll', () => {
  it('allows when every policy allows', async () => {
    const store = fakeStore();
    const decision = await enforceAll(
      [
        { policy: POLICIES.authIp, subject: 'ip:1.2.3.4' },
        { policy: POLICIES.authEmail, subject: 'email:abc' },
      ],
      store,
    );

    expect(decision.allowed).toBe(true);
    expect(store).toHaveBeenCalledTimes(2);
  });

  it('stops at the first denial instead of spending more round trips', async () => {
    const store = fakeStore({ 'auth_ip|ip:1.2.3.4': DENY });
    const decision = await enforceAll(
      [
        { policy: POLICIES.authIp, subject: 'ip:1.2.3.4' },
        { policy: POLICIES.authEmail, subject: 'email:abc' },
      ],
      store,
    );

    expect(decision).toEqual(DENY);
    expect(store).toHaveBeenCalledTimes(1);
  });

  it('denies when a later policy denies', async () => {
    const store = fakeStore({ 'auth_email|email:abc': DENY });
    const decision = await enforceAll(
      [
        { policy: POLICIES.authIp, subject: 'ip:1.2.3.4' },
        { policy: POLICIES.authEmail, subject: 'email:abc' },
      ],
      store,
    );

    expect(decision.allowed).toBe(false);
    expect(decision.retryAfter).toBe(43);
  });

  it('allows an empty check list', async () => {
    await expect(enforceAll([], fakeStore())).resolves.toMatchObject({ allowed: true });
  });

  it('threads the fail-open reporter to each policy it evaluates', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const report = vi.fn();
    const store: RateLimitStore = async () => {
      throw new Error('connection refused');
    };

    await enforceAll(
      [
        { policy: POLICIES.authIp, subject: 'ip:1.2.3.4' },
        { policy: POLICIES.authEmail, subject: 'email:abc' },
      ],
      store,
      report,
    );

    // Both fail open (the store throws for every subject), so both are reported.
    expect(report).toHaveBeenCalledTimes(2);
    expect(report).toHaveBeenCalledWith('auth_ip');
    expect(report).toHaveBeenCalledWith('auth_email');
  });
});
