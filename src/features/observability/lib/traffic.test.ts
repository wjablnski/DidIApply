import { describe, expect, it } from 'vitest';

import { POLICIES } from '@/features/security/policies';
import {
  POLICY_LIMITS,
  summarizeTraffic,
  utcHour,
  type BucketLimits,
  type RateLimitHitRow,
} from './traffic';

const NOW = new Date('2026-07-29T12:30:00.000Z');
const HOUR_MS = 60 * 60 * 1000;

/** A row `hoursAgo` before `NOW`, on the hour unless nudged. */
function row(
  bucket: string,
  subject: string,
  hoursAgo: number,
  hits: number,
  offsetMs = 0,
): RateLimitHitRow {
  return {
    bucket,
    subject,
    window_start: new Date(
      Math.floor(NOW.getTime() / HOUR_MS) * HOUR_MS - hoursAgo * HOUR_MS + offsetMs,
    ).toISOString(),
    hits,
  };
}

const LIMITS: BucketLimits = {
  parse_job_ip: { limit: 60, windowSeconds: 60 },
  auth_ip: { limit: 20, windowSeconds: 300 },
};

describe('utcHour', () => {
  it('keys by the UTC hour', () => {
    expect(utcHour(Date.parse('2026-07-29T12:59:59.999Z'))).toBe('2026-07-29 12');
    expect(utcHour(Date.parse('2026-07-29T13:00:00.000Z'))).toBe('2026-07-29 13');
  });
});

describe('POLICY_LIMITS', () => {
  it('is derived from the live policies, so a limit cannot drift', () => {
    expect(POLICY_LIMITS[POLICIES.parseJobIp.name]).toEqual({
      limit: POLICIES.parseJobIp.limit,
      windowSeconds: POLICIES.parseJobIp.windowSeconds,
    });
    expect(Object.keys(POLICY_LIMITS)).toHaveLength(Object.keys(POLICIES).length);
  });
});

describe('summarizeTraffic', () => {
  it('sums hits per bucket and counts distinct callers separately', () => {
    const rows = [
      row('parse_job_ip', 'ip:1.1.1.1', 1, 40),
      row('parse_job_ip', 'ip:1.1.1.1', 2, 10),
      row('parse_job_ip', 'ip:2.2.2.2', 2, 5),
      row('auth_ip', 'ip:3.3.3.3', 0, 3),
    ];

    const summary = summarizeTraffic(rows, { now: NOW, limits: LIMITS });

    expect(summary.totalRequests).toBe(58);
    expect(summary.buckets.map((b) => b.bucket)).toEqual(['parse_job_ip', 'auth_ip']);

    const parse = summary.buckets[0];
    expect(parse.requests).toBe(55);
    // Three rows, two callers — the pair that makes the total mean something.
    expect(parse.distinctSubjects).toBe(2);
    expect(parse.limit).toBe(60);
    expect(parse.windowSeconds).toBe(60);
  });

  it('never carries a subject into its output', () => {
    const summary = summarizeTraffic(
      [row('parse_job_ip', 'ip:198.51.100.7', 0, 1), row('auth_ip', 'email:deadbeef', 0, 1)],
      { now: NOW, limits: LIMITS },
    );

    // Spec 25 §5.1: aggregates and never lists. Nothing a component could render.
    const serialized = JSON.stringify(summary);
    expect(serialized).not.toContain('198.51.100.7');
    expect(serialized).not.toContain('deadbeef');
    expect(serialized).not.toContain('ip:');
  });

  it('counts requests over the policy limit as rejections', () => {
    const rows = [
      row('parse_job_ip', 'ip:1.1.1.1', 1, 75), // 15 over
      row('parse_job_ip', 'ip:2.2.2.2', 1, 60), // exactly at the limit: allowed
      row('auth_ip', 'ip:3.3.3.3', 0, 22), // 2 over
    ];

    const summary = summarizeTraffic(rows, { now: NOW, limits: LIMITS });

    expect(summary.rejectedRequests).toBe(17);
    expect(summary.buckets.find((b) => b.bucket === 'parse_job_ip')).toMatchObject({
      rejectedRequests: 15,
      rejectedWindows: 1,
    });
  });

  it('reports an unknown bucket without inventing a limit', () => {
    const summary = summarizeTraffic([row('retired_policy', 'ip:1.1.1.1', 0, 999)], {
      now: NOW,
      limits: LIMITS,
    });

    expect(summary.buckets[0]).toMatchObject({
      limit: null,
      windowSeconds: null,
      rejectedRequests: 0,
      rejectedWindows: 0,
    });
  });

  it('produces a gap-free hour axis, oldest first, zeros included', () => {
    const summary = summarizeTraffic([row('parse_job_ip', 'ip:1.1.1.1', 5, 7)], {
      now: NOW,
      limits: LIMITS,
    });

    expect(summary.hours).toHaveLength(24);
    expect(summary.hours[0]).toBe('2026-07-28 13');
    expect(summary.hours[23]).toBe('2026-07-29 12');

    const hourly = summary.buckets[0].hourly;
    expect(hourly).toHaveLength(24);
    // 5 hours before the current one: index 23 - 5.
    expect(hourly[18]).toBe(7);
    expect(hourly.reduce((a, b) => a + b, 0)).toBe(7);
  });

  it('drops rows outside the window at both ends', () => {
    const rows = [
      row('parse_job_ip', 'ip:1.1.1.1', 24, 100), // one hour too old
      row('parse_job_ip', 'ip:1.1.1.1', -1, 100), // a future window
      row('parse_job_ip', 'ip:1.1.1.1', 23, 4), // the oldest hour still in
    ];

    const summary = summarizeTraffic(rows, { now: NOW, limits: LIMITS });

    expect(summary.totalRequests).toBe(4);
    expect(summary.buckets[0].hourly[0]).toBe(4);
  });

  it('ignores unparseable timestamps and negative counts rather than throwing', () => {
    const rows: RateLimitHitRow[] = [
      { bucket: 'parse_job_ip', subject: 'ip:1.1.1.1', window_start: 'not a date', hits: 5 },
      { ...row('parse_job_ip', 'ip:1.1.1.1', 0, 0), hits: -3 },
    ];

    const summary = summarizeTraffic(rows, { now: NOW, limits: LIMITS });

    expect(summary.totalRequests).toBe(0);
  });

  it('returns an empty, still-drawable summary when nothing was counted', () => {
    const summary = summarizeTraffic([], { now: NOW, limits: LIMITS });

    expect(summary.buckets).toEqual([]);
    expect(summary.totalRequests).toBe(0);
    expect(summary.rejectedRequests).toBe(0);
    expect(summary.hours).toHaveLength(24);
  });

  it('honours a shorter window', () => {
    const summary = summarizeTraffic([row('parse_job_ip', 'ip:1.1.1.1', 3, 9)], {
      now: NOW,
      windowHours: 2,
      limits: LIMITS,
    });

    expect(summary.hours).toHaveLength(2);
    expect(summary.totalRequests).toBe(0);
  });

  it('breaks ties by bucket name, never by row order', () => {
    const summary = summarizeTraffic(
      [row('zeta', 'ip:1.1.1.1', 0, 5), row('alpha', 'ip:2.2.2.2', 0, 5)],
      { now: NOW, limits: LIMITS },
    );

    expect(summary.buckets.map((b) => b.bucket)).toEqual(['alpha', 'zeta']);
  });
});
