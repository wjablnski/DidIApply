/**
 * The arithmetic behind a virtualized column (Spec 23 §4).
 *
 * A board column is a fixed-row-height, single-axis scroller we already own, so
 * windowing it is one calculation rather than a dependency: render the slice of
 * cards near the viewport, and stand in for the rest with two spacers so the
 * scrollbar still describes the whole column.
 *
 * Pure and tested on purpose — every way virtualization goes wrong is arithmetic
 * (an off-by-one at the boundary, a zero-height viewport before layout, a column
 * shorter than the window, a negative `scrollTop` from rubber-banding), and none
 * of those are visible in a component test that renders one screenful.
 */

/**
 * Below this many cards in a column, the column renders every card.
 *
 * Every board this product has today is below it, so the shipped render path is
 * untouched and the a11y gate, the keyboard-drag e2e and every existing
 * behaviour still exercise the plain branch. Virtualization is the large-board
 * case, not a rewrite of the small-board one.
 */
export const VIRTUALIZE_ABOVE = 50;

/** Rows kept mounted beyond each edge, so a fast scroll does not show a gap. */
export const OVERSCAN = 6;

export interface CardWindow {
  /** Index of the first rendered card, inclusive. */
  start: number;
  /** Index one past the last rendered card. `slice(start, end)`. */
  end: number;
  /** Pixel spacer standing in for the cards before `start`. */
  padTop: number;
  /** Pixel spacer standing in for the cards after `end`. */
  padBottom: number;
}

/**
 * Which cards a column should render, given where it is scrolled.
 *
 * `rowHeight` is the full per-card stride (card + the gap below it). A
 * non-positive `rowHeight` — or a `viewportHeight` of 0, which is what a
 * scroller reports on the very first render, before layout — falls back to
 * rendering everything: a window computed from a zero viewport would mount
 * nothing at all and the column would come up blank.
 */
export function cardWindow(
  scrollTop: number,
  viewportHeight: number,
  rowHeight: number,
  total: number,
  overscan: number = OVERSCAN,
): CardWindow {
  if (total <= 0) return { start: 0, end: 0, padTop: 0, padBottom: 0 };
  if (rowHeight <= 0 || viewportHeight <= 0) {
    return { start: 0, end: total, padTop: 0, padBottom: 0 };
  }

  // Rubber-band scrolling reports a negative offset; clamping keeps `start` at
  // the top rather than letting it go negative and slice from the end.
  const top = Math.max(0, scrollTop);
  const first = Math.floor(top / rowHeight);
  // `ceil` on the count, +1 for the row the viewport straddles: a window that is
  // one row short leaves a blank strip at the bottom edge on every scroll.
  const visible = Math.ceil(viewportHeight / rowHeight) + 1;

  const start = Math.max(0, first - overscan);
  const end = Math.min(total, first + visible + overscan);

  return {
    start,
    end,
    padTop: start * rowHeight,
    padBottom: (total - end) * rowHeight,
  };
}

/** Whether a column of `total` cards should be windowed at all (§4.1). */
export function shouldVirtualize(total: number, threshold: number = VIRTUALIZE_ABOVE): boolean {
  return total > threshold;
}
