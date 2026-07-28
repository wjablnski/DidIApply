import { expect, test, type Locator, type Page } from '@playwright/test';

/**
 * Keyboard drag-and-drop on the board (Spec 22 §3).
 *
 * [Spec 04 §8](../docs/specs/04-dashboard-ui-ux.md) commits to "DnD has a
 * keyboard alternative", and until this file that commitment was asserted by
 * nothing. It hangs off three things with no other guard: `setActivatorNodeRef`
 * landing on the grip button (the card body carries the pointer listeners, so
 * the two can drift apart while the mouse path still looks perfect), the board's
 * `rectIntersection` fallback (`pointerWithin` returns nothing for a sensor with
 * no pointer), and the drop resolving to a column id. Any of the three can
 * regress in a refactor with every other test still green.
 *
 * Driven against **`/preview`**, for the same reason the a11y gate is: the real
 * board needs a Supabase session e2e does not have (Spec 05 §6). Preview runs
 * the same `DashboardShell` over mock data with mutations short-circuited in the
 * store, which is exactly the layer this test reads.
 *
 * **Everything asserted here is something a user can see** — card titles inside
 * labelled column regions, and the count badges. Never dnd-kit internals,
 * `data-motion` attributes or class names, which would make this a
 * change-detector rather than a guard. There are no fixed waits: Playwright's
 * auto-retrying `expect` only, because a `waitForTimeout` would hide the exact
 * race the test exists to catch.
 *
 * Pointer dragging stays **untested on purpose** (Spec 22 §3.3): synthesising a
 * pointer drag through a real collision-detection pipeline is the classic flaky
 * e2e, and the pointer path is the one a human exercises every day. The keyboard
 * path is the one nobody notices breaking.
 */

// Reduced motion, like every other context in the suite: the board's exit
// animations (`AnimatePresence popLayout`) otherwise keep a removed card in the
// DOM while the assertion runs.
test.use({ contextOptions: { reducedMotion: 'reduce' } });

/** The column regions, left to right, as `BoardColumn`'s `aria-label` renders them. */
const STATUSES = ['Saved', 'Applied', 'Interviewing', 'Offer', 'Rejected', 'Ghosted'] as const;

const DRAG_HANDLE = 'Drag to move';
const ACTIONS = 'Job actions';

/**
 * The card under test: a short, unique title that starts in `Saved` and is not
 * already last there, so "the drop appends" is a claim with something to prove.
 */
const CARD = 'Data Analyst';
const FROM = 'Saved';
const TO = 'Applied';

const column = (page: Page, status: string): Locator =>
  page.getByRole('region', { name: status, exact: true });

/**
 * The card titles in a column, in the order they are rendered.
 *
 * The title is the only *text* button on a card — the grip and the ⋮ menu are
 * icon buttons named by `aria-label`, so their inner text is empty. That makes
 * this a purely accessible query with no reliance on markup.
 */
async function titlesIn(page: Page, status: string): Promise<string[]> {
  const texts = await column(page, status).getByRole('button').allInnerTexts();
  return texts.map((text) => text.trim()).filter(Boolean);
}

/** Every column's cards — the whole board, as one comparable value. */
async function boardState(page: Page): Promise<Record<string, string[]>> {
  const state: Record<string, string[]> = {};
  for (const status of STATUSES) state[status] = await titlesIn(page, status);
  return state;
}

/** A column's count badge. It is the only element in the region that is purely digits. */
const countOf = (page: Page, status: string): Locator =>
  column(page, status).getByText(/^\d+$/);

/**
 * The nth card's control, matched by the position of its title in the column.
 *
 * Cards have no accessible name of their own — a `role="button"` wrapper holding
 * the title button and the menu would be an axe `nested-interactive` violation,
 * which Phase 6 fixed on purpose. So the index is the link between "the card
 * called X" and "its grip".
 */
async function controlFor(
  page: Page,
  status: string,
  title: string,
  name: string,
): Promise<Locator> {
  const index = (await titlesIn(page, status)).indexOf(title);
  expect(index, `"${title}" is not in the ${status} column`).toBeGreaterThanOrEqual(0);
  return column(page, status).getByRole('button', { name, exact: true }).nth(index);
}

const card = (page: Page, title: string): Locator =>
  page.getByRole('button', { name: title, exact: true });

/**
 * Which column the card currently in the air is over, by geometry.
 *
 * While a drag is live the card exists exactly once — its source column dropped
 * it (the gap closes behind it) and the `DragOverlay` carries it — so this is
 * unambiguous, and it is literally what the user is looking at: the floating
 * card sitting over a lane. It is also the direct reading of Spec 22 §3.2's
 * "one press, one column", which dnd-kit's 25 px default step could not satisfy.
 */
