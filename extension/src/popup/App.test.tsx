import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

import { DEFAULT_SETTINGS } from '../shared/settings';
import { resolveApiBase } from '../shared/api-base';

/**
 * Spec 26 §4.1 — the popup's signed-in branch used to state *"signed in"* and
 * offer nothing that could change it.
 *
 * The control it gained is deliberately a **navigation**, not a sign-out: the
 * extension stores no session (it authenticates with the web app's cookie), so
 * there is nothing here to clear, and a remote sign-out ingress would make
 * Spec 17 §7's "hold — a revoked session is indistinguishable from an expired
 * one" reasoning stale. These two assertions are what keep the honest version
 * from quietly becoming the dishonest one: the account line renders, and the
 * button opens `/settings` **on the resolved API origin** rather than a literal.
 */

const tabsCreate = vi.fn();
const storageGet = vi.fn();

const sendMessage = vi.fn(async (message: { type: string }) => {
  switch (message.type) {
    case 'GET_AUTH_STATE':
      return { type: 'AUTH_STATE', payload: { signedIn: true, email: 'ada@example.com' } };
    case 'GET_SETTINGS':
      return { type: 'SETTINGS_CHANGED', payload: DEFAULT_SETTINGS };
    case 'GET_QUEUE_STATE':
      return { type: 'QUEUE_STATE', payload: { pending: 0, blockedOnAuth: false } };
    default:
      // Including `CAPTURE_ACTIVE_PAGE`: there is no page under the popup here,
      // so the preview settles on "no posting" and the account row still renders.
      return { type: 'ERROR', payload: { message: 'no active page' } };
  }
});

vi.mock('../shared/messaging', () => ({ sendMessage: (m: { type: string }) => sendMessage(m) }));

beforeEach(() => {
  vi.clearAllMocks();
  // Polish is the default locale, so the language is pinned rather than assumed —
  // a test naming English copy would otherwise silently never find its target.
  storageGet.mockResolvedValue({ 'didiapply.locale': 'en' });
  vi.stubGlobal('chrome', {
    storage: { sync: { get: storageGet, set: vi.fn().mockResolvedValue(undefined) } },
    tabs: { create: tabsCreate },
  });
});

describe('popup account row', () => {
  it('names the signed-in account and opens settings on the resolved origin', async () => {
    const { App } = await import('./App');
    render(<App />);

    // `findBy*` throws when the node never appears, so its resolution *is* the
    // assertion — `toBeInTheDocument` is jest-dom, which the extension's
    // tsconfig does not pull in.
    expect(await screen.findByText('Signed in as ada@example.com')).toBeTruthy();

    const button = await screen.findByRole('button', { name: 'Manage account' });
    button.click();

    // The origin comes from `api-base.ts` — the same resolution the manifest's
    // `host_permissions` uses, so the two can never disagree. Asserted through
    // that function rather than against a literal, so a build pointed at a
    // deployment still tests the wiring instead of failing on the hostname.
    const base = resolveApiBase(import.meta.env.VITE_API_BASE as string | undefined);
    expect(tabsCreate).toHaveBeenCalledWith({ url: `${base}/settings` });
  });
});
