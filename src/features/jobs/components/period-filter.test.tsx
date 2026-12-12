import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';

import messages from '@/i18n/messages/en.json';
import type { Job } from '@/types/job';
import type { Period } from '@/features/jobs/lib/period';
import { createBoardStore } from '@/features/jobs/store/board-store';
import { BoardContextProvider, type BoardContextValue } from './board-context';
import { PeriodFilter } from './period-filter';

const NOW = Date.UTC(2026, 11, 12, 10);
const DECEMBER: Period = { kind: 'range', from: '2026-12-01', to: '2026-12-31' };

const BASE: Job = {
  id: '11111111-1111-4111-8111-111111111111',
  user_id: '22222222-2222-4222-8222-222222222222',
  title: 'Frontend Developer',
  company: 'Acme',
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
  ghost_score: 0,
  ghost_reasons: [],
  source_url: null,
  source: 'manual',
  applied_at: '2026-12-02T12:00:00.000Z',
  status_changed_at: '2026-12-02T12:00:00.000Z',
  position: null,
  duplicate_of: null,
  duplicate_status: null,
  alternate_urls: [],
  next_action_at: null,
  archived_at: null,
  created_at: '2026-12-02T12:00:00.000Z',
  updated_at: '2026-12-02T12:00:00.000Z',
};

const OCTOBER: Job = {
  ...BASE,
  id: '33333333-3333-4333-8333-333333333333',
  applied_at: '2026-10-05T12:00:00.000Z',
};

function renderFilter(jobs: Job[], period: Period, setPeriod = vi.fn()) {
  const value: BoardContextValue = {
    store: createBoardStore(jobs),
    selectedId: null,
    now: NOW,
    timeZone: 'Europe/Warsaw',
    weeklyTarget: null,
    period,
    defaultPeriod: DECEMBER,
    setPeriod,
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
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <BoardContextProvider value={value}>
        <PeriodFilter />
      </BoardContextProvider>
    </NextIntlClientProvider>,
  );
  return setPeriod;
}

describe('PeriodFilter', () => {
  it('renders nothing on an empty board', () => {
    renderFilter([], DECEMBER);
    expect(screen.queryByRole('region', { name: 'Period' })).not.toBeInTheDocument();
  });

  it('marks this month as pressed and says how many jobs it shows', () => {
    renderFilter([BASE, OCTOBER], DECEMBER);
    expect(screen.getByRole('button', { name: 'This month' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText(/of/).textContent).toContain('Showing 1 of 2 jobs');
  });

  it('switches to all and back to this month', async () => {
    const setPeriod = renderFilter([BASE, OCTOBER], {
      kind: 'range',
      from: '2026-10-01',
      to: '2026-10-31',
    });
    await userEvent.click(screen.getByRole('button', { name: 'All' }));
    expect(setPeriod).toHaveBeenLastCalledWith({ kind: 'all' });
    await userEvent.click(screen.getByRole('button', { name: 'This month' }));
    expect(setPeriod).toHaveBeenLastCalledWith(DECEMBER);
  });

  it('shows the whole history on the pickers when everything is shown', () => {
    renderFilter([BASE, OCTOBER], { kind: 'all' });
    expect(
      screen.getByRole('button', { name: 'From Oct 5, 2026. Change start date' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'To Dec 12, 2026. Change end date' }),
    ).toBeInTheDocument();
  });

  it('changes only the start, keeping the end', async () => {
    const setPeriod = renderFilter([BASE, OCTOBER], DECEMBER);
    await userEvent.click(screen.getByRole('button', { name: /^From / }));
    await userEvent.click(screen.getAllByRole('button', { name: /December 3/ })[0]);
    expect(setPeriod).toHaveBeenLastCalledWith({
      kind: 'range',
      from: '2026-12-03',
      to: '2026-12-31',
    });
  });

  it('pulls the start back when the end is picked before it', async () => {
    const late: Period = { kind: 'range', from: '2026-12-20', to: '2026-12-31' };
    const setPeriod = renderFilter([BASE, OCTOBER], late);
    await userEvent.click(screen.getByRole('button', { name: /^To / }));
    await userEvent.click(screen.getAllByRole('button', { name: /December 5/ })[0]);
    expect(setPeriod).toHaveBeenLastCalledWith({
      kind: 'range',
      from: '2026-12-05',
      to: '2026-12-05',
    });
  });
});
