import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';

import en from '@/i18n/messages/en.json';
import type { JobCreate } from '@/types/job';
import { createBoardStore } from '@/features/jobs/store/board-store';
import { DUPLICATE_URL } from '@/features/jobs/lib/create';
import { AddJobDialog } from './add-job-dialog';
import { BoardContextProvider, type BoardContextValue } from './board-context';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

/** Render the dialog with a stubbed `create`, and open it. */
async function setup(create: BoardContextValue['create'] = async () => ({ error: null })) {
  const value: BoardContextValue = {
    store: createBoardStore([]),
    selectedId: null,
    now: Date.now(),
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
    create,
  };
  const user = userEvent.setup();
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <BoardContextProvider value={value}>
        <AddJobDialog />
      </BoardContextProvider>
    </NextIntlClientProvider>,
  );
  await user.click(screen.getByRole('button', { name: 'Add job' }));
  await screen.findByRole('dialog');
  return { user, submit: () => screen.getByRole('button', { name: 'Add to board' }) };
}

describe('AddJobDialog', () => {
  it('associates a label with every required input', async () => {
    await setup();
    // `getByLabelText` throws unless the association is real, which is exactly
    // the failure the axe gate caught once already in this codebase.
    expect(screen.getByLabelText('Job title')).toBeInTheDocument();
    expect(screen.getByLabelText('Company')).toBeInTheDocument();
    expect(screen.getByLabelText('Status')).toBeInTheDocument();
  });

  it('submits the parsed payload once the two required fields are filled', async () => {
    const create = vi.fn<BoardContextValue['create']>(async () => ({ error: null }));
    const { user, submit } = await setup(create);

    await user.type(screen.getByLabelText('Job title'), 'Backend Engineer');
    await user.type(screen.getByLabelText('Company'), 'Acme');
    await user.click(submit());

    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][0] as JobCreate).toMatchObject({
      title: 'Backend Engineer',
      company: 'Acme',
      status: 'saved',
      // Untouched optional fields arrive as null, never as empty strings — `''`
      // would fail the DB's url CHECK and store meaningless blanks elsewhere.
      url: null,
      salary_min: null,
      work_mode: null,
      description: null,
    });
  });

  it('refuses an empty form and names both missing fields', async () => {
    const create = vi.fn<BoardContextValue['create']>(async () => ({ error: null }));
    const { user, submit } = await setup(create);

    await user.click(submit());

    expect(create).not.toHaveBeenCalled();
    expect(screen.getByText('Enter the job title.')).toBeInTheDocument();
    expect(screen.getByText('Enter the company name.')).toBeInTheDocument();
  });

  it('clears a field error as soon as the user starts fixing it', async () => {
    const { user, submit } = await setup();

    await user.click(submit());
    expect(screen.getByText('Enter the job title.')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Job title'), 'B');
    // Leaving the error up while they type reads as the app not noticing.
    expect(screen.queryByText('Enter the job title.')).not.toBeInTheDocument();
  });

  it('keeps the dialog open when the URL is already on the board', async () => {
    const create = vi.fn<BoardContextValue['create']>(async () => ({ error: DUPLICATE_URL }));
    const { user, submit } = await setup(create);

    await user.type(screen.getByLabelText('Job title'), 'Backend Engineer');
    await user.type(screen.getByLabelText('Company'), 'Acme');
    await user.click(submit());

    // The user has something to correct, so the form must not vanish.
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('names the earlier card when the save looks like a duplicate', async () => {
    const create = vi.fn<BoardContextValue['create']>(async () => ({
      error: null,
      duplicateOf: { id: 'older', title: 'React Developer', company: 'Acme' },
    }));
    const { user, submit } = await setup(create);

    await user.type(screen.getByLabelText('Job title'), 'React Developer');
    await user.type(screen.getByLabelText('Company'), 'Acme');
    await user.click(submit());

    // The job WAS saved (Spec 18 §2) — the dialog confirms that first, then says
    // what it noticed. The form is gone, so a second submit is impossible.
    expect(await screen.findByText(/already on your board/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Job title')).not.toBeInTheDocument();
  });

  it('closes on success', async () => {
    const { user, submit } = await setup();

    await user.type(screen.getByLabelText('Job title'), 'Backend Engineer');
    await user.type(screen.getByLabelText('Company'), 'Acme');
    await user.click(submit());

    expect(await screen.findByRole('dialog').catch(() => null)).toBeNull();
  });
});
