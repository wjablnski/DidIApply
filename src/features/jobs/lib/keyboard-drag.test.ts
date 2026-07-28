import { describe, expect, it } from 'vitest';

import { nextColumnLeft, type ColumnBounds } from './keyboard-drag';

/**
 * Six 100-wide columns with a 10 gap, laid out from x=0 — the board's shape,
 * shrunk to numbers that are easy to check by hand.
 */
const COLUMNS: ColumnBounds[] = [
  { id: 'saved', left: 0, width: 100 },
  { id: 'applied', left: 110, width: 100 },
  { id: 'interviewing', left: 220, width: 100 },
  { id: 'offer', left: 330, width: 100 },
  { id: 'rejected', left: 440, width: 100 },
  { id: 'ghosted', left: 550, width: 100 },
];

/** A card sitting centred in the column at `index`. */
const cardIn = (index: number, width = 92) =>
  COLUMNS[index].left + COLUMNS[index].width / 2 - width / 2;

describe('nextColumnLeft', () => {
  it('moves one column per press, not 25px', () => {
    // The whole point: from `saved`, one ArrowRight lands the card centred on
    // `applied` — the behaviour dnd-kit's 25px default needs four presses for.
    expect(nextColumnLeft(COLUMNS, cardIn(0), 92, 1)).toBe(114);
  });

  it('steps left as well', () => {
    expect(nextColumnLeft(COLUMNS, cardIn(3), 92, -1)).toBe(cardIn(2));
  });

  it('centres the card on the target column', () => {
    const left = nextColumnLeft(COLUMNS, cardIn(1), 92, 1);
    expect(left).not.toBeNull();
    // Card centre === column centre, which is what maximises the overlap
    // `rectIntersection` scores.
    expect((left as number) + 92 / 2).toBe(COLUMNS[2].left + COLUMNS[2].width / 2);
  });

  it('centres a card that is wider than the column too', () => {
    const left = nextColumnLeft(COLUMNS, cardIn(0, 140), 140, 1);
    expect((left as number) + 140 / 2).toBe(COLUMNS[1].left + COLUMNS[1].width / 2);
  });

  it('returns null at the right edge instead of wrapping', () => {
    // Wrapping would send a card from `ghosted` to `saved` on a nudge, and the
    // board has no undo.
    expect(nextColumnLeft(COLUMNS, cardIn(5), 92, 1)).toBeNull();
  });

  it('returns null at the left edge instead of wrapping', () => {
    expect(nextColumnLeft(COLUMNS, cardIn(0), 92, -1)).toBeNull();
  });

  it('returns null when no column is registered', () => {
    expect(nextColumnLeft([], 0, 92, 1)).toBeNull();
  });

  it('sorts by position, not by registration order', () => {
    const shuffled = [COLUMNS[4], COLUMNS[0], COLUMNS[2], COLUMNS[1], COLUMNS[5], COLUMNS[3]];
    expect(nextColumnLeft(shuffled, cardIn(0), 92, 1)).toBe(nextColumnLeft(COLUMNS, cardIn(0), 92, 1));
  });

  it('answers by nearest centre when the card straddles a gap', () => {
    // Centre at 100 — inside no column at all (the gap runs 100→110), but 50
    // from `saved`'s centre and 60 from `applied`'s. Containment would have no
    // answer here; nearest centre says `saved`, so one step right gives
    // `applied`.
    const straddling = 100 - 92 / 2;
    expect(nextColumnLeft(COLUMNS, straddling, 92, 1)).toBe(cardIn(1));
  });

  it('resolves an exact centre tie to the earlier column', () => {
    // Dead between `saved` (centre 50) and `applied` (centre 160): 105.
    const tied = 105 - 92 / 2;
    // Earlier column wins, so stepping right gives `applied`, deterministically.
    expect(nextColumnLeft(COLUMNS, tied, 92, 1)).toBe(cardIn(1));
  });

  it('is reversible — right then left returns the card where it started', () => {
    const start = cardIn(2);
    const right = nextColumnLeft(COLUMNS, start, 92, 1) as number;
    expect(nextColumnLeft(COLUMNS, right, 92, -1)).toBe(start);
  });

  it('walks the whole board one press at a time', () => {
    let left = cardIn(0);
    const visited = [left];
    for (let i = 0; i < 5; i += 1) {
      left = nextColumnLeft(COLUMNS, left, 92, 1) as number;
      visited.push(left);
    }
    expect(visited).toEqual(COLUMNS.map((_, index) => cardIn(index)));
    expect(nextColumnLeft(COLUMNS, left, 92, 1)).toBeNull();
  });

  it('handles a single column by refusing to move in either direction', () => {
    expect(nextColumnLeft([COLUMNS[0]], cardIn(0), 92, 1)).toBeNull();
    expect(nextColumnLeft([COLUMNS[0]], cardIn(0), 92, -1)).toBeNull();
  });
});
