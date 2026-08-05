import { describe, expect, it } from 'vitest';
import { lookupEmployerStats } from './employer-lookup';

describe('lookupEmployerStats', () => {
  it('returns the loader result on success', async () => {
    const stats = { decided: 10, unanswered: 7, users: 4 };
    await expect(lookupEmployerStats(async () => stats)).resolves.toEqual(stats);
  });

  it('returns null when the gate withheld the row (loader resolves null)', async () => {
    await expect(lookupEmployerStats(async () => null)).resolves.toBeNull();
  });

  it('swallows a thrown error and returns null, never rejecting', async () => {
    await expect(
      lookupEmployerStats(async () => {
        throw new Error('rpc failed');
      }),
    ).resolves.toBeNull();
  });

  it('swallows a rejected promise and returns null', async () => {
    await expect(lookupEmployerStats(() => Promise.reject(new Error('network')))).resolves.toBeNull();
  });
});
