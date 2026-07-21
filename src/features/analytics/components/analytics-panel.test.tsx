import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';

import messages from '@/i18n/messages/en.json';
import type { Job } from '@/types/job';
import { createBoardStore } from '@/features/jobs/store/board-store';
import {
  BoardContextProvider,
  type BoardContextValue,
} from '@/features/jobs/components/board-context';
import { AnalyticsPanel } from './analytics-panel';

function renderAnalytics(jobs: Job[]) {
  const store = createBoardStore(jobs);
  const value: BoardContextValue = {
    store,
    selectedId: null,
    now: Date.now(),
    openDetail: () => {},
    closeDetail: () => {},
    move: () => {},
    remove: () => {},
    save: async () => true,
    create: async () => null,
  };
  return render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <BoardContextProvider value={value}>
        <AnalyticsPanel />
      </BoardContextProvider>
    </NextIntlClientProvider>,
  );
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
