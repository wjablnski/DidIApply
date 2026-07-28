# Spec 22 — Closing the Quality Gate

- **Status:** ✅ Implemented (Phase 25) — amendments in §3.4, §3.5 and §4.5
- **Phase:** 25 (Tier 5, items 5.1 · 5.2 · 5.4)
- **Backlog items:** [5.1, 5.2, 5.4](../backlog.md#tier-5--engineering-debt-known-and-tracked)
- **Depends on:** [Spec 05](05-testing-strategy.md) (the gate this extends), [Spec 04 §8](04-dashboard-ui-ux.md) (the keyboard-drag commitment), [Spec 03](03-extension-architecture.md) (what an extension e2e drives)
- **Related:** [Spec 17 §10](17-capture-retry-queue.md) (its last open box is closed here), [Spec 21](21-extension-versioning.md) (the manifest version an e2e can assert), [Spec 23](23-board-at-scale.md) (the other half of Phase 25)

---

## 1. Goal

Three things in this repo are **true today and unproven tomorrow**. That is a specific failure mode,
and it is worse than an ordinary bug: a hole in a quality gate is **invisible by construction**. The
suite stays green. Nothing anywhere says "this stopped being covered." The gate reports success about
a smaller and smaller surface, and the first symptom is a user finding what CI no longer looks at.

| # | What works | What proves it keeps working |
| --- | --- | --- |
| 5.1 | Keyboard drag-and-drop on the board (dnd-kit `KeyboardSensor` on the grip handle) | **nothing** |
| 5.2 | The whole extension — manifest, service worker, content-script injection, popup | **nothing end-to-end**; and the popup is the one UI surface outside the axe gate |
| 5.4 | `/preview` mirrors the board, so the a11y gate audits something real | **a sentence in a spec asking a human to remember** |

[Spec 05 §6](05-testing-strategy.md) already writes two of these down in its own words — a
`> **Known gap.**` blockquote for the keyboard path, and a paragraph asking contributors to treat
`/preview` as part of the board's definition of done. Writing an obligation down is the honest first
step. It is not a gate.

**The rule this spec applies:** *every obligation currently carried by a human becomes an assertion,
or it is stated as deliberately out of scope.* Not "test more" — test the three things that are
silently uncovered.

---

## 2. What is deliberately **not** in scope

Naming these matters as much as the work, because each is a plausible next step that would make the
suite worse:

- **No visual-regression / screenshot diffing.** A pixel diff fails on every *intentional* change,
  which trains reviewers to approve diffs without reading them — after which it detects nothing while
  costing CI minutes. The axe gate plus real assertions cover what a screenshot would, honestly.
- **No e2e against a live Supabase session.** It needs a test project, seeded users, and service
  credentials in CI. That is a vendor-and-secrets decision of exactly the class
  [Spec 15](15-follow-up-reminders.md) is already blocked on, and the a11y gate has already proved
  `/preview` is the cheaper honest route to the board. Consequence, stated plainly: **the extension
  e2e never asserts a successful save** — see §4.3.
- **No unit tests for `.tsx`.** [Spec 05](05-testing-strategy.md) excludes the view layer on purpose;
  this spec adds *end-to-end* coverage, not component tests.
- **No new coverage-gate scope.** e2e does not enter the 85% denominator (§6).

---

## 3. 5.1 — The keyboard drag has to be driven

### 3.1 What is actually at risk

[Spec 04 §8](04-dashboard-ui-ux.md) commits to "DnD has a keyboard alternative." Two paths deliver it,
and they are **not equally fragile**:

- the per-card **⋮ menu** → *Move to* → status. An ordinary menu calling `move()`. Hard to break
  silently.
- the **grip handle** → `Space` lifts, arrows steer, `Space` drops. This one hangs off three things
  that have no other guard:
  1. `setActivatorNodeRef` landing on the grip `Button` — the card body carries the pointer listeners,
     so if the ARIA and the activator ref drift apart the keyboard path dies while the mouse path
     looks perfect;
  2. the board's `collisionDetection` fallback. `pointerWithin` returns nothing for a sensor that has
     **no pointer**, so keyboard dragging works *only* because `board.tsx` falls back to
     `rectIntersection`. That is one line, written for this case, asserted by nothing;
  3. the drop resolving to a column id — columns are the only droppables, so `over.id` *is* the
     destination status.

Any of the three can regress in a refactor with every existing test still green.

### 3.2 The test

`e2e/board-keyboard-dnd.spec.ts`, driving **`/preview`** — the same route and the same reason as the
a11y gate: the real board needs a session e2e does not have ([Spec 05 §6](05-testing-strategy.md)).

It asserts, as a user would observe it:

1. **A card moves.** Focus a known card's grip handle, `Space`, `ArrowRight`, `Space` → that card's
   title is now inside the next column's region and is gone from the previous one. Column regions are
   already addressable: `BoardColumn` renders a `<section aria-label={status}>`.
2. **The count badges follow.** Source column's badge decrements, destination's increments. This is
   what catches a "drop landed nowhere" regression, which otherwise looks identical to a no-op.
3. **The drop appends.** The moved card is the **last** card in the destination column
   ([Spec 04 §3.4a](04-dashboard-ui-ux.md): drops always land at the end).
4. **Both accessible paths agree.** The same move performed through the ⋮ menu produces the same
   board. This is the invariant Phase 12 settled on — "the accessible path and the pointer path
   produce the same board" — and it is the reason the ⋮ menu is allowed to be the primary path.
5. **`Escape` cancels.** A lift followed by `Escape` leaves the board untouched. Cancel-restores is
   the behaviour a half-wired sensor most often gets wrong.

### 3.3 Rules for writing it

- **Assert on what a user sees** — card titles inside labelled column regions, and badge text. Never
  on dnd-kit internals, `data-motion` attributes, or class names; those are implementation and would
  make the test a change-detector.
- **No fixed waits.** Playwright's auto-retrying `expect` only. A `waitForTimeout` here would be
  hiding exactly the race the test exists to catch.
- **`reducedMotion: 'reduce'`**, as every other context in the suite uses — the board's exit
  animations (`AnimatePresence popLayout`) otherwise keep a removed card in the DOM while the
  assertion runs.
- Pointer dragging stays **untested on purpose**: synthesising a pointer drag through a real
  collision-detection pipeline is the classic flaky e2e, and the pointer path is the one a human
  exercises every single day. The keyboard path is the one nobody notices breaking.

### 3.4 Amendment (Phase 25) — the arrow key had to move a column, not 25 pixels

§3.1 lists three things the keyboard path hangs off. Driving it found a fourth, and it was **broken**:
dnd-kit's default `KeyboardSensor` `coordinateGetter` translates an arrow press into a **25-pixel
nudge**. On a board whose columns are hundreds of pixels wide, one `ArrowRight` therefore moves the
drag pointer a quarter of an inch and lands it back over the *source* column — the lift works, the
sensor works, collision detection works, and the card does not move. Every one of §3.1's three items
was fine.

That is not a test problem to work around with more key presses: a user pressing `→` on a Kanban board
means *the next column*, and pressing it eleven times to cross one is not a keyboard alternative in any
sense [Spec 04 §8](04-dashboard-ui-ux.md) commits to. So the board supplies its own
`columnStepCoordinateGetter`, and the arithmetic lives in a pure, tested
[`features/jobs/lib/keyboard-drag.ts`](../../src/features/jobs/lib/keyboard-drag.ts) rather than in the
component — the repo's standing rule that logic worth locking down leaves the view layer. `←`/`→` step
to the adjacent column's centre and clamp at the ends (a wrap would move a card from `Ghosted` to
`Saved` on a press meant to do nothing); `↑`/`↓` are left to dnd-kit, since columns are the only
droppables and there is nothing above or below one.

