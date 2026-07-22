import { describe, expect, it } from 'vitest';

import { RESET_OUTCOMES, resetResponseFor } from './reset-response';

/** The test this part of Spec 12 exists for. */
describe('resetResponseFor', () => {
  const MESSAGE = 'If an account exists for that address, we have sent a reset link.';

  it('returns an identical state for every outcome', () => {
    const responses = RESET_OUTCOMES.map((outcome) => resetResponseFor(outcome, MESSAGE));
    for (const response of responses) {
      expect(response).toEqual(responses[0]);
    }
  });

  it('never distinguishes a known address from an unknown one', () => {
    expect(resetResponseFor('sent', MESSAGE)).toEqual(resetResponseFor('unknown_address', MESSAGE));
  });

  it('never distinguishes a rate-limited call from a successful one', () => {
    // Otherwise the limiter itself becomes the account-existence oracle.
    expect(resetResponseFor('rate_limited', MESSAGE)).toEqual(resetResponseFor('sent', MESSAGE));
  });

  it('never distinguishes a transport failure from a successful send', () => {
    expect(resetResponseFor('transport_failed', MESSAGE)).toEqual(
      resetResponseFor('sent', MESSAGE),
    );
  });

  it('never carries a field error — that would be a signal too', () => {
    for (const outcome of RESET_OUTCOMES) {
      expect(resetResponseFor(outcome, MESSAGE).fieldErrors).toBeUndefined();
    }
  });
});
