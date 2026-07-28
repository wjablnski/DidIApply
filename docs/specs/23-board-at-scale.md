# Spec 23 — The Board at Scale

- **Status:** ✅ Implemented (Phase 25) — amendments in §3.5, §4.6 and §4.7
- **Phase:** 25 (Tier 5, item 5.3)
- **Backlog item:** [5.3](../backlog.md#tier-5--engineering-debt-known-and-tracked)
- **Depends on:** [Spec 01](01-database-schema.md) (the `jobs` indexes), [Spec 04](04-dashboard-ui-ux.md) (the board this must not change the behaviour of)
- **Related:** [Spec 13](13-application-timeline.md) (`job_events`, which grows faster than `jobs`), [Spec 14](14-time-analytics.md) (the metrics that need the *whole* log), [Spec 22](22-closing-the-gate.md) (the other half of Phase 25)

---

## 1. Goal

The dashboard loads a user's entire board with one statement:

```ts
supabase.from('jobs').select('*').eq('user_id', user.id).order('created_at', { ascending: false })
```

It is correct at 100 cards. At 2 000 it is wrong in three separate ways, and only one of them is the
one people expect.

**1. It already truncates, silently.** PostgREST applies a default maximum row count (1 000) to a
`select` with no `range`. There is no error and no flag — the response is simply short. A user with
1 200 jobs sees 1 000, and every derived number is quietly wrong with it: the column counts, the
response rate, the median time-to-reply, the "at-risk pursued" insight. This is not a future scaling
concern. It is a **live correctness bug** whose symptom is a number that looks plausible. The same
applies to `job_events`, which is *also* unbounded and grows faster than `jobs` — one row per status
move, several per application.

**2. It ships the biggest column to render the one surface that never shows it.** `description` is
the full text of a job posting: [Spec 16](16-site-adapters.md)'s sampling measured 391–5 231
characters per posting, and Phase 19's `preferRenderedDescription` deliberately made them *longer*.
At 2 000 jobs that is several megabytes serialised into the RSC flight payload on every dashboard
load — to render cards that show a title, a company, a salary and some badges. The only surface that
reads a description is the detail dialog, for **one** job, **after** a click.

**3. It mounts every card.** Each card is a framer-motion `layout` element and a dnd-kit
`useDraggable`. Two thousand of them is two thousand layout subscriptions and drag registrations
whether or not a single one is on screen, which is what turns a scroll into a stutter.

**The goal:** a board that is **complete and correct at any size**, without loading or mounting what
it is not showing — and without changing a single user-visible behaviour.

---

## 2. The shape, and why not the other one

There is an obvious alternative: load a **page per column** and push search into Postgres with
`pg_trgm` + `unaccent`. It is rejected here, and the reason is worth recording because it is the
reason the backlog's own trigger has not fired.

A bounded per-column load moves four things that are currently exact onto server-side aggregates:

- the **count badges** would need a `count` query per column;
- **`appendPosition`** ([`ordering.ts`](../../src/features/jobs/lib/ordering.ts)) computes
  `max(effective) + 1` over the destination column — from a *partial* column it computes a position
  that is not the end, and drops start landing in the middle;
- [Spec 14](14-time-analytics.md)'s metrics are derived from the **whole** event log; a page of it is
  a different, wrong number;
- **search** would have to fold diacritics in Postgres exactly as
  [`normalizeForSearch`](../../src/features/jobs/lib/search.ts) does in TypeScript — including the
  `ł` case, which NFD cannot decompose and which `unaccent` handles under a *different* rule set. Two
  independent implementations of one fold, disagreeing only on Polish input, in a Polish-default
  product.

That is a rearchitecture of the board's correctness guarantees to solve a payload problem. The
payload problem has a smaller answer: **keep the fetch complete, and make it light.** Every
guarantee above survives untouched, because the store still holds every job.

So: **complete-but-light fetch + virtualized columns.**

---

## 3. A light fetch

### 3.1 Project the columns the board actually renders

The board query selects an explicit column list — **everything except `description`**. That single
omission is the whole of the payload win; every other column is a number, an enum, a short string or
a small JSON array, and the board reads all of them.

The list is a named constant next to the query, not an inline string, so there is exactly one place
to update when a column is added.

### 3.2 "Not loaded" must not be spellable as "empty"

Dropping a column from a fetch is a two-line change and a data-loss bug waiting to happen: if the
store holds `description: null` for *not loaded*, and the detail dialog lets a manual job's owner
edit and save, the first save writes `null` over a real description
([`ManualJobUpdate`](../../src/types/job.ts) includes `description`).

So the distinction is carried in the **type**, where it cannot be forgotten:

- [`src/types/job.ts`](../../src/types/job.ts) splits into a plain object schema (`JobFields`) plus
  the two things built from it — `Job` (all fields, refined) and **`BoardJob`** (`JobFields` minus
  `description`, same refinement). The salary refinement is shared, not duplicated.
- The board store, the cards, the columns, search, ordering and analytics all hold **`BoardJob`**.
  None of them referenced `description`; this is a type change, not a behaviour change.
- `Job` keeps its current meaning — a complete row — and stays the type for the parse ingress,
  [`export.ts`](../../src/features/account/lib/export.ts) (which must keep selecting `description`;
  an export missing it is not a copy of the user's data), and the detail dialog once loaded.

A component that has not fetched the description **cannot** produce a `Job`, so it cannot submit an
update that clears one. The compiler enforces what a comment would only ask for.

### 3.3 The description loads on demand

The detail dialog fetches it when it opens, through an RLS-scoped Server Action taking a job id and
returning the description for that row (`auth.uid()` scopes it — no `user_id` is passed, per the
standing rule). Until it resolves, the description region shows the shared skeleton, not an empty
box; a failure shows the ordinary retryable error, not silence.

Edit controls for `description` stay disabled until it has loaded. That is the whole guard against
§3.2's bug at runtime, and it is also just correct: you cannot edit text you have not been shown.

In **preview** mode there is no server. The shell already short-circuits Server Actions there, so it
injects a loader that resolves from `MOCK_JOBS` — the same seam, one more injected function.

### 3.4 Page until the pages run out

Both board queries — `jobs` and `job_events` — page with `.range()` until a page comes back shorter
than the page size. This is what makes the fetch *complete*, which is the property §2 refuses to
trade away.

- **Page size 1 000**, matching PostgREST's own default ceiling — a smaller page would just be more
  round trips for the same rows.
- Pages are fetched **serially** per table, because the offset of page *n+1* is only known once page
  *n* has been counted; the two tables are still fetched **in parallel** with each other, as today.
- The loop carries a `MAX_PAGES` stop. It is not a product limit — no real board reaches it — it
  exists so a misbehaving backend cannot spin a request forever. Hitting it is a bug, and it says so
  in a `console.warn`, the same posture the fail-open limiter takes.
- Ordering stays `created_at desc` **on the query**, and the board's own comparator
  ([`compareForBoard`](../../src/features/jobs/lib/ordering.ts)) still decides what the user sees. A
  stable server-side order is required for paging to be coherent at all — an unordered paged read can
  return the same row twice and miss another.
- Both loops live in one small, **pure, tested** helper taking a fetch-page function, so the paging
  rule is written once and asserted (exact multiple of the page size, short first page, empty result,
  the `MAX_PAGES` stop) rather than duplicated at two call sites.

This is the fix for §1, and it is the part that changes a currently-wrong number into a right one.

### 3.5 Amendment (Phase 25) — the preview seam is one function, not two exports

§3.3 asks preview mode to inject a description loader resolving from `MOCK_JOBS`, and §4.5 asks
`/preview` to accept `?rows=`. Implemented separately, those become two exports the preview page has
to combine correctly and in step — one giving `BoardJob` rows and one giving descriptions, each
independently inflatable, each able to be built from a different row count.

They are instead one function, [`previewBoard(rows)`](../../src/app/preview/mock-jobs.ts), returning
`{ jobs, descriptions }` from a single pass: it inflates once, then splits `description` off each row
into an id-keyed map. The board therefore receives rows shaped **exactly** as the dashboard's
projection produces them (§3.1) — `description` absent, not `null`, which is the distinction §3.2
spends a type on — and the injected loader reads the map beside them. A mismatch between the two is
not something to remember to avoid; there is one source and one traversal.

---

## 4. Virtualized columns

### 4.1 What is virtualized, and what is not

Only the **cards inside a column's scroller** are windowed. Everything else stays exactly as it is:

- the six columns always render — they are the drop targets, and a column that unmounts is a column
  you cannot drop into;
- each column keeps its `<section aria-label>`, its header and its **count badge**;
- the search field, the board summary and the analytics panel are untouched.

Windowing engages only **above a threshold** (`VIRTUALIZE_ABOVE`, 50 cards in a column). Below it —
which is every board this product has today — the render path is byte-for-byte the one that ships
now, so the a11y gate, [Spec 22 §3](22-closing-the-gate.md)'s keyboard-drag test and every existing
behaviour exercise the plain path. Virtualization is a large-board branch, not a rewrite of the
small-board one.

### 4.2 The four invariants it must not break

These are the ways a naive windowing gets it wrong, and each is a test:

1. **Counts come from the data, not the DOM.** `countByStatus` runs over the filtered store. A count
   badge that reports rendered rows is the classic virtualization bug and would read "12" on a column
   of 900.
2. **`appendPosition` comes from the full column.** The drop handler already computes it from the
   store, and it must keep doing so. Computing it from rendered cards would place a dropped card in
   the middle of a long column — the exact failure §2 rejects the bounded-load design over.
3. **Search filters before windowing.** `filterJobs` runs over the whole store; the window is applied
   to its result. Filtering only what is rendered would make search silently miss matches that
   happen to be scrolled away — the worst possible search bug, because it looks like an answer.
4. **Scroll height is honest.** The scroller is sized for all the cards, so the scrollbar reflects
   the real column length and keyboard `Page Down` behaves. Cards are a fixed height by design
   already ([Spec 04](04-dashboard-ui-ux.md)); the window is `floor(scrollTop / rowHeight)` ± an
   overscan.

### 4.3 Drag, keyboard and motion under windowing

- **Pointer drag** is unaffected: you can only drag a card you can see, and a rendered card is a
  normal `useDraggable`.
- **Keyboard drag** is unaffected for the same reason on the pick-up side, and on the drop side
  because the **droppables are the columns**, which are always mounted. This is the second time
  Phase 12's "columns are the only droppables" decision has paid for itself.
- **Exit animations** (`AnimatePresence popLayout`) apply to windowed cards. A card scrolled out of
  the window is unmounted without an exit animation, which is correct — it is off screen.
- Reduced motion is unchanged (it is handled in CSS).

### 4.4 Where the logic lives

The window computation is a **pure module** — `(scrollTop, viewportHeight, rowHeight, total,
overscan) → { start, end, padTop, padBottom }` — colocated with tests and inside the 85% gate. The
component wiring is view layer and excluded, like every other `.tsx`. The bugs in virtualization are
arithmetic (off-by-one at the boundary, a zero-height viewport before layout, `total < window`,
negative scroll from rubber-banding), and arithmetic is exactly what a pure module pins.

No virtualization dependency is added. The requirement is a fixed-row-height single-axis window
inside a scroller we already own; that is the arithmetic above, and a library would bring its own
DnD and motion interactions to reconcile.

### 4.5 Making the large path testable

`/preview` accepts an optional `?rows=<n>` (clamped, preview-only, ignored in production the same way
the whole route is) that repeats the mock set up to `n` cards. It exists so the virtualized path has
a route: one e2e asserts that a 400-card column renders a small number of cards, that its **count
badge still reads 400**, and that scrolling to the bottom reveals the last card. Without it the
large-board branch would ship with only unit coverage of its arithmetic.

`MOCK_JOBS` itself is unchanged, so [Spec 22 §5](22-closing-the-gate.md)'s fixture guard is
unaffected.

### 4.6 Amendment (Phase 25) — `?rows=n` means *n per column*, not *n in total*

"Repeats the mock set up to `n` cards" has two readings, and only one of them tests anything. Spread
across six statuses, `?rows=400` gives six columns of ~67 — every one of them **below**
`VIRTUALIZE_ABOVE`, so the e2e written to exercise the windowed branch would exercise the plain one
and pass. `n` is therefore **per column**: `?rows=400` builds six columns of 400. The knob exists for
exactly one purpose, so it is read the way that serves it.

Two consequences worth stating, both asserted in
[`mock-jobs.test.ts`](../../src/app/preview/mock-jobs.test.ts):

- **Filler rows carry no duplicate flags.** A copied row's `duplicate_of` would point at a card that
  was itself copied, so the panel would offer to merge a real card into filler — a duplicate verdict
  about nothing. Copies get `duplicate_of: null`, `duplicate_status: null`, `alternate_urls: []`.
- **`MOCK_EVENTS` is not inflated.** 2 400 filler cards with no `applied` event are not applications,
  so [Spec 14](14-time-analytics.md)'s metrics are the fixtures' own at any `?rows=`. A reader seeing
  a huge board and unchanged analytics deserves that pinned rather than inferred.

The knob is also parsed by a pure, tested `clampPreviewRows`: absent, blank, non-numeric, `0`,
negative and a repeated query param all mean *use the fixtures*, and an absurd `?rows=1e9` is
**capped**, not rejected — a mistyped digit should give a big board, not six million objects.

### 4.7 Amendment (Phase 25) — the windowed branch renders plain divs

§4.3 says exit animations apply to windowed cards and that a card scrolled out of the window is
unmounted without one. Built, the second half turns out to make the first half pointless: on the
virtualized branch **every** unmount is a scroll-out, and there is no user standing at the boundary
watching a card that is by definition off screen fade. So that branch renders plain `div`s — no
`AnimatePresence`, no `layout`, no `motion` — while the ordinary branch below the threshold keeps
`popLayout` and every animation it has today, unchanged.

This is the same judgement §4.1 makes about the threshold: paying for hundreds of layout
subscriptions to animate something nobody can see is precisely the jank the phase exists to remove.
Motion is still in the surface a user actually looks at.

One implementation note, because it is a bug the arithmetic cannot catch: the spacers are **padding on
a wrapper**, not sibling spacer elements. The scroller is a flex column with `gap`, so two spacer
children would add two phantom gaps and drift the whole column by 16px at every scroll position.

---

## 5. Migration `0013_board_indexes.sql`

One statement, and one statement deliberately absent.

**Drop `idx_jobs_user_status`.** It is `(user_id, status)` from
[`0001_init.sql`](../../supabase/migrations/0001_init.sql); `jobs_user_status_position_idx` from
[`0005_job_position.sql`](../../supabase/migrations/0005_job_position.sql) is
`(user_id, status, position)`. The first is a strict **prefix** of the second, so every query the
narrow index can serve, the wide one serves too — while both are maintained on every insert and
update. The backlog's instruction was to drop it "whenever `jobs` is next touched", and this is that
moment.

`idx_jobs_user_created` stays: it is `(user_id, created_at desc)`, which is exactly the paged board
read's order, and it is not a prefix of anything.

**No `pg_trgm`, no `unaccent`, no GIN index.** The backlog states the trigger for that work — *"the
moment the dashboard stops doing one `select('*')`"* — meaning the moment search moves to the server.
It has not: §2 keeps search client-side over the complete store, on purpose. Building the index now
would add an extension, a GIN index maintained on every write, and a second diacritic-folding
implementation that must agree with `normalizeForSearch` on Polish — to serve no query. **The trigger
has not fired.** It is restated here so the next reader does not have to re-derive it, and so nobody
reads its absence as an oversight.

The migration goes through `npm run db:push -- --dry-run` before it is applied.

---

## 6. What explicitly does not change

Listed because the value of this phase is measured by this list staying true:

- RLS is still the trust boundary; no query passes a `user_id` it chose. Every read is
  `.eq('user_id', user.id)` **on the user's own session client**, exactly as today.
- `jobsFromRows` still validates DB egress — now against `BoardJob`.
- Column counts, search semantics (including the `ł` fold), drag-to-append ordering, the ⋮ menu path,
  ghost scoring and bands, the silence timer, and every [Spec 14](14-time-analytics.md) metric are
  unchanged, and are the tests that prove it.
- The account **export** keeps selecting `description` — a copy of the user's data that omits the
  postings is not a copy ([Spec 19](19-data-rights.md)).
- No change to the parse ingress, the extension, or any API contract.

---

## 7. Testing (the 85% gate applies)

New pure modules, colocated tests, inside the gate:

- **Paging helper** — exact multiple of the page size (the case that loops one extra time or stops
  one page early), a short first page, an empty table, and the `MAX_PAGES` stop.
- **Window computation** — `total < window`, `scrollTop = 0`, a boundary scroll that must not drop
  the partially-visible row, a zero-height viewport (pre-layout), negative scroll, and overscan
  clamping at both ends.
- **`BoardJob` schema** — parses a row without `description`, and *rejects* one that carries it as a
  stray key only if `Job` does (the schemas stay siblings, so this is a parity test, not a new rule).

Existing suites must pass unmodified where they encode the invariants above — `board.test.ts`,
`ordering.test.ts`, `search.test.ts`, `stats.test.ts`, `time-stats.test.ts`. A change required in any
of those is a signal that a behaviour moved, and must be justified in the change log rather than
absorbed.

e2e: the large-column assertion from §4.5.

---

## 8. Definition of done

- [x] `Job` split into shared fields + `Job` / **`BoardJob`**; store, board, cards, search, ordering
      and analytics typed on `BoardJob`
- [x] Board query selects an explicit column list **without `description`**, from one named constant
- [x] `jobs` **and** `job_events` paged with `.range()` via one pure, tested helper — **the silent
      1 000-row truncation is gone**
- [x] Description loads on demand in the detail dialog (RLS-scoped, `auth.uid()`), with a skeleton, a
      retryable error, and description edits disabled until loaded; preview injects a mock loader
      (via `previewBoard()` — §3.5)
- [x] Columns virtualized above `VIRTUALIZE_ABOVE`, with the window arithmetic in a pure, gated
      module (windowed branch renders plain divs — §4.7)
- [x] Counts, `appendPosition`, and search all computed from the **full** store, asserted
- [x] `/preview?rows=<n>` (**per column** — §4.6) + an e2e asserting a 400-card column: few rendered,
      badge reads 400, last card reachable
- [x] Migration `0013_board_indexes.sql` drops **only** `idx_jobs_user_status`; dry-run first, then
      applied
- [x] **No `pg_trgm`** — the trigger is restated in the migration comment and in the backlog entry
- [x] `npm run typecheck` · `eslint .` · `npm run test:coverage` (≥85%) · `npm run build` ·
      `npm run test:e2e` green
