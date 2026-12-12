import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';

import en from '@/i18n/messages/en.json';
import pl from '@/i18n/messages/pl.json';
import type { Job, JobStatus } from '@/types/job';
import { createBoardStore } from '@/features/jobs/store/board-store';
import { BoardContextProvider, type BoardContextValue } from './board-context';
import { SilenceBadge } from './silence-badge';

const NOW = Date.parse('2026-07-21T12:00:00Z');
const DAY = 86_400_000;

function job(status: JobStatus, daysAgo: number): Job {
  const at = new Date(NOW - daysAgo * DAY).toISOString();
  return { id: 'j1', status, status_changed_at: at, created_at: at } as unknown as Job;
}

function renderBadge(subject: Job, locale: 'en' | 'pl' = 'en') {
  const value: BoardContextValue = {
    store: createBoardStore([subject]),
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
    <NextIntlClientProvider locale={locale} messages={locale === 'pl' ? pl : en}>
      <BoardContextProvider value={value}>
        <SilenceBadge job={subject} />
      </BoardContextProvider>
    </NextIntlClientProvider>,
  );
}

describe('SilenceBadge', () => {
  it('renders nothing for an application still inside a normal response window', () => {
    // The control case. A marker on a three-day-old application would only teach
    // users to ignore the marker.
    const { container } = renderBadge(job('applied', 3));
    expect(container).toBeEmptyDOMElement();
  });

  it('renders nothing for a status with no clock, however old', () => {
    const { container } = renderBadge(job('saved', 400));
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the day count once the application has gone quiet', () => {
    renderBadge(job('applied', 16));
    expect(screen.getByText('16 days quiet')).toBeInTheDocument();
  });

  it('labels the stage for assistive tech, not just the number', () => {
    renderBadge(job('applied', 41));
    expect(screen.getByLabelText(/Likely ghosted/)).toBeInTheDocument();
  });
});

describe('SilenceBadge — Polish plurals', () => {
  // Polish has three plural forms and they recur by the LAST digit, so a naive
  // "1 dzień / N dni" split reads as broken to the default audience at 22 and 25.
  it.each([
    [14, '14 dni ciszy'],
    [22, '22 dni ciszy'],
    [25, '25 dni ciszy'],
  ])('renders %i days correctly', (days, expected) => {
    renderBadge(job('applied', days), 'pl');
    expect(screen.getByText(expected)).toBeInTheDocument();
  });

});
