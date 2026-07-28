/**
 * Where an arrow key sends a card that is already in the air (Spec 22 §3.2).
 *
 * dnd-kit's default keyboard coordinate getter moves the dragged rect by a flat
 * **25 px** per arrow press. That is the right default for a freeform canvas and
 * the wrong one for this board: columns are the *only* droppables (Spec 04 §3.4),
 * a card is about as wide as a column, and `rectIntersection` does not hand the
 * card to the next column until it overlaps it more than the one it came from —
 * roughly **four presses**, none of which change anything a user can see. The
 * keyboard path therefore worked while feeling broken, which is exactly the
 * failure Spec 22 §3.1 predicted for the path nobody exercises.
 *
 * So one press moves one column. The arithmetic is here, pure and tested, rather
 * than inline in `board.tsx`, because it is the part that can be wrong in ways a
 * screenshot cannot show.
 *
 * Vertical arrows are deliberately unhandled by the caller: within a column
 * there is nothing to aim at — a drop always lands at the end.
 */

/** A droppable column, reduced to what the step arithmetic needs. */
export interface ColumnBounds {
  id: string;
  left: number;
  width: number;
}

/** `1` steps right, `-1` steps left. */
export type StepDirection = 1 | -1;

/**
 * The dragged card's new `left`, or `null` when there is nowhere to go.
 *
 * `null` at either end rather than wrapping: an `ArrowRight` on the last column
 * jumping a card back to the first would be a destructive move disguised as a
 * nudge, and the user has no undo.
 *
 * "Which column am I over" is answered by **nearest centre**, not containment,
 * so a card whose centre lands in the gap between two columns still has an
 * answer. An exact tie resolves to the earlier column, so the step is
 * deterministic rather than dependent on registration order.
 */
export function nextColumnLeft(
  columns: ColumnBounds[],
  cardLeft: number,
  cardWidth: number,
  direction: StepDirection,
): number | null {
  if (columns.length === 0) return null;

  // Registration order is React's, which is the order the columns mounted — not
  // necessarily the order they are painted in. Sort by position, since "next"
  // means next on screen.
  const ordered = [...columns].sort((a, b) => a.left - b.left || a.id.localeCompare(b.id));

  const cardCentre = cardLeft + cardWidth / 2;
  let current = 0;
  let best = Number.POSITIVE_INFINITY;
  ordered.forEach((column, index) => {
    const distance = Math.abs(column.left + column.width / 2 - cardCentre);
    if (distance < best) {
      best = distance;
      current = index;
    }
  });

  const target = ordered[current + direction];
  if (!target) return null;

  // Centre the card on the target column: the card and the column are close in
  // width, and centring maximises the overlap `rectIntersection` scores, so the
  // drop resolves to the column the user just steered to and not its neighbour.
  return target.left + target.width / 2 - cardWidth / 2;
}