The test that found it is unchanged and still asserts only what a user sees. This is the case for
driving a path rather than reasoning about it: the three risks the spec predicted were all healthy, and
the one it did not predict made the feature useless.

### 3.5 Amendment (Phase 25) — synchronising on the sensor, never on a delay

`KeyboardSensor.attach()` registers its `keydown` listener inside a `setTimeout`, so an arrow pressed
in the same tick as the lift is **swallowed**. The fix is not `waitForTimeout` — §3.3 forbids it, and a
fixed wait would hide the very race worth catching. Each step instead synchronises on a *user-visible*
consequence through Playwright's auto-retrying `expect` before the next key is sent. A regression that
makes the sensor slower fails the test; a regression that makes it never attach fails it immediately.

---

## 4. 5.2 — The extension gets end-to-end coverage, and the popup joins the a11y gate

### 4.1 Why this is the biggest hole

Every *pure* module in the extension is unit-tested under the same 85% gate. What is excluded is
precisely the **glue** — `service-worker.ts`, `content-script.ts`, `messaging.ts`, `settings-store.ts`
— and the glue is where this project's real extension bugs have actually been:

- Phase 5: `@crxjs` mis-wired the service-worker loader because two entrypoints shared a basename.
- Phase 7: auto-capture **was never armed** — the wiring sat behind an `await runScan()` that could
  not complete.
