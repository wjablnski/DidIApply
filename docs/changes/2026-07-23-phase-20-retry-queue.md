# Phase 20 — Failed-capture retry queue

**Date:** 2026-07-23
**Spec:** [17 — Failed-capture Retry Queue](../specs/17-capture-retry-queue.md)
**Backlog:** [3.2](../backlog.md#tier-3--capture-reach-and-reliability)
**Branch:** `feat/phase-20-retry-queue`

---

## What was broken

[`callParseJob`](../../extension/src/background/api.ts) ended its `catch` with a `network_error`
result, and that was the end of the capture. Nothing retried it, nothing remembered it.

The reason that matters more than it looks: on the Phase 7 auto-capture path **nobody is watching**.
The save fires from a click on *Apply*, **during a navigation**, from a page the user is in the act of
leaving. Metro tunnel, flaky café Wi-Fi, a session that expired overnight, the service worker torn
down mid-`fetch` — the moment capture matters most is the moment it is least reliable, and the failure
was completely silent. The user finds out days later, by not finding the job on their board.

## What ships

A durable queue in `chrome.storage.local`, drained on the next service-worker wake.

### The engine is pure, so every decision is tested

[`background/queue.ts`](../../extension/src/background/queue.ts) takes its storage adapter, clock, id
generator, `parseJob` and auth reading as injected deps — the same shape that makes `api.ts` testable
with no network. 39 colocated tests cover every case Spec 17 §9 lists; the chrome glue in
`service-worker.ts` stays excluded from the gate because it now contains nothing but wiring.

### Retrying a request the server *answered* is a duplicate, not resilience

The classification is the heart of it (§3): `network_error` / `status: 0` and `5xx` and `429` retry;
`400 invalid_request` and `422 unparseable_content` **never** do, because they will be rejected
identically forever and a queue that only grows is a queue nobody trusts; `401` is neither — it
**holds**, without burning an attempt, because the capture is good and the session is not.

### `duplicate_job` is a success

The dangerous case is not the failed request. It is the one that **succeeded on the server while the
response never came back**, because the worker was torn down by the navigation: the extension sees
`network_error`, the row is already in the database, and a naive retry would be a second save.

We are safe by construction, and the code says why out loud: `uniq_jobs_user_url` makes the insert
idempotent per `(user_id, url)`, the route already maps `23505` to `duplicate_job`, and this spec
treats that code as **success** — the entry is removed and no error is surfaced. The user wanted the
job on their board; it is on their board. This is the one place `duplicate_job` is not an error, and
the reason it has to be a *distinct code* rather than a generic 409 message.

### Ordering, backoff and the two locks

FIFO by `enqueuedAt`, **serially, one entry at a time** — a parallel drain of ten entries is a burst
against the same limiter Phase 10 built. Backoff is exponential with ±20% jitter from a `BACKOFF_MS`
table (~1 min, 5, 15, 60, 6 h), stored as an **absolute `nextAttemptAt`** because the worker does not
survive to hold a timer. A `429` overrides the table with the server's `Retry-After`, which
`callParseJob` now surfaces (it previously discarded the header).

Two separate guards, and they are not the same guard:

- a module-level `draining` flag, which is sufficient because only one service-worker instance exists
  per extension;
- **one serialized read-modify-write chain** through which every mutation passes. Without it, two
  concurrent `storage.local.set` calls built from the same snapshot silently lose one of them — an
  entry enqueued mid-drain would simply vanish. Both are keyed per storage adapter via a `WeakMap`,
  which is the right granularity in production (one worker, one adapter) and gives each test its own
  lock with no reset hook.

The chain is kept alive with `run.catch(() => undefined)`: one rejected link must not wedge every
later mutation.

### Whose captures are these?

The extension authenticates with the user's session cookie, so a queued capture drained after a
*different* account signed in would be written to the wrong person's board — a data-leak-shaped bug,
not a rough edge. Every entry carries the signed-in email at enqueue time. At drain: match → send;
**differs → discard silently** and never tell the current user it existed, because it is not theirs to
know about; signed out → **hold** without incrementing attempts or expiring early; no account known at
enqueue time (the capture failed before one could be read) → hold, then bind to the first account that
drains it. Never guess.

**Not wired: "clear the queue on explicit sign-out."** The extension has no sign-out control — sign-out
happens in the web app — and the only thing the extension can observe is *the session stopped working*,
which is indistinguishable from an expired one. Clearing there would delete exactly the captures §7
says to **hold**. `clearQueue` exists and is tested; the account stamp is what actually protects the
data, and it protects it whether or not anyone pressed a button.

### Caps, because a queue that only grows is not a queue

`MAX_QUEUE = 50` dropping the **oldest** first (a 51st capture matters more than a three-week-old one),
a `TTL_DAYS = 14` sweep on every drain, and `MAX_ATTEMPTS = 5`. An entry that exhausts either is
removed and counted as **failed**, not kept as a permanent grievance.

### It has to be visible

A silent queue is the same product failure as a silent drop, one step later.

- **Badge** — `chrome.action.setBadgeText` shows the pending count, cleared when the queue empties.
- **Popup** — a block above quick-save: the count, a one-line reason, and **Retry now**. It sits
  *outside* the auth branch on purpose, because "sign in and we'll send them" is precisely the sentence
  a signed-out user with three queued captures needs to see.
- **Copy is a diagnosis, not a shrug.** *You're offline*, *sign in*, *the server asked us to slow down*
  and *the server had a problem* are four different situations with four different next actions.
  The mapping lives in [`shared/queue-copy.ts`](../../extension/src/shared/queue-copy.ts) — a tested
  pure function, not a ternary in a `.tsx` the coverage gate excludes — and it puts sign-in **ahead of
  every other diagnosis**, because whatever the last error was, it is not the reason nothing is moving.
- **ICU plurals in both catalogs.** Polish has three plural forms and string concatenation gets them
  wrong.
- The block deliberately does **not** wear the green/amber/red trio: that is ghost risk (Spec 07), and
  a pending errand is not a risky posting.

## Two details worth writing down

**`alarms.create` REPLACES.** The alarm is scheduled only while the queue is non-empty (§5) — but
creating it on every drain would reset its period each time and the periodic tick would never actually
fire. The glue now creates it only when `alarms.get` comes back empty.

**A numeric `Retry-After` is delta-seconds and nothing else.** The first implementation fell through to
`Date.parse` when the numeric branch declined, which meant a malformed `-5` "parsed" as a date and
invented a wait. `parseRetryAfter` now decides at the numeric branch: finite and negative is
*unparseable*, not a date.

## Files

| File | Change |
| --- | --- |
| `extension/src/background/queue.ts` | **New.** The engine — classification, enqueue, drain, state, caps, locks. |
| `extension/src/background/queue.test.ts` | **New.** 39 tests, every Spec 17 §9 case. |
| `extension/src/shared/queue-copy.ts` + test | **New.** Which sentence the popup shows. |
| `extension/src/background/api.ts` | `retryAfterMs` on the result; `parseRetryAfter` exported and tested. |
| `extension/src/background/router.ts` | `SAVE_JOB` hands every failure to the queue; `GET_QUEUE_STATE` / `DRAIN_QUEUE_NOW`. |
| `extension/src/background/service-worker.ts` | Storage adapter, drain triggers, badge, alarm. |
| `extension/src/shared/messages.ts` | `QueueState`; the new types in the unions **and** the `*_TYPES` arrays. |
| `extension/src/popup/App.tsx` | The queue block; `queued` distinguishes "kept for later" from "couldn't save". |
| `extension/manifest.config.ts` | `alarms` permission — not a host permission, so the install prompt is unchanged. |
| `src/i18n/messages/{pl,en}.json` | `popup.queue.*`. |

## Verification

- `npm run typecheck` ✅ · `npm run lint` ✅ · `npm run test:coverage` ✅ (818 tests, 99.32% statements)
  · `npm run build:ext` ✅
- **Manual, offline:** still to be run by the user against a reloaded unpacked build — capture with the
  network off, restore it, confirm the job lands **once**. The `duplicate_job`-is-success path is what
  makes "once" true, and it is exercised in the unit tests; the end-to-end confirmation is the last
  box in Spec 17 §10.
