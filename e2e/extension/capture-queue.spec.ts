import type { QueueEntry } from '../../extension/src/background/queue';
import { EXTENSION_VERSION } from '../../extension/src/shared/version';
import { JOB_COMPANY, JOB_TITLE, JOB_URL, QUEUE_KEY, expect, serveJobPage, test } from './fixtures';

/**
 * A capture survives a failed save (Spec 22 §4.3, assertion 4).
 *
 * This is the path Phase 20 was built for and the one nothing has ever driven
 * end to end: [Spec 17 §10](../../docs/specs/17-capture-retry-queue.md)'s last
 * unticked box. Every piece is unit-tested — `classifyFailure`, `enqueue`,
 * `queueReason`, the router — and the pieces are joined by five boundaries no
 * unit test crosses: a content script injected by a `matches` pattern, a
 * delegated click, `chrome.runtime.sendMessage` into the worker, a real HTTP
 * round trip, and `chrome.storage.local`. A capture can be lost at any of them
 * with the whole unit suite green.
 *
 * **The save is expected to fail, and no test may make it succeed** (§4.4). The
 * harness has no Supabase session and never gets one — a seeded session or a
 * service-role key here would be a credential in the e2e suite, which is a worse
 * problem than the coverage it buys. `401` is therefore the honest end state,
 * and it happens to be the most interesting one: Spec 17 §3 holds a `401` rather
 * than retrying it, because the capture is good and the session is not.
 */

const APPLY = 'Aplikuj';
/** `popup.queue.queuedForLater`, pl — the in-page toast after a capture is kept. */
const TOAST_QUEUED = /zapisano na później/i;
/** `popup.queue.waiting` at count 1, pl (the ICU `one` form). */
const POPUP_WAITING = '1 oferta czeka na wysłanie';
/** `popup.queue.reasonAuth`, pl — the diagnosis `queueReason` ranks above all others. */
const POPUP_REASON_AUTH = 'Zaloguj się, a wyślemy je automatycznie.';

test('a capture that cannot be saved is queued, badged and explained', async ({
  context,
  page,
  popupUrl,
  serviceWorker,
}) => {
  await serveJobPage(context);
  await page.goto(JOB_URL);
  await expect(page.getByRole('heading', { name: JOB_TITLE })).toBeVisible();

  // Clicking is retried rather than delayed, because "the content script has
  // been injected" is not an event the page exposes — `document_idle` lands
  // some time after `load`. Retrying is safe by construction: `captureNow` sets
  // its one-shot `captured` flag synchronously and keeps it set once the capture
  // is queued, so an extra click after the first success is a no-op and cannot
  // enqueue the same posting twice. (The assertion below proves that.)
  await expect(async () => {
    await page.getByRole('button', { name: APPLY }).click();
    // The toast pierces its own Shadow DOM, which is where the user reads it.
    await expect(page.getByText(TOAST_QUEUED)).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });

  // 1. The capture is durable. `chrome.storage.local` is the whole point of
  //    Spec 17 — a queue in a variable dies with the service worker, which is
  //    torn down by the very navigation auto-capture fires during.
  const queue = await serviceWorker.evaluate(
    async (key) => ((await chrome.storage.local.get(key))[key] ?? []) as QueueEntry[],
    QUEUE_KEY,
  );

  expect(queue).toHaveLength(1);
  const [entry] = queue;
  expect(entry.payload.extracted.title).toBe(JOB_TITLE);
  expect(entry.payload.extracted.company).toBe(JOB_COMPANY);
  // `applied: true` — the capture came from an Apply click, not a popup save.
  expect(entry.payload.applied).toBe(true);
  // The router re-stamps `persist` before queueing; a queued capture that drains
  // without it would be scored and thrown away.
  expect(entry.payload.persist).toBe(true);
  // Spec 21 §4: the version rides the queued payload, so a cross-build drain
  // still attributes the capture to the build whose adapter extracted it.
  expect(entry.payload.extensionVersion).toBe(EXTENSION_VERSION);
  // Spec 17 §3: a `401` **holds**. Waiting fixes nothing about a missing
  // session, so the attempt budget is not spent on it.
  expect(entry.attempts).toBe(0);
  // Spec 17 §7: nobody was signed in, so the entry names no account and binds to
  // whichever account first drains it. Guessing here is how one user's capture
  // reaches another user's board.
  expect(entry.account).toBeNull();

  // 2. It is visible without opening anything — the badge is the only signal a
  //    user gets while the popup is closed.
  const popup = await context.newPage();
  await popup.goto(popupUrl);
  await expect
    .poll(() => popup.evaluate(() => chrome.action.getBadgeText({})))
    .toBe('1');

  // 3. The popup says how many and, more importantly, *why*. "Something went
  //    wrong" would be true and useless; `queueReason` ranks the sign-in cause
  //    first precisely because it is the one the user can act on.
  await expect(popup.getByText(POPUP_WAITING)).toBeVisible();
  await expect(popup.getByText(POPUP_REASON_AUTH)).toBeVisible();
  await expect(popup.getByRole('button', { name: 'Spróbuj teraz' })).toBeVisible();
});