- Phase 20: `alarms.create` *replaces*, so re-creating the alarm on each drain pushed its tick out
  forever.

None of those are logic errors. Every one of them would have been caught by a browser that actually
loaded the extension. So the harness is the deliverable here, and the assertions on top of it are
deliberately few and deliberately about wiring.

### 4.2 The harness

A **second Playwright project**, `extension`, with its own `testDir: ./e2e/extension`:

- Chromium only, via `chromium.launchPersistentContext` with `--disable-extensions-except=<dist>` and
  `--load-extension=<dist>`. MV3 extensions require a persistent context — there is no `browser`
  fixture path — so these tests cannot share the default project's fixtures and must not try.
- It runs against **`extension/dist`**, so `npm run build:ext` is a precondition. The project declares
  it; CI runs it (§5).
- The extension id is **not hardcoded**. It is read at runtime from the registered service worker's
  URL (`chrome-extension://<id>/…`), which doubles as assertion 1 below.
- It reuses the existing `webServer` (the built Next app on `localhost:3000`) because
  `host_permissions` is exactly `http://localhost:3000/*` — so the extension's only network target is
  present and answering, which is what makes assertion 4 a real round-trip rather than a stub.

### 4.3 What it asserts

Four things, in ascending order of what they prove:

1. **The extension loads and is the build we think it is.** A service worker registers, and the
   manifest served at `chrome-extension://<id>/manifest.json` reports `version === EXTENSION_VERSION`
   ([Spec 21](21-extension-versioning.md)). One assertion, and it is the one that would have caught
   the Phase 5 basename defect.
2. **The popup renders under the real MV3 CSP.** Navigate to the popup page and assert its signed-out
   UI is present. The popup is built by Vite and served under
   `content_security_policy.extension_pages: script-src 'self'`; an inline script or a remote import
   that slipped into the bundle is invisible to every unit test and fatal here.
3. **The popup is accessible** — axe, WCAG 2.1 A/AA, **both themes**, reduced motion. This is the
   whole of item 5.2's second half: the popup shares `globals.css` with the web app
   ([Spec 07](07-design-system.md)), so it inherits the token decisions the axe gate already
   polices — and has never been audited against them.
4. **A capture survives a failed save** — the content script injects on a matching page, auto-capture
   fires, and the failure is queued rather than lost.

Assertion 4 is the valuable one, and it is worth being precise about what it can and cannot reach.
Because e2e has **no Supabase session** (§2), `/api/parse-job` answers `401` — and by
[Spec 17 §3](17-capture-retry-queue.md) a `401` **holds** the entry without burning an attempt. That
is not a limitation to work around; it is the exact behaviour Spec 17 §10 left as a manual box:

> the offline round-trip against a reloaded unpacked build

So the test drives: a job page → apply click → `SAVE_JOB` → background → `401` → **entry queued** →
**badge count `1`** → popup shows the queued block with the *sign-in* diagnosis ranked first. In one
pass that covers manifest match patterns, content-script injection, apply-control detection, typed
message passing across the service-worker boundary, `chrome.storage.local` durability, the badge, and
the popup's queue copy — none of which any unit test can reach, all of which is glue.

**The fixture is synthetic, and that is the point.** The page is a small HTML document served by
Playwright's route interception at a URL matching a manifest `matches` pattern, carrying valid
`JobPosting` JSON-LD and a plain `<button>Aplikuj</button>` that `applyControl.ts`'s pl/en text
heuristic detects. It is **not** one of the real board fixtures in
`extractors/adapters/__fixtures__/`: those exist to pin *selectors*, they are already unit-tested
against, and pointing an e2e at one would make a board's markup change fail two suites for one reason.
**e2e proves the wiring; unit tests prove the selectors.**

