import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';

import messages from '@/i18n/messages/en.json';
import type { Job } from '@/types/job';
import { createBoardStore } from '@/features/jobs/store/board-store';
import { Board } from './board';
import { BoardContextProvider, type BoardContextValue } from './board-context';

function renderBoard(jobs: Job[]) {
  const store = createBoardStore(jobs);
  const value: BoardContextValue = {
    store,
    selectedId: null,
    now: Date.now(),
    timeZone: 'UTC',
    weeklyTarget: null,
    events: [],
    openDetail: () => {},
    closeDetail: () => {},
    move: () => {},
    remove: () => {},
    save: async () => true,
    loadDescription: async () => null,
    create: async () => ({ error: null }),
  };
  return render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <BoardContextProvider value={value}>
        <Board />
      </BoardContextProvider>
    </NextIntlClientProvider>,
  );
}

const JOB: Job = {
  id: '11111111-1111-4111-8111-111111111111',
  user_id: '22222222-2222-4222-8222-222222222222',
  title: 'Senior Frontend Developer',
  company: 'Netguru',
  salary_min: null,
  salary_max: null,
  currency: null,
  work_mode: null,
  contract_type: null,
  seniority: null,
  description: null,
  status: 'saved',
  url: null,
  ghost_score: 10,
  ghost_reasons: [],
  source_url: null,
  source: 'manual',
  applied_at: null,
  status_changed_at: '2026-07-01T00:00:00.000Z',
  position: null,
  duplicate_of: null,
  duplicate_status: null,
  alternate_urls: [],
  created_at: '2026-07-01T00:00:00.000Z',
  updated_at: '2026-07-01T00:00:00.000Z',
};

describe('Board', () => {
  it('renders the localized empty state when there are no jobs', () => {
    renderBoard([]);
    expect(screen.getByText('Track every application in one place')).toBeInTheDocument();
  });

  /**
   * The Phase 28 defect (Spec 26 §3.1): the action row holding the repo's only
   * `<AddJobDialog />` sat *inside* the non-empty branch, so the first screen
   * anyone saw had no way into the product at all. This is the regression guard —
   * it asserts the trigger exists in the state where it used to be missing.
   */
  it('offers the add-job trigger on an empty board', () => {
    renderBoard([]);
    expect(screen.getAllByRole('button', { name: 'Add job' }).length).toBeGreaterThan(0);
  });

  it('hides the search field on an empty board and shows it once there are jobs', () => {
    // Nothing to search, and an empty search box competes with the one control
    // that matters on a first-run screen (Spec 26 §3.2).
    const empty = renderBoard([]);
    expect(screen.queryByRole('searchbox', { name: 'Search the board' })).toBeNull();
    empty.unmount();

    renderBoard([JOB]);
    expect(screen.getByRole('searchbox', { name: 'Search the board' })).toBeInTheDocument();
  });
});
