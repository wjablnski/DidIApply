import { describe, expect, it } from 'vitest';

import {
  INBOUND_TYPES,
  OUTBOUND_TYPES,
  isExtensionMessage,
  isInboundMessage,
  isOutboundMessage,
} from './messages';

describe('isOutboundMessage', () => {
  it.each(OUTBOUND_TYPES)('accepts outbound type %s', (type) => {
    expect(isOutboundMessage({ type })).toBe(true);
  });

  it('rejects inbound types, junk, and non-objects', () => {
    expect(isOutboundMessage({ type: 'PARSE_RESULT' })).toBe(false);
    expect(isOutboundMessage({ type: 'NOPE' })).toBe(false);
    expect(isOutboundMessage({})).toBe(false);
    expect(isOutboundMessage(null)).toBe(false);
    expect(isOutboundMessage('CAPTURE_ACTIVE_PAGE')).toBe(false);
  });
});

describe('isInboundMessage', () => {
  it.each(INBOUND_TYPES)('accepts inbound type %s', (type) => {
    expect(isInboundMessage({ type })).toBe(true);
  });

  it('rejects outbound types', () => {
    expect(isInboundMessage({ type: 'PARSE_JOB' })).toBe(false);
  });
});

describe('isExtensionMessage', () => {
  it('accepts both directions and rejects junk', () => {
    expect(isExtensionMessage({ type: 'PARSE_JOB' })).toBe(true);
    expect(isExtensionMessage({ type: 'PARSE_RESULT' })).toBe(true);
    expect(isExtensionMessage({ type: 'unknown' })).toBe(false);
  });
});
