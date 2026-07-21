/**
 * Motion tokens — the timing half of the design system (Spec 07 §2.7, Spec 08 §5a).
 *
 * Durations and easings live here rather than inline in components, for the same
 * reason colours live in `globals.css`: a value repeated in eight files drifts in
 * seven of them. Pure data + one helper, so the timing rules are testable without
 * rendering anything.
 *
 * **Every animation in the app moves `transform` and `opacity` only.** Those two
 * are handled by the compositor, so they hold 60 fps and reach the display's
 * refresh rate (120 Hz where the panel offers it) without touching layout or
 * paint. Animating width, height, top or box-shadow puts the work back on the
 * main thread and is what makes an interface feel cheap.
 */

/**
 * A single easing for the whole page — a gentle decelerate. Content arriving
 * should look like it is settling, not like it is being thrown.
 */
export const EASE_OUT = [0.16, 1, 0.3, 1] as const;

/** Seconds. Short enough that a visitor never waits on the animation. */
export const DURATION = {
  /** Entrance of a single element. */
  enter: 0.5,
  /** Hover / tap feedback — must feel instant. */
  feedback: 0.18,
  /** The board-mock card travelling between lanes. */
  demo: 0.9,
} as const;

/** Seconds between consecutive items in a staggered group. */
export const STAGGER_STEP = 0.08;

/** Distance (px) an entering element rises from. Small: this is a hint, not a slide. */
export const RISE = 12;

/**
 * Delay for the `index`-th item of a staggered group.
 *
 * Capped so a long list never leaves its tail invisible for an absurd time — the
 * stagger is a reading cue, and past a handful of items it has already made its
 * point.
 */
export const MAX_STAGGER_DELAY = 0.4;

export function staggerDelay(index: number, step: number = STAGGER_STEP): number {
  if (!Number.isFinite(index) || index <= 0) return 0;
  return Math.min(index * step, MAX_STAGGER_DELAY);
}

/**
 * How far a section must be into the viewport before it reveals, and that it
 * reveals only once. Re-animating on every scroll-by is the thing that makes a
 * page feel restless.
 */
export const VIEWPORT = { once: true, amount: 0.2 } as const;

export interface BurstPiece {
  /** Offset from the origin, in px. */
  x: number;
  y: number;
  /** Degrees of tumble. */
  rotate: number;
}

/**
 * Lay out a confetti burst: `count` pieces spraying out from a point.
 *
 * **Deterministic**, seeded by the celebration's index. `Math.random()` during
 * render is impure — React's compiler rejects it outright — and a pure function
 * is also the only version a test can assert on. Successive seeds still produce
 * visibly different bursts, which is all the randomness is for.
 */
export function burstPieces(count: number, seed: number): BurstPiece[] {
  const pieces: BurstPiece[] = [];
  for (let i = 0; i < Math.max(0, Math.floor(count)); i++) {
    // A cheap integer hash: enough scatter for confetti, no dependency.
    const h = Math.sin((i + 1) * 12.9898 + seed * 78.233) * 43758.5453;
    const jitter = h - Math.floor(h);

    const angle = (i / count) * Math.PI * 2 + (jitter - 0.5) * 0.6;
    const distance = 70 + jitter * 70;
    pieces.push({
      x: Math.round(Math.cos(angle) * distance),
      y: Math.round(Math.sin(angle) * distance),
      rotate: Math.round(jitter * 320 - 160),
    });
  }
  return pieces;
}
