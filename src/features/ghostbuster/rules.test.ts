import { describe, expect, it } from 'vitest';

import {
  GHOST_RULES,
  GHOST_RULE_CODES,
  clampScore,
  computeGhostScore,
  isGhostRuleCode,
  reasonFromCode,
  summarizeGhost,
} from './rules';

describe('GHOST_RULES registry', () => {
  it('has a definition for every code', () => {
    for (const code of GHOST_RULE_CODES) {
      expect(GHOST_RULES[code]).toBeDefined();
      expect(GHOST_RULES[code].code).toBe(code);
      expect(GHOST_RULES[code].weight).toBeGreaterThan(0);
    }
  });
});

describe('clampScore', () => {
  it('clamps below 0 to 0', () => {
    expect(clampScore(-10)).toBe(0);
  });
  it('clamps above 100 to 100', () => {
    expect(clampScore(150)).toBe(100);
  });
  it('rounds to the nearest integer', () => {
    expect(clampScore(42.6)).toBe(43);
  });
  it('treats NaN as 0', () => {
    expect(clampScore(Number.NaN)).toBe(0);
  });
});

describe('computeGhostScore', () => {
  it('sums reason weights', () => {
    expect(computeGhostScore([{ weight: 20 }, { weight: 25 }])).toBe(45);
  });
  it('clamps the sum to 100', () => {
    expect(computeGhostScore([{ weight: 80 }, { weight: 80 }])).toBe(100);
  });
  it('returns 0 for no reasons', () => {
    expect(computeGhostScore([])).toBe(0);
  });
});

describe('reasonFromCode', () => {
  it('uses registry defaults', () => {
    const reason = reasonFromCode('stale_posting');
    expect(reason).toEqual({
      code: 'stale_posting',
      label: GHOST_RULES.stale_posting.label,
      weight: GHOST_RULES.stale_posting.weight,
      severity: GHOST_RULES.stale_posting.severity,
    });
  });

  it('applies overrides', () => {
    const reason = reasonFromCode('stale_posting', { label: 'Posted 90 days ago', weight: 30 });
    expect(reason.label).toBe('Posted 90 days ago');
    expect(reason.weight).toBe(30);
    expect(reason.severity).toBe(GHOST_RULES.stale_posting.severity);
  });
});

describe('summarizeGhost', () => {
  it('produces a clear band for low scores', () => {
    const summary = summarizeGhost([reasonFromCode('no_salary_disclosed')]);
    expect(summary.score).toBe(8);
    expect(summary.band).toBe('clear');
  });

  it('produces a high_risk band for high scores', () => {
    const summary = summarizeGhost([
      reasonFromCode('reposted_frequently'),
      reasonFromCode('evergreen_language'),
      reasonFromCode('data_harvest_signals'),
    ]);
    expect(summary.score).toBe(67);
    expect(summary.band).toBe('high_risk');
    expect(summary.reasons).toHaveLength(3);
  });
});

describe('isGhostRuleCode', () => {
  it('accepts every registered code', () => {
    for (const code of GHOST_RULE_CODES) {
      expect(isGhostRuleCode(code)).toBe(true);
    }
  });

  it('rejects a code this build does not know', () => {
    // Rows persist their English label, so an older or newer deployment can hand
    // us a code we have no translation for; the UI falls back to that label.
    expect(isGhostRuleCode('invented_by_a_future_release')).toBe(false);
    expect(isGhostRuleCode('')).toBe(false);
  });
});
