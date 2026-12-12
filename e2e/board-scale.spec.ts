import { expect, test, type Locator, type Page } from '@playwright/test';

/**
 * The board at scale (Spec 23 §4.5).
 *
 * Virtualization is the one part of Phase 25 whose failure mode is invisible in
 * unit tests: `cardWindow` can be perfectly correct while the column is wired to
 * it wrongly — a scroller that never measures, spacers that do not add up, a
 * count badge that follows the *window* instead of the store. Each of those
 * leaves a board that looks fine at seven cards and lies at four hundred.
 *
 * `/preview?rows=400` gives that column a route (it is preview-only, and the
 * whole route already 404s outside a test build). The assertions are the three
 * §4.5 asks for, and they are deliberately the three that catch the wiring
 * rather than the arithmetic.
 */

test.use({ contextOptions: { reducedMotion: 'reduce' } });

const COLUMN = 'Saved';
const ROWS = 400;

const column = (page: Page, status: string): Locator =>
  page.getByRole('region', { name: status, exact: true });

/** Card titles are the only buttons on a card with text — the grip and ⋮ are icon buttons. */
async function renderedCards(page: Page, status: string): Promise<string[]> {
  const texts = await column(page, status).getByRole('button').allInnerTexts();
  return texts.map((text) => text.trim()).filter(Boolean);
}

test.beforeEach(async ({ context, page }) => {
  await context.addCookies([
    { name: 'NEXT_LOCALE', value: 'en', url: 'http://localhost:3000' },
  ]);
  await page.goto(`/preview?rows=${ROWS}`);
  await expect(page.getByText('preview · mock data')).toBeVisible();
});

test('a 400-card column renders a window, counts the whole column, and reaches its last card', async ({
  page,
}) => {
  // 1. The badge counts the **store**, not the window. This is the invariant most
  //    likely to be broken by wiring virtualization in, and the one a user would
  //    read as "most of my applications are gone".
  await expect(column(page, COLUMN).getByText(/^\d+$/)).toHaveText(String(ROWS));

  // 2. Only a window is rendered. The bound is loose on purpose — the exact size
  //    depends on the measured row height and overscan, and pinning it would make
  //    this a change-detector for `cardWindow`, which has its own unit tests. What
  //    it does catch is the failure that matters: all 400 in the DOM.
  const rendered = await renderedCards(page, COLUMN);
  expect(rendered.length).toBeGreaterThan(0);
  expect(rendered.length).toBeLessThan(60);

  // 3. The last card is reachable. Spacer padding that does not add up leaves the
  //    tail of a column permanently unreachable — the data is there, the user
  //    simply cannot get to it, and nothing else in the suite would notice.
  const last = column(page, COLUMN).getByRole('button', { name: /#400$/ });
  await expect(last).toHaveCount(0);

  // Find the scroller by behaviour rather than by class name: it is the element
  // inside the column that actually overflows.
  const scrollToBottom = () =>
    column(page, COLUMN).evaluate((section) => {
      const scroller = [...section.querySelectorAll<HTMLElement>('div')].find(
        (el) => el.scrollHeight > el.clientHeight + 1,
      );
      if (scroller) scroller.scrollTop = scroller.scrollHeight;
    });

  // Scroll repeatedly rather than once. Cards are not all the same height, so the
  // measured row height is an estimate and the modelled content height moves as
  // new rows mount — one jump to `scrollHeight` can land short of the real end.
  // That is what a wheel does anyway, and the assertion still fails if the tail
  // is genuinely unreachable rather than merely a scroll away.
  await expect(async () => {
    await scrollToBottom();
    await expect(last).toHaveCount(1, { timeout: 1_000 });
  }).toPass({ timeout: 15_000 });

  await expect(last).toBeVisible();
});

test('the unwindowed columns are unaffected by a neighbour virtualizing', async ({ page }) => {
  // Windowing is per column (Spec 23 §4.1). With every column inflated they all
  // virtualize, so this checks the other half: the board is still one row of six
  // labelled lanes, each counting its own store.
  //
  // The badge counts the cards on the board, and archived cards are hidden from
  // it by design (Spec 30 §4.3). `/preview` has an archived fixture, so a
  // column's store is its badge plus its "Show N archived" toggle.
  for (const status of ['Applied', 'Interviewing', 'Offer', 'Rejected', 'Ghosted']) {
    const lane = column(page, status);
    const shown = Number(await lane.getByText(/^\d+$/).textContent());
    const toggle = lane.getByRole('button', { name: /^Show \d+ archived$/ });
    const archived =
      (await toggle.count()) > 0 ? Number((await toggle.textContent())?.match(/\d+/)?.[0]) : 0;
    expect(shown + archived).toBe(ROWS);
  }
});
