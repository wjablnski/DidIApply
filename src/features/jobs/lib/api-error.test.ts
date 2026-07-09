import { describe, expect, it } from 'vitest';

import type { ApiErrorCode } from '@/types/parse-job';
import { ApiPipelineError, errorBody, STATUS_BY_CODE, statusForCode } from './api-error';

describe('statusForCode', () => {
  it.each<[ApiErrorCode, number]>([
    ['invalid_request', 400],
    ['unauthenticated', 401],
    ['duplicate_job', 409],
    ['unparseable_content', 422],
    ['rate_limited', 429],
    ['llm_upstream_error', 502],
    ['internal_error', 500],
  ])('maps %s → %i', (code, status) => {
    expect(statusForCode(code)).toBe(status);
    expect(STATUS_BY_CODE[code]).toBe(status);
  });
});

describe('ApiPipelineError', () => {
  it('carries the code, mapped status, message, and details', () => {
    const err = new ApiPipelineError('duplicate_job', 'dup', { url: 'x' });
    expect(err).toBeInstanceOf(Error);
    expect(err.name).toBe('ApiPipelineError');
    expect(err.code).toBe('duplicate_job');
    expect(err.status).toBe(409);
    expect(err.message).toBe('dup');
    expect(err.details).toEqual({ url: 'x' });
  });

  it('leaves details undefined when not provided', () => {
    expect(new ApiPipelineError('internal_error', 'boom').details).toBeUndefined();
  });
});

describe('errorBody', () => {
  it('wraps the code and message in the shared envelope', () => {
    expect(errorBody('unauthenticated', 'sign in')).toEqual({
      error: { code: 'unauthenticated', message: 'sign in' },
    });
  });

  it('includes details only when provided', () => {
    expect(errorBody('invalid_request', 'bad', { field: 'sourceUrl' })).toEqual({
      error: { code: 'invalid_request', message: 'bad', details: { field: 'sourceUrl' } },
    });
  });
});
