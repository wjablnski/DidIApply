import { describe, expect, it } from 'vitest';

import { cardWindow, OVERSCAN, shouldVirtualize, VIRTUALIZE_ABOVE } from './window';

// A plausible column: a card plus its gap is ~120px, the scroller is ~600px tall.
const ROW = 120;
const VIEWPORT = 600;

describe('cardWindow', () => {
  it('starts at the top with no leading spacer', () => {
    const w = cardWindow(0, VIEWPORT, ROW, 400, 0);
    expect(w.start).toBe(0);
    expect(w.padTop).toBe(0);
    // Five rows fit; the sixth is the one the viewport straddles as soon as the
    // column moves a single pixel.
    expect(w.end).toBe(6);
    expect(w.padBottom).toBe((400 - 6) * ROW);
  });

  it('renders only a slice of a large column', () => {
    const w = cardWindow(1200, VIEWPORT, ROW, 400, OVERSCAN);
    expect(w.start).toBe(4); // row 10, minus the overscan
    expect(w.end).toBe(22); // row 10 + 6 visible + 6 overscan
    expect(w.end - w.start).toBeLessThan(400);
  });

  it('keeps the scrollbar honest at every offset', () => {
    // The spacers are the whole illusion: if their heights plus the rendered rows
    // do not add up to the real column height, the scrollbar lies and scrolling
    // to the bottom lands somewhere other than the last card.
    const total = 400;
    for (let scrollTop = 0; scrollTop <= total * ROW; scrollTop += 137) {
      const w = cardWindow(scrollTop, VIEWPORT, ROW, total);
      expect(w.padTop + (w.end - w.start) * ROW + w.padBottom).toBe(total * ROW);
    }
  });

  it('covers the viewport at every offset', () => {
    // The rendered slice has to reach past the bottom edge, or a scroll leaves a
    // blank strip where the next card should be.
    const total = 400;
    for (let scrollTop = 0; scrollTop + VIEWPORT <= total * ROW; scrollTop += 41) {
      const w = cardWindow(scrollTop, VIEWPORT, ROW, total);
      expect(w.padTop).toBeLessThanOrEqual(scrollTop);
      expect(w.padTop + (w.end - w.start) * ROW).toBeGreaterThanOrEqual(scrollTop + VIEWPORT);
    }
  });

  it('advances the window exactly on a row boundary', () => {
    // One pixel either side of a row: the classic off-by-one, and the one that
    // shows as a card popping in a frame late.
    expect(cardWindow(ROW - 1, VIEWPORT, ROW, 400, 0).start).toBe(0);
    expect(cardWindow(ROW, VIEWPORT, ROW, 400, 0).start).toBe(1);
  });

  it('includes the last card when scrolled to the bottom', () => {
    const total = 400;
    const w = cardWindow(total * ROW - VIEWPORT, VIEWPORT, ROW, total);
    expect(w.end).toBe(total);
    expect(w.padBottom).toBe(0);
    expect(w.start).toBeLessThan(total - 1);
  });

  it('clamps a negative scrollTop from rubber-band scrolling', () => {
    // Elastic overscroll reports a negative offset; unclamped it makes `start`
    // negative, and `slice(-6)` silently renders the *end* of the column.
    expect(cardWindow(-250, VIEWPORT, ROW, 400)).toEqual(cardWindow(0, VIEWPORT, ROW, 400));
  });

  it('renders everything when the viewport has not been measured yet', () => {
    // A scroller reports height 0 on the first render, before layout. A window
    // computed from that mounts nothing and the column comes up blank.
    const w = cardWindow(0, 0, ROW, 400);
    expect(w).toEqual({ start: 0, end: 400, padTop: 0, padBottom: 0 });
  });

  it('renders everything when the row height is not known yet', () => {
    expect(cardWindow(0, VIEWPORT, 0, 400)).toEqual({
      start: 0,
      end: 400,
      padTop: 0,
      padBottom: 0,
    });
  });

  it('never runs past the end of a column shorter than the window', () => {
    const w = cardWindow(0, VIEWPORT, ROW, 3);
    expect(w.start).toBe(0);
    expect(w.end).toBe(3);
    expect(w.padBottom).toBe(0);
  });

  it('returns an empty window for an empty column', () => {
    expect(cardWindow(0, VIEWPORT, ROW, 0)).toEqual({ start: 0, end: 0, padTop: 0, padBottom: 0 });
  });

  it('applies the default overscan when none is given', () => {
    const w = cardWindow(1200, VIEWPORT, ROW, 400);
    expect(w.start).toBe(10 - OVERSCAN);
  });

  it('keeps extra rows mounted beyond both edges', () => {
    const tight = cardWindow(1200, VIEWPORT, ROW, 400, 0);
    const padded = cardWindow(1200, VIEWPORT, ROW, 400, 10);
    expect(padded.start).toBe(tight.start - 10);
    expect(padded.end).toBe(tight.end + 10);
  });
});

describe('shouldVirtualize', () => {
  it('leaves every board this product has today on the plain render path', () => {
    expect(shouldVirtualize(0)).toBe(false);
    expect(shouldVirtualize(VIRTUALIZE_ABOVE)).toBe(false);
  });

  it('windows a column once it is past the threshold', () => {
    expect(shouldVirtualize(VIRTUALIZE_ABOVE + 1)).toBe(true);
    expect(shouldVirtualize(400)).toBe(true);
  });

  it('pins the threshold at 50 cards (Spec 23 §4.1)', () => {
    expect(VIRTUALIZE_ABOVE).toBe(50);
  });
});
