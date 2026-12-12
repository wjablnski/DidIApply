import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';

import messages from '@/i18n/messages/en.json';
import type { Job } from '@/types/job';
import { createBoardStore } from '@/features/jobs/store/board-store';
import { SilencePanel } from './silence-panel';
import { BoardContextProvider, type BoardContextValue } from './board-context';

const JOB: Job = {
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

const NOW = Date.parse('2026-07-03T00:00:00.000Z');

function renderPanel(job: Job) {
  const store = createBoardStore([job]);
  const value: BoardContextValue = {
    store,
    selectedId: job.id,
    now: NOW,
    timeZone: 'UTC',
    weeklyTarget: null,
    period: { kind: 'all' },
    defaultPeriod: { kind: 'all' },
    setPeriod: () => {},
    events: [],
    openDetail: () => {},
    closeDetail: vi.fn(),
    move: vi.fn(),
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
        <SilencePanel job={job} />
      </BoardContextProvider>
    </NextIntlClientProvider>,
  );
}

describe('SilencePanel', () => {
  it('renders the ghosted-likely explainer and action for a long-silent job', () => {
    renderPanel(JOB);
    expect(screen.getByRole('button', { name: 'Move to Ghosted' })).toBeInTheDocument();
  });

  it('renders nothing for a job that is not notably silent', () => {
    renderPanel({ ...JOB, status_changed_at: NOW.toString() });
    expect(screen.queryByRole('button', { name: 'Move to Ghosted' })).toBeNull();
  });

  /**
   * A job the user has deliberately archived is not one they want prompted
   * about — the silence panel excludes archived rows, even though the same
   * job would otherwise be notably silent (Spec 30 §4.2).
   */
  it('renders nothing for an archived job, even if it would otherwise be notably silent', () => {
    renderPanel({ ...JOB, archived_at: '2026-07-01T00:00:00.000Z' });
    expect(screen.queryByRole('button', { name: 'Move to Ghosted' })).toBeNull();
    expect(screen.queryByText(/ghosted/i)).toBeNull();
  });
});