### 4.4 Rules

- The extension e2e **never asserts a successful save**, and no test may add a service-role key or a
  seeded session to make it possible (§2). If a future phase brings a test Supabase project, this is
  the first thing that should change — until then the `401`-hold path is the honest end state.
- **No `chrome.*` stubbing.** The value here is a real browser loading a real build; a harness that
  mocks the browser is a unit test with extra steps, and the unit tests already exist.
- The popup audit uses the **same** `WCAG_TAGS` constant and the same violation-summarising helper as
  `e2e/a11y.spec.ts`, extracted to a shared module — two lists of WCAG tags drift, and the day they
  do, one surface is quietly held to a lower standard than the other.

### 4.5 Amendment (Phase 25) — what building the harness found

**A queued capture was being reported to the user as a failed one.** `content-script.ts` had exactly
two outcomes for a `SAVE_JOB` reply — saved or failed — so a `401` that Spec 17 had just safely
*queued* rendered `popup.autoCaptureFailed` ("couldn't save this job") over a capture sitting durably
in `chrome.storage.local`. That is Phase 20's own failure mode told backwards: the queue exists to end
silent loss, and the page was announcing loss that had not happened. Worse, the same branch reset the
one-shot `captured` flag, so a second Apply click **enqueued the same posting twice**.

Fixed by giving `queued` its own outcome and its own toast — `popup.queue.queuedForLater`, which
already existed in both catalogs for the popup's queue block, so **no new copy and no new key**. A
queued capture also stays `captured`.

It is worth being precise that no unit test could have caught this. `classifyFailure` returns `hold`
correctly, `enqueue` stores correctly, the router replies correctly, and the content script's own
reading of that reply is glue — the exact category §4.1 says this harness exists for. It took a real
browser, a real content script and a real `401` to see it, which is the argument for the harness in
one defect.

**The `401` is load-bearing, not incidental.** The built extension calls
`VITE_API_BASE ?? http://localhost:3000`, so the extension project uses the config's `webServer` like
every other spec and gets a real route-handler `401`. With no server the same capture fails as a
`network_error` — which Spec 17 §3 *retries* — and the queue assertions would be reading a different
code path while still passing. The harness documents this where it launches.

---

## 5. 5.4 — `/preview` drift becomes an assertion

### 5.1 The drift that actually happens

`/preview` is the a11y gate's only route to the board, kept alive with a manual keep-in-sync
obligation. The instinct is to guard it with a snapshot of the page. That would guard the wrong thing.

**Layout drift is already impossible.** `/preview` and `/dashboard` both render the *same*
`DashboardShell` with the same props. A new panel, a new tab, a new summary block appears in both for
free; there is no way to add one to the dashboard and not to the preview.

What does **not** transfer is **data**. `MOCK_JOBS` is a hand-written fixture set whose docblock
claims it "deliberately spans every scenario: all statuses, all ghost bands, salary variants +
currencies, every work mode / contract type (incl. nulls), long titles, and 0..many ghost reasons" —
a claim nothing verifies. So the real drift is:

- a new enum member (a seventh `JobStatus`, a sixth `ContractType`, a new `DuplicateStatus`) that no
  mock row ever produces, so its badge, its column and its colour token are **never audited**;
- a new **required** column on `Job` that the fixtures do not carry, which `/dashboard` would parse
  from the database and `/preview` would simply not have.

Both leave every test green while the gate audits a board the product no longer resembles.

### 5.2 The guard

A colocated unit test, `src/app/preview/mock-jobs.test.ts`, that is **exhaustive by construction** —
it iterates the exported const arrays rather than listing values, so *adding* an enum member fails the
test until a fixture covers it. That property is the entire design: the guard has to fail on
**addition**, because addition is when drift happens.

It asserts:

1. Every `JOB_STATUSES` value is present in `MOCK_JOBS` — so every column renders populated and every
   pipeline hue is audited.
2. Every `GHOST_BANDS` value is produced by some row's `ghost_score` (via `ghostBand`) — the
   green/amber/red trio is the most contrast-sensitive thing on the board and the light theme has
   already failed it once.
