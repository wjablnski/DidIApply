import { describe, expect, it } from 'vitest';

import {
  boardHostFromUrl,
  buildParseFailureRecord,
  sourceUrlFromBody,
} from './record';

describe('boardHostFromUrl', () => {
  it('reduces a full posting URL to its registrable host (Spec 20 §9)', () => {
    expect(boardHostFromUrl('https://x.nofluffjobs.com/job/senior-react-12345')).toBe(
      'nofluffjobs.com',
    );
  });

  it('groups www / bare / subdomain of one board under a single host', () => {
    expect(boardHostFromUrl('https://www.pracuj.pl/praca/x,oferta,1')).toBe('pracuj.pl');
    expect(boardHostFromUrl('https://it.pracuj.pl/praca/x')).toBe('pracuj.pl');
    expect(boardHostFromUrl('https://pracuj.pl/praca/x')).toBe('pracuj.pl');
  });

  it('keeps a multi-part public suffix (co.uk / com.pl) rather than over-collapsing', () => {
    expect(boardHostFromUrl('https://jobs.example.co.uk/x')).toBe('example.co.uk');
    expect(boardHostFromUrl('https://www.firma.com.pl/oferta/1')).toBe('firma.com.pl');
  });

  it('returns an IPv4 literal whole (collapsing octets would be nonsense)', () => {
    expect(boardHostFromUrl('http://192.168.0.1:3000/job/1')).toBe('192.168.0.1');
  });

  it('lowercases the host', () => {
    expect(boardHostFromUrl('https://WWW.NoFluffJobs.COM/job/1')).toBe('nofluffjobs.com');
  });

  it('yields null for a malformed or absent URL — never throws (Spec 20 §9)', () => {
    expect(boardHostFromUrl('not a url')).toBeNull();
    expect(boardHostFromUrl('')).toBeNull();
    expect(boardHostFromUrl('   ')).toBeNull();
    expect(boardHostFromUrl(undefined)).toBeNull();
    expect(boardHostFromUrl(null)).toBeNull();
    expect(boardHostFromUrl(42)).toBeNull();
    expect(boardHostFromUrl({ sourceUrl: 'x' })).toBeNull();
  });

  it('never lets the posting path survive into the host', () => {
    const host = boardHostFromUrl('https://nofluffjobs.com/job/really-specific-posting-987');
    expect(host).toBe('nofluffjobs.com');
    expect(host).not.toContain('/');
    expect(host).not.toContain('really-specific-posting');
  });
});

describe('sourceUrlFromBody', () => {
  it('reads .sourceUrl off an object body', () => {
    expect(sourceUrlFromBody({ sourceUrl: 'https://nofluffjobs.com/job/1' })).toBe(
      'https://nofluffjobs.com/job/1',
    );
  });

  it('returns undefined for a non-object or null body — never throws', () => {
    expect(sourceUrlFromBody(null)).toBeUndefined();
    expect(sourceUrlFromBody('string body')).toBeUndefined();
    expect(sourceUrlFromBody(123)).toBeUndefined();
    expect(sourceUrlFromBody(undefined)).toBeUndefined();
  });

  it('returns undefined when the key is absent', () => {
    expect(sourceUrlFromBody({ other: 1 })).toBeUndefined();
  });
});

describe('buildParseFailureRecord', () => {
  it('builds a record with the host only — the full path never appears (Spec 20 §2)', () => {
    const record = buildParseFailureRecord({
      code: 'unparseable_content',
      sourceUrl: 'https://x.nofluffjobs.com/job/senior-react-12345',
      extractor: 'adapter',
      completeness: 0.4,
      extVersion: '1.2.0',
    });
    expect(record).toEqual({
      code: 'unparseable_content',
      board_host: 'nofluffjobs.com',
      extractor: 'adapter',
      completeness: 0.4,
      ext_version: '1.2.0',
    });
    expect(JSON.stringify(record)).not.toContain('/job/');
    expect(JSON.stringify(record)).not.toContain('senior-react-12345');
  });

  it('passes completeness / extractor / ext_version through unchanged', () => {
    const record = buildParseFailureRecord({
      code: 'internal_error',
      sourceUrl: 'https://pracuj.pl/x',
      extractor: 'json-ld',
      completeness: 0,
      extVersion: '2.0.1',
    });
    expect(record.extractor).toBe('json-ld');
    expect(record.completeness).toBe(0);
    expect(record.ext_version).toBe('2.0.1');
  });

  it('normalises a missing ext_version to null (Spec 20 §2, §9)', () => {
    const record = buildParseFailureRecord({
      code: 'invalid_request',
      sourceUrl: 'https://pracuj.pl/x',
    });
    expect(record.ext_version).toBeNull();
    expect(record.extractor).toBeNull();
    expect(record.completeness).toBeNull();
  });

  it('yields a null board_host for a malformed sourceUrl without throwing', () => {
    const record = buildParseFailureRecord({ code: 'invalid_request', sourceUrl: 'garbage' });
    expect(record.board_host).toBeNull();
  });

  it('builds a fail-open record with the policy name in extractor and null diagnostics', () => {
    const record = buildParseFailureRecord({
      code: 'rate_limit_store_unavailable',
      extractor: 'parse-job:ip',
    });
    expect(record).toEqual({
      code: 'rate_limit_store_unavailable',
      board_host: null,
      extractor: 'parse-job:ip',
      completeness: null,
      ext_version: null,
    });
  });
});
