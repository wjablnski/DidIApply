import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';

import en from '@/i18n/messages/en.json';
import pl from '@/i18n/messages/pl.json';
import { OAuthButtons } from './oauth-buttons';

function renderButtons(locale: 'en' | 'pl' = 'en') {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'pl' ? pl : en}>
      <OAuthButtons />
    </NextIntlClientProvider>,
  );
}

/**
 * Spec 31 §7: both providers are reachable, labelled and keyboard-focusable —
 * the buttons must remain plain form submits (no `onClick` hijacking) so a
 * screen reader or keyboard user gets the same real navigation a mouse click
 * would trigger.
 */
describe('OAuthButtons', () => {
  it('offers Google and GitHub as real, labelled, submittable buttons', () => {
    renderButtons();
    const google = screen.getByRole('button', { name: 'Continue with Google' });
    const github = screen.getByRole('button', { name: 'Continue with GitHub' });
    expect(google).toHaveAttribute('type', 'submit');
    expect(github).toHaveAttribute('type', 'submit');
  });

  it('never offers Facebook — Spec 31 §6 sequences it behind Meta App Review', () => {
    renderButtons();
    expect(screen.queryByText(/facebook/i)).not.toBeInTheDocument();
  });

  it('carries the provider as a hidden field on its own form, not shared state', () => {
    renderButtons();
    const google = screen.getByRole('button', { name: 'Continue with Google' });
    const github = screen.getByRole('button', { name: 'Continue with GitHub' });
    expect(google.closest('form')).not.toBe(github.closest('form'));
    expect(google.closest('form')?.querySelector('input[name="provider"]')).toHaveValue('google');
    expect(github.closest('form')?.querySelector('input[name="provider"]')).toHaveValue('github');
  });

  it('renders the localized divider in Polish', () => {
    renderButtons('pl');
    expect(screen.getByRole('button', { name: 'Kontynuuj z Google' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Kontynuuj z GitHub' })).toBeInTheDocument();
    expect(screen.getByText('lub')).toBeInTheDocument();
  });
});
