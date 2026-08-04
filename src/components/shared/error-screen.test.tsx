import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';

import en from '@/i18n/messages/en.json';
import { ErrorScreen } from './error-screen';

function renderScreen(error: Error & { digest?: string }, reset: () => void = () => {}) {
  return render(
    <NextIntlClientProvider locale="en" messages={en}>
      <ErrorScreen error={error} reset={reset} />
    </NextIntlClientProvider>,
  );
}

describe('ErrorScreen — never renders the raw error message', () => {
  it('shows the digest when present, never error.message', () => {
    const error = Object.assign(new Error('duplicate key value violates unique constraint'), {
      digest: 'xyz789',
    });
    renderScreen(error);
    expect(screen.getByText(/xyz789/)).toBeInTheDocument();
    expect(screen.queryByText(/duplicate key value/)).not.toBeInTheDocument();
  });

  it('renders no digest line when the error carries none', () => {
    renderScreen(new Error('a raw database error string'));
    expect(screen.queryByText(/Reference:/)).not.toBeInTheDocument();
    expect(screen.queryByText(/a raw database error string/)).not.toBeInTheDocument();
  });
});

describe('ErrorScreen — recovery actions', () => {
  it('calls reset when "Try again" is clicked', () => {
    const reset = vi.fn();
    renderScreen(new Error('boom'), reset);
    screen.getByText('Try again').click();
    expect(reset).toHaveBeenCalledOnce();
  });

  it('links back home', () => {
    renderScreen(new Error('boom'));
    const home = screen.getByText('Back to home').closest('a');
    expect(home).toHaveAttribute('href', '/');
  });
});
