import { describe, expect, it, vi } from 'vitest';

import { routeMessage, type RouterDeps } from './router';
import type { ParseJobResult } from './api';
import type { ParseJobRequest, ParseJobResponse } from '@/types/parse-job';

const request: ParseJobRequest = {
  extracted: {
    title: 'Engineer',
    company: 'Acme',
    salary_min: null,
    salary_max: null,
    currency: null,
    work_mode: null,
    contract_type: null,
  seniority: null,
    description: null,
    url: null,
    postedAt: null,
    validThrough: null,
  },
  extractor: 'json-ld',
  completeness: 0.5,
  sourceUrl: 'https://x.example',
  capturedAt: '2026-07-09T00:00:00.000Z',
  persist: false,
  applied: false,
};

function okResult(jobId?: string): ParseJobResult {
  return {
    ok: true,
    status: 200,
    data: {
      job: { id: jobId },
      parsing: { extractor: 'json-ld', completeness: 1, warnings: [] },
      ghost: { score: 0, band: 'clear', reasons: [] },
    } as unknown as ParseJobResponse,
  };
}

function makeDeps(overrides: Partial<RouterDeps> = {}): RouterDeps {
  return {
    parseJob: vi.fn(async () => okResult('j1')),
    getSettings: vi.fn(async () => ({ showGhostIndicators: true, autoScan: false, autoCapture: true })),
    setSettings: vi.fn(async () => ({ showGhostIndicators: false, autoScan: false, autoCapture: true })),
    broadcastSettings: vi.fn(),
    getAuthState: vi.fn(async () => ({ signedIn: true, email: 'a@b.c' })),
    captureActivePage: vi.fn(async () => request),
    ...overrides,
  };
}

describe('routeMessage', () => {
  it('PARSE_JOB â†’ PARSE_RESULT and forces persist:false', async () => {
    const deps = makeDeps();
    const reply = await routeMessage({ type: 'PARSE_JOB', payload: request }, deps);
    expect(reply.type).toBe('PARSE_RESULT');
    expect(deps.parseJob).toHaveBeenCalledWith(expect.objectContaining({ persist: false }));
  });

  it('PARSE_JOB error â†’ ERROR', async () => {
    const deps = makeDeps({
      parseJob: vi.fn(async () => ({ ok: false, status: 502, error: { code: 'llm_upstream_error', message: 'down' } })),
    });
    const reply = await routeMessage({ type: 'PARSE_JOB', payload: request }, deps);
    expect(reply).toEqual({ type: 'ERROR', payload: { code: 'llm_upstream_error', message: 'down' } });
  });

  it('SAVE_JOB with a job id â†’ SAVE_RESULT ok and forces persist:true', async () => {
    const deps = makeDeps();
    const reply = await routeMessage({ type: 'SAVE_JOB', payload: request }, deps);
    expect(reply).toEqual({ type: 'SAVE_RESULT', payload: { ok: true, jobId: 'j1' } });
    expect(deps.parseJob).toHaveBeenCalledWith(expect.objectContaining({ persist: true }));
  });

  it('SAVE_JOB without a job id â†’ SAVE_RESULT failure', async () => {
    const deps = makeDeps({ parseJob: vi.fn(async () => okResult(undefined)) });
    const reply = await routeMessage({ type: 'SAVE_JOB', payload: request }, deps);
    expect(reply).toMatchObject({ type: 'SAVE_RESULT', payload: { ok: false } });
  });

  it('SAVE_JOB error â†’ SAVE_RESULT failure with the error message', async () => {
    const deps = makeDeps({
      parseJob: vi.fn(async () => ({ ok: false, status: 409, error: { code: 'duplicate_job', message: 'dup' } })),
    });
    const reply = await routeMessage({ type: 'SAVE_JOB', payload: request }, deps);
    expect(reply).toEqual({ type: 'SAVE_RESULT', payload: { ok: false, error: 'dup' } });
  });

  it('GET_SETTINGS â†’ SETTINGS_CHANGED', async () => {
    const reply = await routeMessage({ type: 'GET_SETTINGS' }, makeDeps());
    expect(reply).toEqual({
      type: 'SETTINGS_CHANGED',
      payload: { showGhostIndicators: true, autoScan: false, autoCapture: true },
    });
  });

  it('SET_SETTINGS persists, broadcasts, and echoes SETTINGS_CHANGED', async () => {
    const deps = makeDeps();
    const reply = await routeMessage({ type: 'SET_SETTINGS', payload: { showGhostIndicators: false } }, deps);
    expect(deps.setSettings).toHaveBeenCalledWith({ showGhostIndicators: false });
    expect(deps.broadcastSettings).toHaveBeenCalledWith({
      showGhostIndicators: false,
      autoScan: false,
      autoCapture: true,
    });
    expect(reply.type).toBe('SETTINGS_CHANGED');
  });

  it('GET_AUTH_STATE â†’ AUTH_STATE', async () => {
    const reply = await routeMessage({ type: 'GET_AUTH_STATE' }, makeDeps());
    expect(reply).toEqual({ type: 'AUTH_STATE', payload: { signedIn: true, email: 'a@b.c' } });
  });

  it('CAPTURE_ACTIVE_PAGE â†’ PAGE_CAPTURED, or ERROR when capture fails', async () => {
    const ok = await routeMessage({ type: 'CAPTURE_ACTIVE_PAGE' }, makeDeps());
    expect(ok).toEqual({ type: 'PAGE_CAPTURED', payload: request });

    const fail = await routeMessage(
      { type: 'CAPTURE_ACTIVE_PAGE' },
      makeDeps({ captureActivePage: vi.fn(async () => null) }),
    );
    expect(fail.type).toBe('ERROR');
  });
});