async function columnUnderLiftedCard(page: Page, title: string): Promise<string | null> {
  const box = await card(page, title).boundingBox();
  if (!box) return null;
  const centre = box.x + box.width / 2;
  for (const status of STATUSES) {
    const bounds = await column(page, status).boundingBox();
    if (bounds && centre >= bounds.x && centre <= bounds.x + bounds.width) return status;
  }
  return null;
}

/**
 * Lift the card and steer it one column to the right.
 *
 * The two waits are **sync points, not delays**, and both are things a user can
 * see. They are load-bearing: `KeyboardSensor.attach()` registers its keydown
 * listener in a `setTimeout`, so an `ArrowRight` fired immediately after the
 * lift is swallowed by a sensor that is not listening yet — the drag then stays
 * in the air and the drop never happens. A fixed wait would paper over that; an
 * auto-retrying assertion on the board makes each key press land on a state the
 * board has actually reached.
 */
async function liftAndStepRight(page: Page, title: string) {
  const grip = await controlFor(page, FROM, title, DRAG_HANDLE);
  await grip.focus();

  await page.keyboard.press('Space');
  // The lift is real once the card has left its column for the overlay.
  await expect(column(page, FROM).getByRole('button', { name: title, exact: true })).toHaveCount(0);

  await page.keyboard.press('ArrowRight');
  await expect.poll(() => columnUnderLiftedCard(page, title)).toBe(TO);
}

test.beforeEach(async ({ context, page }) => {
  // Polish is the product default, so a test naming English labels would
  // otherwise silently never find its targets.
  await context.addCookies([
    { name: 'NEXT_LOCALE', value: 'en', url: 'http://localhost:3000' },
  ]);
  await page.goto('/preview');
  await expect(page.getByText('preview · mock data')).toBeVisible();
});

test('a keyboard drag moves the card, the badges follow, and the drop appends', async ({
  page,
}) => {
  await expect(countOf(page, FROM)).toHaveText('7');
  await expect(countOf(page, TO)).toHaveText('4');
  await expect(column(page, FROM).getByRole('button', { name: CARD, exact: true })).toBeVisible();

  await liftAndStepRight(page, CARD);
  await page.keyboard.press('Space'); // drop

  // 1. The card moved: it is in the destination region and gone from the source.
  await expect(column(page, TO).getByRole('button', { name: CARD, exact: true })).toBeVisible();
  await expect(column(page, FROM).getByRole('button', { name: CARD, exact: true })).toHaveCount(0);

  // 2. Both badges follow. A drop that landed nowhere looks identical to a no-op
  //    without this.
  await expect(countOf(page, FROM)).toHaveText('6');
  await expect(countOf(page, TO)).toHaveText('5');

  // 3. The drop appends (Spec 04 §3.4a — drops always land at the column's end).
  const destination = await titlesIn(page, TO);
  expect(destination[destination.length - 1]).toBe(CARD);
});

test('the ⋮ menu produces the same board as the keyboard drag', async ({ page }) => {
  // The invariant Phase 12 settled on, and the reason the ⋮ menu is allowed to be
  // the primary accessible path: the two paths must agree.
  await liftAndStepRight(page, CARD);
  await page.keyboard.press('Space');
  await expect(column(page, TO).getByRole('button', { name: CARD, exact: true })).toBeVisible();
  const afterDrag = await boardState(page);

  // A reload resets the preview store, so the menu path starts from the same board.
  await page.reload();
  await expect(page.getByText('preview · mock data')).toBeVisible();
  const before = await boardState(page);
  expect(afterDrag).not.toEqual(before);

  const actions = await controlFor(page, FROM, CARD, ACTIONS);
  await actions.click();
  // The menu is portalled out of the column, so it is queried from the page.
  await page.getByRole('menuitem', { name: TO, exact: true }).click();
  await expect(column(page, TO).getByRole('button', { name: CARD, exact: true })).toBeVisible();
  // The card is only *gone* from the source once its exit finishes — the drag
  // path emptied that column back at the lift, so waiting here is what makes the
  // two snapshots comparable rather than a race.
  await expect(column(page, FROM).getByRole('button', { name: CARD, exact: true })).toHaveCount(0);

  expect(await boardState(page)).toEqual(afterDrag);
});

test('Escape cancels a lift and leaves the board untouched', async ({ page }) => {
  // Cancel-restores is the behaviour a half-wired sensor most often gets wrong.
  const before = await boardState(page);

  // Steered all the way onto `Applied` first, so the cancel has a real move to
  // undo rather than passing because the drag never started.
  await liftAndStepRight(page, CARD);
  await page.keyboard.press('Escape');

  await expect(column(page, FROM).getByRole('button', { name: CARD, exact: true })).toBeVisible();
  await expect(countOf(page, FROM)).toHaveText('7');
  await expect(countOf(page, TO)).toHaveText('4');
  expect(await boardState(page)).toEqual(before);
});
