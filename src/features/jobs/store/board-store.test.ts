import { describe, expect, it } from 'vitest';

import type { Job } from '@/types/job';
import { createBoardStore } from './board-store';

function makeJob(id: string, overrides: Partial<Job> = {}): Job {
  return {
    id,
    user_id: '22222222-2222-4222-8222-222222222222',
    title: 'Engineer',
    company: 'Acme',
    salary_min: null,
    salary_max: null,
    currency: null,
    work_mode: null,
    contract_type: null,
    description: null,
    status: 'saved',
    url: null,
    ghost_score: 0,
    ghost_reasons: [],
    source_url: null,
    created_at: '2026-07-01T00:00:00.000Z',
    updated_at: '2026-07-01T00:00:00.000Z',
    ...overrides,
  } as Job;
}

describe('createBoardStore', () => {
  it('seeds with the initial jobs', () => {
    const store = createBoardStore([makeJob('a'), makeJob('b')]);
    expect(store.getState().jobs.map((j) => j.id)).toEqual(['a', 'b']);
  });

  it('syncJobs replaces the list with the server snapshot', () => {
    const store = createBoardStore([makeJob('a')]);
    // A job captured by the extension in another tab arrives via router.refresh().
    store.getState().syncJobs([makeJob('b'), makeJob('a')]);
    expect(store.getState().jobs.map((j) => j.id)).toEqual(['b', 'a']);
  });

  it('syncJobs drops jobs no longer present on the server', () => {
    const store = createBoardStore([makeJob('a'), makeJob('b')]);
    store.getState().syncJobs([makeJob('a')]);
    expect(store.getState().jobs.map((j) => j.id)).toEqual(['a']);
  });

  it('setStatus moves a single job without touching others', () => {
    const store = createBoardStore([makeJob('a'), makeJob('b')]);
    store.getState().setStatus('a', 'applied');
    expect(store.getState().jobs.find((j) => j.id === 'a')!.status).toBe('applied');
    expect(store.getState().jobs.find((j) => j.id === 'b')!.status).toBe('saved');
  });

  it('setStatus leaves the silence clock alone when no timestamp is given', () => {
    // A same-column reorder passes the job's existing timestamp back, so tidying
    // the board cannot make a 40-day-silent application look freshly submitted.
    const store = createBoardStore([makeJob('a', { status_changed_at: '2026-06-01T00:00:00Z' })]);
    store.getState().setStatus('a', 'saved', 3);
    expect(store.getState().jobs[0].status_changed_at).toBe('2026-06-01T00:00:00Z');
  });

  it('setStatus restarts the silence clock when given a new timestamp', () => {
    const store = createBoardStore([makeJob('a', { status_changed_at: '2026-06-01T00:00:00Z' })]);
    store.getState().setStatus('a', 'interviewing', 0, '2026-07-21T00:00:00Z');
    expect(store.getState().jobs[0].status_changed_at).toBe('2026-07-21T00:00:00Z');
  });

  it('applyUpdate patches only the target job', () => {
    const store = createBoardStore([makeJob('a'), makeJob('b', { title: 'Designer' })]);
    store.getState().applyUpdate('a', { title: 'Staff Engineer', salary_min: 200000 });
    expect(store.getState().jobs.find((j) => j.id === 'a')!.title).toBe('Staff Engineer');
    expect(store.getState().jobs.find((j) => j.id === 'a')!.salary_min).toBe(200000);
    expect(store.getState().jobs.find((j) => j.id === 'b')!.title).toBe('Designer');
  });

  it('removeJob then addJob supports optimistic delete + rollback', () => {
    const original = makeJob('a');
    const store = createBoardStore([original, makeJob('b')]);

    store.getState().removeJob('a');
    expect(store.getState().jobs.map((j) => j.id)).toEqual(['b']);

    store.getState().addJob(original); // rollback
    expect(store.getState().jobs.map((j) => j.id)).toEqual(['a', 'b']);
  });
});
