import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';

import messages from '@/i18n/messages/en.json';
import type { Job } from '@/types/job';
import type { JobEvent } from '@/types/timeline';
import { createBoardStore } from '@/features/jobs/store/board-store';
import {
  BoardContextProvider,
  type BoardContextValue,
} from '@/features/jobs/components/board-context';
import { AnalyticsPanel } from './analytics-panel';

/** Fixed so the pace span (and therefore its hint) is the same on every run. */
const NOW = Date.parse('2026-07-22T00:00:00.000Z');

function renderAnalytics(jobs: Job[], events: JobEvent[] = []) {
  const store = createBoardStore(jobs);
  const value: BoardContextValue = {
    store,
    selectedId: null,
    now: NOW,
    timeZone: 'UTC',
    weeklyTarget: null,
    period: { kind: 'all' },
    defaultPeriod: { kind: 'all' },
    setPeriod: () => {},
    events,
    openDetail: () => {},
    closeDetail: () => {},
    move: () => {},
    remove: () => {},
    archive: () => {},
    restore: () => {},
    save: async () => true,
    loadDescription: async () => null,
    create: async () => ({ error: null }),
  };
  return render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <BoardContextProvider value={value}>
        <AnalyticsPanel />
      </BoardContextProvider>
    </NextIntlClientProvider>,
  );
}

const DAY = 86_400_000;
const APPLIED_AT = '2026-06-01T00:00:00.000Z';

/**
 * The two events the Phase 17 trigger would have written for one application:
 * the move into `applied`, and — when `respondedAfter` is given — the departure
 * from it. Omitting the second leaves the job pending, which is what the board
 * looks like while the user is still waiting.
 */
function history(
  jobId: string,
  respondedAfter?: { days: number; to: Job['status'] },
): JobEvent[] {
  const events: JobEvent[] = [
    {
      id: `${jobId}-applied`,
      job_id: jobId,
      type: 'applied',
      from_status: 'saved',
      to_status: 'applied',
      created_at: APPLIED_AT,
    },
  ];
  if (respondedAfter) {
    events.push({
      id: `${jobId}-reply`,
      job_id: jobId,
      type: 'status_changed',
      from_status: 'applied',
      to_status: respondedAfter.to,
      created_at: new Date(Date.parse(APPLIED_AT) + respondedAfter.days * DAY).toISOString(),
    });
  }
  return events;
}

function job(overrides: Partial<Job> & Pick<Job, 'id' | 'status' | 'ghost_score'>): Job {
  return {
    user_id: '22222222-2222-4222-8222-222222222222',
    title: 'Engineer',
    company: 'Acme',
    salary_min: null,
    salary_max: null,
    currency: null,
    work_mode: null,
    contract_type: null,
    description: null,
    url: null,
    ghost_reasons: [],
    source_url: null,
    created_at: '2026-07-01T00:00:00.000Z',
    updated_at: '2026-07-01T00:00:00.000Z',
    ...overrides,
  } as Job;
}

describe('AnalyticsPanel', () => {
  it('renders the localized empty state when there are no jobs', () => {
    renderAnalytics([]);
    expect(screen.getByText('No data yet — save some jobs to see analytics.')).toBeInTheDocument();
  });

  it('renders the Insights card with the actionable counts', () => {
    renderAnalytics([
      job({
        id: 'a',
        status: 'applied',
        ghost_score: 80,
        salary_min: 100,
        ghost_reasons: [{ code: 'expired_posting', label: 'Posting has expired', weight: 25, severity: 'high' }],
      }),
    ]);
    expect(screen.getByText('Insights')).toBeInTheDocument();
    expect(screen.getByText('Applied to high-risk postings')).toBeInTheDocument();
    expect(screen.getByText('1/1')).toBeInTheDocument(); // salary disclosed / total
  });
});

