import { describe, expect, it } from 'vitest';
import { employerResponseReason } from './employer-response';

describe('employerResponseReason', () => {
  it('returns null when no stats are supplied', () => {
    expect(employerResponseReason(null)).toBeNull();
    expect(employerResponseReason(undefined)).toBeNull();
  });

  it('returns null when decided is zero (guards a malformed row)', () => {
    expect(employerResponseReason({ decided: 0, unanswered: 0, users: 0 })).toBeNull();
  });

  it('returns null below the 0.5 threshold', () => {
    expect(employerResponseReason({ decided: 10, unanswered: 4, users: 4 })).toBeNull();
  });

  it('returns the medium-tier reason at exactly 0.5', () => {
    const reason = employerResponseReason({ decided: 10, unanswered: 5, users: 4 });
    expect(reason).toEqual({
      code: 'employer_rarely_replies',
      label: 'Most applicants report no reply from this employer',
      weight: 12,
      severity: 'medium',
    });
  });

  it('stays medium-tier just below 0.7', () => {
    const reason = employerResponseReason({ decided: 10, unanswered: 6, users: 4 });
    expect(reason?.weight).toBe(12);
    expect(reason?.severity).toBe('medium');
  });

  it('escalates to the high tier at exactly 0.7', () => {
    const reason = employerResponseReason({ decided: 10, unanswered: 7, users: 4 });
    expect(reason).toEqual({
      code: 'employer_rarely_replies',
      label: 'Most applicants report no reply from this employer',
      weight: 20,
      severity: 'high',
    });
  });

  it('stays high tier above 0.7', () => {
    const reason = employerResponseReason({ decided: 10, unanswered: 10, users: 4 });
    expect(reason?.weight).toBe(20);
    expect(reason?.severity).toBe('high');
  });
});
