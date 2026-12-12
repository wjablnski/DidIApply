import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';

import messages from '@/i18n/messages/en.json';
import type { Job } from '@/types/job';
import type { Period } from '@/features/jobs/lib/period';
import { createBoardStore } from '@/features/jobs/store/board-store';
import { Board } from './board';
import { BoardContextProvider, type BoardContextValue } from './board-context';

/**
 * Forces `useIsDesktop` narrow, mirroring `breakpoint.test.ts`'s own stub —
 * `vitest.setup.ts` defaults `matchMedia` to desktop so every other test in
 * this file keeps exercising the layout it always has.
 */
function stubNarrowViewport(): void {
  vi.stubGlobal(
    'matchMedia',
    vi.fn().mockReturnValue({
      matches: false,
      media: '',
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
  );
}

function renderBoard(jobs: Job[], period: Period = { kind: 'all' }) {
  const store = createBoardStore(jobs);
  const value: BoardContextValue = {
    store,
    selectedId: null,
    now: Date.now(),
    timeZone: 'UTC',
    weeklyTarget: null,
    period,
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
  company_key: null,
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
  next_action_at: null,
  archived_at: null,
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

  /**
   * A card's title is rendered exactly once regardless of layout — the guard
   * against the defect class Spec 29 §3.3 exists to prevent: two layouts
   * mounted at once would double-register the same draggable id with dnd-kit
   * and silently lose one registration. `board.tsx`'s narrow/desktop branches
   * are exclusive `if`/return statements, so this pins the observable
   * consequence of that structure rather than dnd-kit's internals.
   */
  it('renders a card exactly once on the desktop layout', () => {
    renderBoard([JOB]);
    expect(screen.getAllByText(JOB.title)).toHaveLength(1);
  });
});

/**
 * Archiving hides jobs from the board by default (Spec 30 §4.3) — the count
 * stays visible so it never reads as data loss, and a one-click toggle brings
 * them back as non-draggable cards.
 */
describe('Board — archived jobs (Spec 30)', () => {
  const ARCHIVED_JOB: Job = {
    ...JOB,
    id: '44444444-4444-4444-8444-444444444444',
    title: 'Archived Role',
    archived_at: '2026-07-15T00:00:00.000Z',
  };

  it('hides an archived job from its column by default', () => {
    renderBoard([JOB, ARCHIVED_JOB]);
    expect(screen.getByText(JOB.title)).toBeInTheDocument();
    expect(screen.queryByText(ARCHIVED_JOB.title)).toBeNull();
  });

  it('keeps the visible column count excluding the archived job', () => {
    renderBoard([JOB, ARCHIVED_JOB]);
    // Both jobs share status "saved" — the visible count is 1, not 2.
    expect(screen.getByText('1')).toBeInTheDocument();
  });

  it('reveals the archived job on toggle click, and hides it again on a second click', async () => {
    const user = userEvent.setup();
    renderBoard([JOB, ARCHIVED_JOB]);

    await user.click(screen.getByRole('button', { name: 'Show 1 archived' }));
    expect(screen.getByText(ARCHIVED_JOB.title)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Hide archived' }));
    expect(screen.queryByText(ARCHIVED_JOB.title)).toBeNull();
  });

  it('renders a revealed archived card without a drag handle', async () => {
    const user = userEvent.setup();
    renderBoard([ARCHIVED_JOB]);

    await user.click(screen.getByRole('button', { name: 'Show 1 archived' }));
    expect(screen.getByText(ARCHIVED_JOB.title)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Drag to move' })).toBeNull();
  });

  it('shows no archive toggle for a column with nothing archived', () => {
    renderBoard([JOB]);
    expect(screen.queryByText(/archived/i)).toBeNull();
  });
});

/**
 * Below `sm`, the board is one lane at a time (Spec 29 §2): a lane selector
 * plus a single non-draggable column, reusing `groupJobsByStatus` /
 * `countByStatus` — the same data the desktop columns are built from.
 */
describe('Board — mobile layout (Spec 29)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const JOB_APPLIED: Job = {
    ...JOB,
    id: '33333333-3333-4333-8333-333333333333',
    title: 'Backend Engineer',
    status: 'applied',
  };

  it('shows only the selected lane and lists every status with its count', () => {
    stubNarrowViewport();
    renderBoard([JOB, JOB_APPLIED]);

    const group = screen.getByRole('group', { name: 'Choose a pipeline stage' });
    const laneButtons = within(group).getAllByRole('button');
    expect(laneButtons).toHaveLength(6);
    expect(within(group).getByRole('button', { name: /Saved/ })).toHaveTextContent('1');
    expect(within(group).getByRole('button', { name: /Applied/ })).toHaveTextContent('1');
    expect(within(group).getByRole('button', { name: /Interviewing/ })).toHaveTextContent('0');

    // "saved" is selected by default: only that lane's card renders.
    expect(screen.getByText(JOB.title)).toBeInTheDocument();
    expect(screen.queryByText(JOB_APPLIED.title)).toBeNull();
  });

  it('switches which lane renders on selector click', async () => {
    const user = userEvent.setup();
    stubNarrowViewport();
    renderBoard([JOB, JOB_APPLIED]);

    await user.click(screen.getByRole('button', { name: /Applied/ }));

    expect(screen.getByText(JOB_APPLIED.title)).toBeInTheDocument();
    // The outgoing card exits via `AnimatePresence` (Spec 04 §3.5), so it can
    // still be in the DOM for a beat after the click.
    await waitFor(() => expect(screen.queryByText(JOB.title)).toBeNull());
  });

  it('renders no drag handle — the mobile lane has nowhere to drag a card to (Spec 29 §2.1)', () => {
    stubNarrowViewport();
    renderBoard([JOB]);
    expect(screen.queryByRole('button', { name: 'Drag to move' })).toBeNull();
  });

  it('renders a card exactly once — the desktop columns are unmounted, not hidden', () => {
    stubNarrowViewport();
    renderBoard([JOB]);
    expect(screen.getAllByText(JOB.title)).toHaveLength(1);
  });
});

describe('Board — period filter (Spec 34)', () => {
  const DECEMBER: Period = { kind: 'range', from: '2026-12-01', to: '2026-12-31' };
  const saved: Job = { ...JOB, id: '33333333-3333-4333-8333-333333333333', title: 'Saved one' };
  const november: Job = {
    ...JOB,
    id: '44444444-4444-4444-8444-444444444444',
    title: 'November application',
    status: 'applied',
    applied_at: '2026-11-10T12:00:00.000Z',
  };
  const december: Job = {
    ...JOB,
    id: '55555555-5555-4555-8555-555555555555',
    title: 'December application',
    status: 'applied',
    applied_at: '2026-12-02T12:00:00.000Z',
  };

  it('shows applications in the period and every job not yet applied to', () => {
    renderBoard([saved, november, december], DECEMBER);
    expect(screen.getByText('December application')).toBeInTheDocument();
    expect(screen.getByText('Saved one')).toBeInTheDocument();
    expect(screen.queryByText('November application')).not.toBeInTheDocument();
  });

  it('keeps the board (not the first-run screen) when the period hides every job', () => {
    renderBoard([november], DECEMBER);
    expect(screen.queryByText('November application')).not.toBeInTheDocument();
    expect(screen.queryByText('Track every application in one place')).not.toBeInTheDocument();
  });
});
