import { describe, expect, it } from 'vitest';

import { clientIpFrom } from './client-ip';

function headers(init: Record<string, string>): Headers {
  return new Headers(init);
}

describe('clientIpFrom', () => {
  it('reads x-forwarded-for first', () => {
    expect(clientIpFrom(headers({ 'x-forwarded-for': '203.0.113.7' }))).toBe('203.0.113.7');
  });

  it('takes the leftmost entry of a proxy chain (the client, not the proxies)', () => {
    const h = headers({ 'x-forwarded-for': '203.0.113.7, 70.41.3.18, 150.172.238.178' });
    expect(clientIpFrom(h)).toBe('203.0.113.7');
  });

  it('prefers x-forwarded-for over the other headers', () => {
    const h = headers({
      'x-forwarded-for': '203.0.113.7',
      'x-real-ip': '198.51.100.4',
      'cf-connecting-ip': '192.0.2.9',
    });
    expect(clientIpFrom(h)).toBe('203.0.113.7');
  });

  it('falls back to x-real-ip, then cf-connecting-ip', () => {
    expect(clientIpFrom(headers({ 'x-real-ip': '198.51.100.4' }))).toBe('198.51.100.4');
    expect(clientIpFrom(headers({ 'cf-connecting-ip': '192.0.2.9' }))).toBe('192.0.2.9');
  });

  it('returns null when no header carries an IP', () => {
    expect(clientIpFrom(headers({}))).toBeNull();
    expect(clientIpFrom(headers({ 'x-forwarded-for': '' }))).toBeNull();
  });

  it('skips junk entries and keeps scanning', () => {
    const h = headers({ 'x-forwarded-for': 'unknown, not-an-ip, 203.0.113.7' });
    expect(clientIpFrom(h)).toBe('203.0.113.7');
  });

  it('rejects out-of-range octets', () => {
    expect(clientIpFrom(headers({ 'x-forwarded-for': '999.1.1.1' }))).toBeNull();
    expect(clientIpFrom(headers({ 'x-forwarded-for': '256.0.0.1' }))).toBeNull();
  });

  it('falls through to the next header when the first holds only junk', () => {
    const h = headers({ 'x-forwarded-for': 'garbage', 'x-real-ip': '198.51.100.4' });
    expect(clientIpFrom(h)).toBe('198.51.100.4');
  });

  it('accepts IPv6, including the bracketed host:port form', () => {
    expect(clientIpFrom(headers({ 'x-forwarded-for': '2001:db8::1' }))).toBe('2001:db8::1');
    expect(clientIpFrom(headers({ 'x-forwarded-for': '[2001:db8::1]:8443' }))).toBe('2001:db8::1');
  });

  it('strips an IPv4 port suffix', () => {
    expect(clientIpFrom(headers({ 'x-forwarded-for': '203.0.113.7:51234' }))).toBe('203.0.113.7');
  });

  it('trims surrounding whitespace in a chain', () => {
    expect(clientIpFrom(headers({ 'x-forwarded-for': '  203.0.113.7 , 10.0.0.1' }))).toBe(
      '203.0.113.7',
    );
  });
});
