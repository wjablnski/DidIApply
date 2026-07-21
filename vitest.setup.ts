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

globalThis.IntersectionObserver ??= ImmediateIntersectionObserver;
globalThis.ResizeObserver ??= NoopResizeObserver;
