import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import GlobalError from './global-error';

/**
 * `global-error.tsx` replaces the root layout (Spec 28 §3.1), so it renders
 * OUTSIDE `NextIntlClientProvider` and must not depend on it — a translated
 * global-error throws inside the handler for a throw. This is pinned two
 * ways: a source-text check (an import survives even if the hook call is
 * never reached at runtime) and a render with no provider in the tree.
 */
describe('global-error — no i18n dependency', () => {
  it('imports nothing from next-intl', () => {
    const source = readFileSync(join(process.cwd(), 'src/app/global-error.tsx'), 'utf-8');
    expect(source).not.toMatch(/next-intl/);
  });

  it('renders with no NextIntlClientProvider in the tree', () => {
    render(<GlobalError error={new Error('boom')} reset={() => {}} />);
    expect(screen.getByText('Something went wrong')).toBeInTheDocument();
  });
});

describe('global-error — never renders the raw error message', () => {
  it('shows the digest when present, never error.message', () => {
    const error = Object.assign(new Error('select * from users where id = 42 failed'), {
      digest: 'abc123',
    });
    render(<GlobalError error={error} reset={() => {}} />);
    expect(screen.getByText(/abc123/)).toBeInTheDocument();
    expect(screen.queryByText(/select \* from users/)).not.toBeInTheDocument();
  });

  it('renders no digest line when the error carries none', () => {
    render(<GlobalError error={new Error('sensitive internal detail')} reset={() => {}} />);
    expect(screen.queryByText(/Reference:/)).not.toBeInTheDocument();
    expect(screen.queryByText(/sensitive internal detail/)).not.toBeInTheDocument();
  });
});

describe('global-error — recovery action', () => {
  it('calls reset when "Try again" is clicked', async () => {
    const reset = vi.fn();
    const { getByText } = render(<GlobalError error={new Error('boom')} reset={reset} />);
    getByText('Try again').click();
    expect(reset).toHaveBeenCalledOnce();
  });
});