describe('AnalyticsPanel — timing metrics (Spec 14)', () => {
  /** Five replies (1/2/3/4/10 days), one ghosting, one still waiting. */
  function resolvedBoard() {
    const replies: Array<[string, number, Job['status']]> = [
      ['r1', 1, 'interviewing'],
      ['r2', 2, 'rejected'],
      ['r3', 3, 'offer'],
      ['r4', 4, 'interviewing'],
      ['r5', 10, 'rejected'],
    ];
    const board: Array<[string, Job['status']]> = [
      ...replies.map(([id, , status]) => [id, status] as [string, Job['status']]),
      ['g1', 'ghosted'],
      ['p1', 'applied'],
    ];
    const jobs = board.map(([id, status]) =>
      job({ id, status, ghost_score: 10, work_mode: 'remote', seniority: 'mid', source: 'extension' }),
    );
    const events = [
      ...replies.flatMap(([id, days, status]) => history(id, { days, to: status })),
      ...history('g1', { days: 20, to: 'ghosted' }),
      ...history('p1'),
    ];
    return { jobs, events };
  }

  it('reports the rate over resolved applications, with the pending count beside it', () => {
    const { jobs, events } = resolvedBoard();
    renderAnalytics(jobs, events);

    expect(screen.getByText('Responses & pace')).toBeInTheDocument();
    expect(screen.getByText('Response rate')).toBeInTheDocument();
    // 5 of the 6 resolved replied — the one still in `applied` is pending, not a
    // silent "no" (Spec 14 §3), so it must not drag the denominator.
    expect(screen.getAllByText('83%').length).toBeGreaterThan(0);
    expect(screen.getByText('5 of 6 resolved')).toBeInTheDocument();
    expect(screen.getByText('Not counted in the rate')).toBeInTheDocument();
  });

  it('shows the median with the p75 beside it, and the pace over its real span', () => {
    const { jobs, events } = resolvedBoard();
    renderAnalytics(jobs, events);

    expect(screen.getByText('Median days to first reply')).toBeInTheDocument();
    expect(screen.getByText('3.0')).toBeInTheDocument();
    // The spread is the point: a 3-day median with a 4-day p75 is a different
    // job hunt from a 3-day median with a 30-day one.
    expect(screen.getByText('75th percentile: 4.0 d')).toBeInTheDocument();
    expect(screen.getByText('Applications per week')).toBeInTheDocument();
    expect(screen.getByText('Over 51 days')).toBeInTheDocument();
  });

  it('breaks the rate down by every dimension that has data', () => {
    const { jobs, events } = resolvedBoard();
    renderAnalytics(jobs, events);

    expect(screen.getByText('Response rate by')).toBeInTheDocument();
    expect(screen.getByText('Work mode')).toBeInTheDocument();
    expect(screen.getByText('Seniority')).toBeInTheDocument();
    expect(screen.getByText('Where it came from')).toBeInTheDocument();
    // One slice per dimension, each carrying the same 5/6 population.
    expect(screen.getAllByText('3.0 d')).toHaveLength(3);
  });

  it('renders "—" rather than a number below the minimum sample', () => {
    // Two applications, one reply: enough to compute something, nowhere near
    // enough for that something to mean anything (Spec 14 §5).
    const jobs = [
      job({ id: 'a', status: 'interviewing', ghost_score: 0 }),
      job({ id: 'b', status: 'applied', ghost_score: 0 }),
    ];
    const events = [...history('a', { days: 2, to: 'interviewing' }), ...history('b')];
    renderAnalytics(jobs, events);

    // Rate, median and pace all fall short — and each dash says why, so it reads
    // as "nothing to say yet" instead of as a broken widget. The trend chart's
    // sr-only table is ignored: its dashes are empty cells, not withheld figures.
    expect(screen.getAllByText('—', { ignore: 'script, style, table td' })).toHaveLength(3);
    expect(screen.getAllByText('Not enough data yet').length).toBeGreaterThan(0);
    // No dimension has a value at all, so the whole slices section is dropped.
    expect(screen.queryByText('Response rate by')).not.toBeInTheDocument();
  });

  it('ignores jobs that never reached applied instead of counting them as pending', () => {
    const { jobs, events } = resolvedBoard();
    renderAnalytics([...jobs, job({ id: 'saved-only', status: 'saved', ghost_score: 0 })], events);

    // The extra card changes the board, not the timing figures: a job that was
    // never applied to is not an application (Spec 14 §8).
    expect(screen.getByText('5 of 6 resolved')).toBeInTheDocument();
    expect(screen.getByText('Over 51 days')).toBeInTheDocument();
  });
});