3. Every `WORK_MODES`, `CONTRACT_TYPES`, `SENIORITIES` and `JOB_SOURCES` value appears, **and** each of
   those fields is `null` on at least one row — the nullable badges are a distinct rendering path.
4. Every `DUPLICATE_STATUSES` value appears, plus rows with no duplicate flag at all.
5. Every silence stage from [Spec 10](10-ghosting-detection.md) is reachable — the fixtures use
   relative timestamps precisely so the stages stay pinned as real time passes, and nothing checks
   that they still do.
6. Salary shape coverage: a full range, a min-only, a max-only, and none.
7. **Every row parses as a `Job`**, and every event as a `JobEvent`. This is the required-column
   guard: add a non-defaulted field to the schema and this fails immediately, in the fixture file,
   instead of six weeks later in an a11y run nobody connects to the change.
8. `MOCK_EVENTS` contains at least one application that received a response and one still pending —
   without both, [Spec 14](14-time-analytics.md)'s metrics render "—" and the analytics half of the
   preview audits nothing.

This test lives outside the coverage denominator (`src/app/**` is not in `include`) but inside the
suite, which is correct: it is an assertion about fixtures, not business logic to be measured.

### 5.3 What stays a human obligation

The paragraph in [Spec 05 §6](05-testing-strategy.md) does not go away — it gets **narrowed** to the
part that cannot be automated: if a future board change adds a surface that is *not* inside
`DashboardShell`, the preview page must render it too. Everything the guard now covers is struck from
the human's list, and the spec says which is which. An obligation that is 80% automated and honest
about the other 20% beats one that reads as if it were fully manual.

---

## 6. Testing & the coverage gate

- **e2e does not enter the 85% denominator.** It never has; [Spec 05](05-testing-strategy.md) measures
  the business-logic layer, and end-to-end tests measure wiring. Nothing about the gate's thresholds
  or `include` list changes.
- The only **unit** logic this spec adds is §5.2's fixture guard, colocated and running in the same
  suite.
- The shared WCAG helpers extracted in §4.4 live in `e2e/` and are test infrastructure, not
  production code.

---

## 7. CI

The `e2e` job gains one step and one dependency:

- `npm run build:ext` before `npm run test:e2e`, so `extension/dist` exists for the extension project.
  It is fast (Vite, no Next build) and needs no new job — a separate job would have to re-`npm ci` for
  ~15 s of work.
- The extension project runs **headless** like everything else. Chromium's current headless mode loads
  MV3 extensions; if a future Chromium regresses that, the fix is `xvfb-run`, not deleting the
  project.
- `playwright-report` upload already covers both projects.

---

## 8. Definition of done

- [x] `e2e/board-keyboard-dnd.spec.ts` — lift/steer/drop moves a card, badges follow, the drop
      appends, `Escape` cancels, and the ⋮ menu produces the same board
- [x] **Beyond the spec:** the arrow key was moving 25px, not one column — fixed by a pure, tested
      `columnStepCoordinateGetter` (§3.4)
- [x] Playwright `extension` project — persistent context, `--load-extension`, id read from the SW URL
- [x] Extension e2e asserts: SW registers · manifest `version === EXTENSION_VERSION` · popup renders
      under MV3 CSP
- [x] Popup joins the **axe gate**: WCAG 2.1 A/AA, both themes, reduced motion, shared tag list
- [x] Capture-survives-failure e2e: injection → apply click → `401` hold → queued → badge → popup copy
      (**closes [Spec 17 §10](17-capture-retry-queue.md)'s last box**)
- [x] **Beyond the spec:** a queued capture no longer reports itself as failed, and no longer re-arms
      for a duplicate enqueue (§4.5)
- [x] `e2e/a11y.spec.ts`'s WCAG tags + violation summariser extracted and shared, not duplicated
- [x] `src/app/preview/mock-jobs.test.ts` — exhaustive-by-construction fixture coverage; fails when an
      enum member or a required column is added
- [x] [Spec 05 §6](05-testing-strategy.md) updated: the "Known gap" blockquote removed, the `/preview`
      obligation narrowed to what is genuinely still manual
- [x] `npm run typecheck` · `eslint .` · `npm run test:coverage` (≥85%) · `npm run build` ·
      `npm run build:ext` · `npm run test:e2e` all green
