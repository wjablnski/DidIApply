import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DESKTOP_QUERY, useIsDesktop } from './breakpoint';

/**
 * jsdom implements no `matchMedia` at all, so every test below installs its
 * own stub rather than relying on a global one — there is nothing to fall
 * back to, which is also why the hook's server snapshot can never be sourced
 * from this API.
 */
class FakeMediaQueryList implements Pick<MediaQueryList, 'matches' | 'media' | 'addEventListener' | 'removeEventListener'> {
  matches: boolean;
  media = DESKTOP_QUERY;
  private listeners = new Set<EventListenerOrEventListenerObject>();

  constructor(matches: boolean) {
    this.matches = matches;
  }

  addEventListener(_type: string, listener: EventListenerOrEventListenerObject): void {
    this.listeners.add(listener);
  }

  removeEventListener(_type: string, listener: EventListenerOrEventListenerObject): void {
    this.listeners.delete(listener);
  }

  set(matches: boolean): void {
    this.matches = matches;
    const event = { matches } as MediaQueryListEvent;
    this.listeners.forEach((listener) => {
      if (typeof listener === 'function') listener(event);
      else listener.handleEvent(event);
    });
  }

  get listenerCount(): number {
    return this.listeners.size;
  }
}

function stubMatchMedia(initial: boolean) {
  const mql = new FakeMediaQueryList(initial);
  vi.stubGlobal('matchMedia', vi.fn().mockReturnValue(mql));
  return mql;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('useIsDesktop', () => {
  it('reflects a matching query as desktop', () => {
    stubMatchMedia(true);
    const { result } = renderHook(() => useIsDesktop());
    expect(result.current).toBe(true);
  });

  it('reflects a non-matching query as narrow', () => {
    stubMatchMedia(false);
    const { result } = renderHook(() => useIsDesktop());
    expect(result.current).toBe(false);
  });

  it('re-renders when the media query changes after mount', () => {
    const mql = stubMatchMedia(true);
    const { result } = renderHook(() => useIsDesktop());
    expect(result.current).toBe(true);

    act(() => mql.set(false));
    expect(result.current).toBe(false);

    act(() => mql.set(true));
    expect(result.current).toBe(true);
  });

  it('unsubscribes on unmount, leaving no leaked listener', () => {
    const mql = stubMatchMedia(true);
    const { unmount } = renderHook(() => useIsDesktop());
    expect(mql.listenerCount).toBe(1);

    unmount();
    expect(mql.listenerCount).toBe(0);
  });

  it('queries the sm breakpoint', () => {
    const spy = vi.fn().mockReturnValue(new FakeMediaQueryList(true));
    vi.stubGlobal('matchMedia', spy);
    renderHook(() => useIsDesktop());
    expect(spy).toHaveBeenCalledWith(DESKTOP_QUERY);
  });
});
