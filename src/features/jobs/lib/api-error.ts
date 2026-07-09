/**
 * Typed pipeline errors + HTTP status mapping for `/api/parse-job` (Spec 02 §4.3).
 *
 * Pipeline steps throw `ApiPipelineError`; the route catches it and renders the
 * shared `ApiError` envelope with the mapped status. Pure and unit-tested; the
 * route's `NextResponse` wrapping is the only untested glue.
 */

import type { ApiErrorCode } from '@/types/parse-job';

/** HTTP status for each error code (Spec 02 §4.3 table). */
export const STATUS_BY_CODE: Record<ApiErrorCode, number> = {
  invalid_request: 400,
  unauthenticated: 401,
  duplicate_job: 409,
  unparseable_content: 422,
  rate_limited: 429,
  llm_upstream_error: 502,
  internal_error: 500,
};

export function statusForCode(code: ApiErrorCode): number {
  return STATUS_BY_CODE[code];
}

export class ApiPipelineError extends Error {
  readonly code: ApiErrorCode;
  readonly status: number;
  readonly details?: unknown;

  constructor(code: ApiErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiPipelineError';
    this.code = code;
    this.status = statusForCode(code);
    this.details = details;
  }
}

/** Render an error into the shared `ApiError` envelope (details omitted when absent). */
export function errorBody(code: ApiErrorCode, message: string, details?: unknown) {
  return {
    error: {
      code,
      message,
      ...(details !== undefined ? { details } : {}),
    },
  };
}
