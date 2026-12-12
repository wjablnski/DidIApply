import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';

import messages from '@/i18n/messages/en.json';
import type { Job } from '@/types/job';
import { createBoardStore } from '@/features/jobs/store/board-store';
import { BoardSummary } from './board-summary';
import { BoardContextProvider, type BoardContextValue } from './board-context';

const NOW = Date.parse('2026-07-03T00:00:00.000Z');

const BASE: Job = {
  id: '11111111-1111-4111-8111-111111111111',
  user_id: '22222222-2222-4222-8222-222222222222',
  title: 'Senior Frontend Developer',
  company: 'Netguru',
  company_key: null,
  salary_min: null,
  salary_max: null,
  currency: null,
  work_mode: null,
  contract_type: null,
  seniority: null,
  description: null,
  status: 'applied',
  url: null,
  ghost_score: 10,
  ghost_reasons: [],
  source_url: null,
  source: 'manual',
  applied_at: null,
  // 40 days ago — well past the `applied` "ghosted_likely" threshold (30 days).
  status_changed_at: '2026-05-24T00:00:00.000Z',
  position: null,
  duplicate_of: null,
  duplicate_status: null,
  alternate_urls: [],
  next_action_at: null,
  archived_at: null,
  created_at: '2026-05-24T00:00:00.000Z',
  updated_at: '2026-05-24T00:00:00.000Z',
};

function renderSummary(jobs: Job[]) {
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
    events: [],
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
        <BoardSummary />
      </BoardContextProvider>
    </NextIntlClientProvider>,
  );
}

describe('BoardSummary', () => {
  it('counts a long-silent job in the "Gone quiet" stat', () => {
    renderSummary([BASE]);
    const stat = screen.getByText('Gone quiet').closest('div');
    expect(stat).toHaveTextContent('1');
  });

  /**
   * The silence count is a prompt, not a metric, so it excludes archived jobs —
   * even one that is otherwise long-silent (Spec 30 §4.2). The total job count
   * stays archive-inclusive (Spec 30 §4.1), so it must still read 1.
   */
  it('excludes an archived job from the "Gone quiet" stat', () => {
    renderSummary([{ ...BASE, archived_at: '2026-07-01T00:00:00.000Z' }]);
    const stat = screen.getByText('Gone quiet').closest('div');
    expect(stat).toHaveTextContent('0');
    expect(screen.getByText('Total jobs').closest('div')).toHaveTextContent('1');
  });
});
