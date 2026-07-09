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
    openDetail: () => {},
    closeDetail: () => {},
    move: () => {},
    remove: () => {},
    save: async () => true,
  };
  return render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <BoardContextProvider value={value}>
        <AnalyticsPanel />
      </BoardContextProvider>
    </NextIntlClientProvider>,
  );
}

describe('AnalyticsPanel', () => {
  it('renders the localized empty state when there are no jobs', () => {
    renderAnalytics([]);
    expect(screen.getByText('No data yet — save some jobs to see analytics.')).toBeInTheDocument();
  });
});
