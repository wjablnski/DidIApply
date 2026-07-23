# Spec 17 — Failed-capture Retry Queue

**Status:** 🟢 Approved — implementation may begin
**Phase:** 20
**Backlog item:** [3.2](../backlog.md#tier-3--capture-reach-and-reliability)
**Depends on:** [Spec 03](03-extension-architecture.md) (messaging, background SW), [Spec 02](02-api-parse-job.md) (the ingress)
**Related:** [Spec 18](18-duplicate-detection.md) — the unique index is this spec's idempotency net

---

## 1. Goal

[`callParseJob`](../../extension/src/background/api.ts) ends its `catch` with:

```ts
return { ok: false, status: 0, error: { code: 'network_error', message: 'Network request failed.' } };
```

and that is the end of the capture. Nothing retries it, nothing remembers it, and on the
auto-capture path there is **nobody watching**: the save fires from a click on *Apply*, **during a
navigation**, from a page the user is in the act of leaving. Metro tunnel, flaky café Wi-Fi, a
session that expired overnight, the service worker torn down mid-`fetch` — the moment capture
matters most is the moment it is least reliable, and the failure is completely silent.

This spec adds a **durable queue in `chrome.storage.local`, drained on the next service-worker
wake**: a capture that cannot be saved now is saved later, or it is reported. Never dropped in
silence.

---

## 2. Where the queue sits

Enqueue at exactly one point: [`router.ts`](../../extension/src/background/router.ts)'s `SAVE_JOB`
handler, on a **retryable** failure (§3). Not in `api.ts` — that module stays the pure HTTP caller
with an injected `fetch`, which is what makes it testable. Not in the content script — it is about to
be destroyed by the navigation; that is the whole problem.

New pure module `extension/src/background/queue.ts`, with **storage and clock injected** the way
`fetch` is injected into `api.ts`:

```ts
export interface QueueEntry {
  id: string;              // crypto.randomUUID()
  payload: ParseJobRequest;
  account: string;         // the signed-in email at enqueue time — see §7
  enqueuedAt: string;      // ISO
  attempts: number;
  nextAttemptAt: string;   // ISO — backoff, §5
  lastError?: { code: string; message: string };
}
```

`chrome.storage.**local**`, never `sync`. A queue entry holds the job draft — the description, the
salary, the URL of a page the user was reading — and `sync` would replicate that to every browser
they are signed into, on top of an 8 KB per-item limit it would blow through immediately.

---

## 3. What is retryable, and what must never be retried

Retrying a request the server *answered* is not resilience, it is a duplicate. The classification:

| Outcome | Retry? | Why |
| --- | --- | --- |
| `status: 0` / `network_error` | **Yes** | Offline or the SW died mid-flight. The canonical case. |
| `5xx` | **Yes** | Server-side transient. |
| `429` `rate_limited` | **Yes**, after `Retry-After` | The server told us exactly when; honour it (§5). |
| `401` `unauthenticated` | **Yes, but held** | The capture is good, the session is not. Do not burn attempts on it — see §7. |
| `400` `invalid_request` | **Never** | Zod rejected the shape. It will be rejected identically forever. |
| `422` `unparseable_content` | **Never** | The page had no title/company. Retrying re-sends the same page. |
| `409` `duplicate_job` | **Never — and it counts as success** | See §4. |

A non-retryable failure is **dropped from the queue and reported**, not kept forever. A queue that
only grows is a queue nobody trusts.

---

## 4. The retry that already succeeded

The dangerous case is not the failed request — it is the one that **succeeded on the server while
the response never came back**, because the service worker was torn down by the navigation. The
extension sees `network_error`; the row is already in the database.

We are safe by construction, and it is worth saying why: `uniq_jobs_user_url` makes the insert
idempotent per `(user_id, url)`, and the route already maps `23505` to `duplicate_job`. So a drained
retry of an already-saved capture returns `duplicate_job` — which this spec treats as **success**:
the entry is removed and no error is surfaced. The user wanted the job on their board; it is on their
board.

This is the one place `duplicate_job` is not an error, and the reason it must be a *distinct code*
rather than a generic 409 message.

---

## 5. Draining: when, in what order, and never twice at once

**Triggers** (all of them cheap, none of them a poll loop):

1. Service-worker startup — `chrome.runtime.onStartup` and `onInstalled`.
2. Any inbound message that wakes the worker (the user opened the popup, the content script scanned).
3. A `chrome.alarms` alarm, scheduled **only while the queue is non-empty** and cleared when it
   empties. This adds the `alarms` permission to the manifest — not a host permission, so it does not
   change what the install prompt says about site access.

**Order:** FIFO by `enqueuedAt`. **Serially, one entry at a time** — a parallel drain of ten entries
is a burst against the same rate limiter Phase 10 built.

**Backoff:** exponential with jitter from a `BACKOFF_MS` table — roughly 1 min, 5, 15, 60, 6 h —
capped at `MAX_ATTEMPTS = 5`, stored as an absolute `nextAttemptAt` because the worker does not
survive to hold a timer. A `429` overrides the table with the server's `Retry-After`, which means
`callParseJob` must start surfacing that header (it currently discards it).

**Never twice at once:** only one service-worker instance exists per extension, so a module-level
`draining` boolean is a sufficient lock — *provided* every queue mutation goes through one
serialized read-modify-write chain in `queue.ts`. Two concurrent `storage.local.set` calls built from
the same snapshot silently lose one of them.

**Caps:** `MAX_QUEUE = 50` entries (oldest dropped first — a 51st capture matters more than a
three-week-old one) and a `TTL_DAYS = 14` sweep on every drain. An entry that exhausts `MAX_ATTEMPTS`
or its TTL is removed and counted as failed, not kept as a permanent grievance.

---

## 6. The user has to be able to see it

A silent queue is the same product failure as a silent drop, one step later.

- **Badge.** `chrome.action.setBadgeText` shows the pending count (no permission needed). It clears
  when the queue empties.
- **Popup.** A block above the quick-save control: *"3 captures waiting to sync"*, the reason for the
  most recent failure in one line, and **Retry now**. It is the only manual control this spec adds,
  and it exists because "waiting" with no way to push is infuriating.
- **Copy is a diagnosis, not a shrug.** "You're offline — we'll save these when you're back" and
  "Sign in to save 3 captures" are different sentences, and the queue already knows which one applies.
- Localised through the shared catalogs (`use-intl`, Spec 06). ICU plurals — Polish has three forms
  and string concatenation gets them wrong.

New message types, added to **both** the union **and** its `*_TYPES` array in
[`messages.ts`](../../extension/src/shared/messages.ts) (the runtime guard reads the array, so a
type-only addition compiles and is then rejected at runtime):

- Outbound: `GET_QUEUE_STATE`, `DRAIN_QUEUE_NOW`
- Inbound: `QUEUE_STATE` — `{ pending: number; lastError?: { code; message }; blockedOnAuth: boolean }`

---

## 7. Whose captures are these?

The extension authenticates with the user's **session cookie** (`credentials: 'include'`). A queued
capture drained after a *different* account signed in would be written to the wrong person's board —
a real data-leak-shaped bug, not a rough edge.

So every entry is stamped with `account`, the signed-in email the popup already reads via
`GET_AUTH_STATE` and already displays. At drain time:

- **Account matches** → send.
- **Account differs** → **discard the entry** and do not report it to the current user. It is not
  theirs and they must not learn it exists.
- **Signed out** (`401`, or no auth state) → **hold**: do not send, do not increment `attempts`, do
  not expire early. Surface `blockedOnAuth` so the popup says *sign in*. The next successful sign-in
  triggers a drain.
- **No account known at enqueue time** (the capture failed before we could read one) → hold as
  above, and bind it to the first account that drains it. Never guess.

The queue is cleared on explicit sign-out.

---

## 8. What this spec does not do

- **No background re-scraping.** The queue replays the draft it already holds. It never re-opens the
  page — the posting may have changed or been taken down, and re-reading it later would record
  something the user never saw.
- **No cross-device queue.** `local`, not `sync`, per §2.
- **No server-side dedupe beyond the unique index.** Cross-board duplicates are
  [Spec 18](18-duplicate-detection.md).

---

## 9. Testing (the 85% gate applies)

`queue.ts` is pure — storage adapter, clock and `callParseJob` all injected — so it is fully unit
tested, while the chrome glue in `service-worker.ts` stays excluded per
[`vitest.config.ts`](../../vitest.config.ts).

Required cases:

- Enqueue on `network_error`; **no** enqueue on `invalid_request` / `unparseable_content`.
- `duplicate_job` on a drained entry removes it and reports **success** (§4).
- Backoff: `nextAttemptAt` advances per the table; an entry whose time has not come is skipped, not
  attempted; `Retry-After` on a `429` overrides the table.
- `MAX_ATTEMPTS` and TTL both evict, and both count as failed.
- `MAX_QUEUE` drops the **oldest** entry, not the newest.
- Account mismatch discards silently; signed-out holds **without** incrementing `attempts`.
- FIFO order across a mixed queue; a serial drain issues requests one at a time.
- A concurrent double drain does not double-send (the lock) and does not lose an entry (the
  serialized mutation chain).
- `messages.ts`: the new types appear in the `*_TYPES` arrays and pass the runtime guards.

## 10. Definition of done

- [x] `queue.ts` (pure, injected deps) + colocated tests; router enqueues on retryable failures only
- [x] `callParseJob` surfaces `Retry-After`
- [x] `alarms` permission added; alarm scheduled only while the queue is non-empty
- [x] Badge + popup queue block, localised with ICU plurals in both catalogs
- [x] New message types in the unions **and** the `*_TYPES` arrays
- [x] `npm run typecheck`, `npm run test:coverage` (≥85%), `npm run build:ext` all green
- [ ] Manually verified offline: capture with the network off, restore it, confirm the job lands once

> **Amendment (2026-07-23, implementation).** Two things this spec assumed turned out not to hold:
>
> - **"The queue is cleared on explicit sign-out" (§7) is not implemented, on purpose.** The extension
>   has no sign-out control — sign-out happens in the web app — so the only thing the worker can
>   observe is *the session stopped working*, which is indistinguishable from an expired one and is
>   precisely the state §7 tells it to **hold**. Clearing there would delete the captures the spec
>   exists to keep. `clearQueue` is implemented and tested but left unwired; the `account` stamp is
>   the guard that actually protects the data, and it works whether or not anyone pressed a button.
> - **`chrome.alarms.create` replaces an alarm of the same name.** "Scheduled only while the queue is
>   non-empty" (§5) therefore cannot mean *created on every drain* — that resets the period each time
>   and the periodic tick never fires. Create only when `alarms.get` returns nothing.
