import { describe, expect, it } from 'vitest';

import { queueReason } from './queue-copy';

describe('queueReason', () => {
  it('says nothing when the queue is empty', () => {
    expect(queueReason({ pending: 0, blockedOnAuth: false })).toBeNull();
    // Not even when an error is still recorded — there is nothing waiting.
    expect(
      queueReason({ pending: 0, blockedOnAuth: true, lastError: { code: 'network_error', message: 'x' } }),
    ).toBeNull();
  });

  it('puts sign-in ahead of every other diagnosis', () => {
    expect(
      queueReason({ pending: 2, blockedOnAuth: true, lastError: { code: 'network_error', message: 'x' } }),
    ).toBe('auth');
  });

  it('maps a 401 code to the sign-in sentence even before the auth state catches up', () => {
    expect(
      queueReason({ pending: 1, blockedOnAuth: false, lastError: { code: 'unauthenticated', message: 'x' } }),
    ).toBe('auth');
  });

  it('distinguishes offline, rate-limited and server trouble', () => {
    expect(queueReason({ pending: 1, blockedOnAuth: false, lastError: { code: 'network_error', message: 'x' } })).toBe(
      'offline',
    );
    expect(queueReason({ pending: 1, blockedOnAuth: false, lastError: { code: 'rate_limited', message: 'x' } })).toBe(
      'rateLimited',
    );
    expect(queueReason({ pending: 1, blockedOnAuth: false, lastError: { code: 'internal_error', message: 'x' } })).toBe(
      'server',
    );
  });

  it('falls back to a generic line for an unrecorded or unknown code', () => {
    expect(queueReason({ pending: 1, blockedOnAuth: false })).toBe('unknown');
    expect(queueReason({ pending: 1, blockedOnAuth: false, lastError: { code: 'teapot', message: 'x' } })).toBe(
      'unknown',
    );
  });
});
