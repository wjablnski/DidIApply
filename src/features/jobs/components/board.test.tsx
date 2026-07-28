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

describe('Board', () => {
  it('renders the localized empty state when there are no jobs', () => {
    renderBoard([]);
    expect(screen.getByText('No jobs yet')).toBeInTheDocument();
  });
});
