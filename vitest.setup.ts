import '@testing-library/jest-dom/vitest';

/**
 * jsdom implements neither observer the animated primitives rely on, so any
 * component wrapping content in `<Reveal>` throws on mount without these
 * (`ReferenceError: IntersectionObserver is not defined`).
 *
 * The stub reports the target as **already intersecting**, which is the state
 * tests care about: content that has revealed. A stub that never fires would
 * leave every scroll-triggered section "hidden" and quietly turn assertions
 * about rendered copy into assertions about an animation that never ran.
 */
class ImmediateIntersectionObserver implements IntersectionObserver {
  readonly root = null;
  readonly rootMargin = '';
  readonly thresholds: ReadonlyArray<number> = [];

  constructor(private readonly callback: IntersectionObserverCallback) {}

  observe(target: Element): void {
    this.callback(
      [{ isIntersecting: true, target, intersectionRatio: 1 } as IntersectionObserverEntry],
      this,
    );
  }

  unobserve(): void {}
  disconnect(): void {}
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
}

class NoopResizeObserver implements ResizeObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

/**
 * jsdom implements no `matchMedia` at all, and `useIsDesktop` (Spec 29 §3.3)
 * reads it via `useSyncExternalStore` on every render of `<Board />` — not
 * just the breakpoint module's own tests. Defaulting to "matches" keeps every
 * existing test on the desktop layout it has always exercised; a narrow-layout
 * test installs its own stub with `vi.stubGlobal('matchMedia', ...)`, which
 * `vi.unstubAllGlobals()` then reverts back to this one.
 */
class StubMediaQueryList
  implements Pick<MediaQueryList, 'matches' | 'media' | 'addEventListener' | 'removeEventListener'>
{
  matches = true;
  constructor(readonly media: string) {}
  addEventListener(): void {}
  removeEventListener(): void {}
}

function stubMatchMedia(media: string): MediaQueryList {
  return new StubMediaQueryList(media) as unknown as MediaQueryList;
}

globalThis.IntersectionObserver ??= ImmediateIntersectionObserver;
globalThis.ResizeObserver ??= NoopResizeObserver;
globalThis.matchMedia ??= stubMatchMedia;
