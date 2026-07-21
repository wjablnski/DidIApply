# 2026-07-21 — Fix: auto-capture never armed · LinkedIn support · dashboard liveness & layout

- **Type:** Bug fix + feature extension
- **Specs:** [03 — Extension §12](../specs/03-extension-architecture.md) · [02 — Parse-Job §5.2](../specs/02-api-parse-job.md) · [04 — Dashboard §3, §4](../specs/04-dashboard-ui-ux.md) · [01 — Database Schema](../specs/01-database-schema.md) (`applied_at`)
- **Branch:** `fix/auto-capture-not-firing`
- **Breaking changes:** None.

---

## 1. The defect: auto-capture never armed (all boards)

Phase 7 shipped auto-capture, but clicking **Apply** did nothing — on justjoin.it *and* pracuj.pl.

**Root cause.** The wiring sat behind an `await` on a network call:

```ts
if (settings.autoScan && !lastResult) await runScan();  // network round-trip; may reject
render(settings.showGhostIndicators);
setupApplyCapture(settings.autoCapture);                 // never reached if runScan() throws
```

Phase 7 also flipped `autoScan` to default **on**, so *every* page load now performed that round-trip
before arming capture. Any rejection (asleep service worker, 401, network error, API failure) rejected
`applySettings`, and since it was called as `void getSettings().then(applySettings)` the rejection was
swallowed — capture silently never bound. Even on success, arming was delayed by the whole request.

Two aggravating factors:
- **Single-element binding was fragile.** Binding to one node loses the listener when an SPA
  re-renders it, and `findApplyControl` returned the first match in document order, which on boards
  with a sticky bar + inline button could be the wrong (or hidden) one. The `MutationObserver`
  disconnected after the first bind, so it never recovered.
- **Failure was silent.** The toast only fired on success, making a failed save indistinguishable
  from an unwired feature.

**Fix.**
- **Event delegation:** one capture-phase listener on `document`, attached **synchronously at script
  start**, before any `await`. `findApplyAncestor(target, host)` walks up from the click to decide
  whether an apply control was hit. Immune to re-renders, late rendering and multiple buttons.
- **Settings only flip a flag** (`autoCaptureEnabled`); a failed scan is caught and can no longer
  disable capture.
- **Toast on success *and* failure** (`popup.autoCaptureFailed` added, pl + en).

## 2. LinkedIn support

LinkedIn was already in the manifest `matches`, so the content script ran — but there was **no
adapter**, and `/jobs/search/?currentJobId=…` swaps the open posting without a navigation.

- **`adapters/linkedin.ts`** (new, tested) — top-card selectors that resolve both the standalone
  `/jobs/view/…` page and the posting open in the search-page side pane, so switching jobs in the list
  tracks the one the user is actually looking at. Registered in the adapter registry.
- **Apply selectors** for LinkedIn (`.jobs-apply-button`, Easy Apply) added to `applyControl.ts`.
- **SPA re-scan** — `popstate` + a 1s URL poll reset the cached scan and the one-shot capture guard
  when the URL changes. This benefits every board, not just LinkedIn.

## 3. Dashboard: live updates

Saving a job required a manual page reload. The dashboard is a Server Component and the board store
was created once (`useState(() => createBoardStore(initialJobs))`), so nothing could update it.

- **`<AutoRefresh />`** (new client component) — `router.refresh()` on tab focus / visibility change,
  plus a 30s poll while visible. Focus is the key trigger: the user applies in another tab, then
  switches back.
- **`syncJobs(jobs)`** on the board store (tested) + an effect in `DashboardShell` that pushes each
  new server snapshot into it, so refreshed data actually reaches the UI.

## 4. Dashboard layout

- **Actions menu hidden by long titles** — the menu wrapper was a flex item without `shrink-0`, so a
  long title squeezed the ⋮ button out of the card. Added `shrink-0` (and `flex-1 min-w-0` + a
  `title` tooltip on the text side).
- **All columns visible without horizontal scrolling** — replaced `flex … overflow-x-auto` with
  `grid-cols-[repeat(auto-fit,minmax(11rem,1fr))]`; columns drop `w-72 shrink-0` for `min-w-0`. They
  fit on one row when the viewport allows and wrap instead of scrolling when it doesn't. The page
  container widened `max-w-6xl → max-w-[100rem]` to give six columns room.
- **Board is tall by default** — the drop zone went from `min-h-24` (one card) to `min-h-[60vh]`,
  so the board reads as a workspace and is a comfortable drag target.

## 5. Follow-up round (after live testing)

justjoin.it and pracuj.pl were confirmed working; two defects remained.

### Descriptions were dropped on pracuj.pl
`extract()` picked a tier **all-or-nothing**: JSON-LD yielding title + company returned immediately,
so the site adapter never ran. pracuj.pl publishes a `JobPosting` node **without a description**,
while its page markup has one — the adapter could have supplied it but was never consulted.

**Fix:** `mergeDrafts(base, fallback)` (pure, tested) — Tier 1 stays authoritative field-by-field, and
the adapter now fills only the fields JSON-LD left null/blank. Generalises beyond this one field.

### LinkedIn "Łatwe aplikowanie" never matched
The Polish stem in the apply-text pattern was `aplikowa[cć]`, which matches *aplikować* but **not
*aplikowanie*** — the exact label LinkedIn PL puts on its Easy Apply button. Broadened to the
`aplikow` stem (covers aplikować / aplikowanie / aplikowania); regression tests added for
"Łatwe aplikowanie" and "Aplikuj przez LinkedIn".

### LinkedIn extracted nothing (hashed class names)
With the click fixed, LinkedIn reported *no posting detected*: the adapter's selectors came from
LinkedIn's older markup, while the live UI ships **build-hashed class names** (`_53737314`,
`a7d7b3de`, …). Company already resolved via `a[href*="/company/"]`, but **title** did not — the
details pane has no `<h1>` — and `toDraft()` requires both, so extraction returned null.

Class-based selectors are unusable here: they don't match today and would rot on LinkedIn's next
deploy. The adapter now anchors on **structure and semantics**:

- The title is a **link to `/jobs/view/<id>`**, and `/jobs/search-results/?currentJobId=<id>` puts
  that id in the URL — so the adapter resolves the posting the user actually has **open** instead of
  the first card in the results list. `SiteAdapter` gained a `url` parameter for this.
- The company is the nearest `a[href*="/company/"]`, searched **outward from the title** (capped at 6
  ancestors) so a neighbouring card's employer can't be picked up.
- Legacy class selectors remain as low-priority fallbacks for the older markup.

Tests use a fixture mirroring the live search-results DOM — two cards with hashed classes — and
assert the *second* (open) posting is the one extracted.

### Opening a LinkedIn posting auto-saved it (false positive)
Once LinkedIn extraction worked, merely *opening* a posting saved it. LinkedIn renders each result
card as one big link containing the title link **and an "Łatwe aplikowanie" badge**, and
`isApplyControl` matched apply vocabulary against the element's whole `textContent` — so the card
itself read as an apply button, and `findApplyAncestor` walking up the tree found it.

The heuristic lacked any notion of *control vs. container*. Two guards added before a label is
matched:
- **A control that wraps other controls is a container**, never the apply button (a real button holds
  spans/icons, not links or other buttons).
- **A label longer than 60 chars is body copy**, not a button label ("Aplikuj przez LinkedIn" is 22).

A site selector still short-circuits both, since those name the button directly. Regression tests
cover the card, its title, the real Easy Apply button, and a long-text leaf.

### Extraction failure was still silent
`captureNow()` returned without a word when `buildRequest()` produced nothing, which on a board with
no adapter match looks identical to auto-capture being unwired. It now shows the existing
`popup.noPosting` copy, so a detection failure is visibly distinct from a save failure.

## 6. Applied date (`applied_at`)

The dashboard could not answer "when did I apply?" — `updated_at` moves on every edit, so there was
no honest source. Added a dedicated column.

- **Migration `0002_applied_at.sql`** — nullable `applied_at timestamptz` + a partial index on
  `(user_id, applied_at desc)`. Existing rows stay NULL deliberately: we don't know when they were
  applied to, and inventing a timestamp is worse than showing "—".
- **Set on the first transition into `applied`** (`updateJobStatus`), guarded by `is('applied_at',
  null)` so bouncing applied → interviewing → applied keeps the original date.
- **Auto-capture records `applied`.** `ParseJobRequest` gained an `applied` flag; the content script
  sets it on an Apply click, so those jobs land in **Wysłane/Applied** with a stamp rather than
  `saved`. Popup "Save this job" stays `saved` — saving for later is not applying. *(Product decision
  confirmed with the user.)* `assembleParsedJob` takes an injectable clock so the stamp is testable.
- **Shown in the job detail dialog**, locale-formatted, falling back to "Jeszcze nie aplikowano".

## 7. Job descriptions

- **LinkedIn descriptions** now read from `[data-testid="expandable-text-box"]` — a maintained test
  hook, and the only stable anchor in a UI whose class names are build-hashed.
- **Descriptions are extracted block-aware** (`blockText` / `firstBlockText`, pure + tested). Raw
  `textContent` concatenates without separators, so a description built from `<p>`/`<ul>`/`<li>`
  saved as one run-on string ("Twój zakres obowiązków**projektowanie** i wdrażanie…"). Block elements
  now become newlines while inline elements (`<strong>`, `<em>`, `<span>`) stay on the line. Applied
  to all three adapters, since every board builds descriptions this way.

## 8. Job detail: raw enum values, and a narrower edit surface

**Enums rendered as stored values.** The detail dialog's selects showed `saved` / `full_time` instead
of the translated labels, in both locales. Base UI's `Select.Value` renders the raw value unless given
a formatter — the items were translated, but the trigger was not. Fixed with an explicit
`{(value) => tStatus(value)}` formatter. Added to the Spec 04 acceptance criteria so it can't
regress silently.

**Only `status` and `description` are editable now** (user request). Everything else — title, company,
salary, currency, work mode, contract type, `applied_at`, ghost data — is **extracted from the
posting**: a record of what the employer published. Letting a user rewrite it would corrupt the data
the ghost heuristics and analytics reason about, so those fields render read-only.

Enforced in the shared Zod schema rather than only in the UI: `JobUpdate` is now
`{ status?, description? }` with `.strict()`, so the Server Action **rejects** any attempt to patch
the other fields instead of silently dropping them. Tests assert each formerly-editable field is
refused.

## 9. Stale JSON-LD after SPA navigation (wrong job saved)

Applying to different postings on justjoin.it saved the **same** title/company every time, while the
URL correctly pointed at the posting actually applied to.

**Root cause.** justjoin.it swaps the rendered posting on client-side navigation but leaves the
original `<script type="application/ld+json">` in the DOM. Tier 1 (JSON-LD) wins over the site
adapter, so extraction kept returning the *first* posting the tab ever loaded, while `sourceUrl` came
from `location.href` and stayed fresh — hence correct link, wrong data.

Two guards, both in the extraction layer:
- **URL cross-check** (`describesOtherPosting`): a `JobPosting` node whose `url` names a different
  path **on the same host** describes another posting, so the whole node is skipped. Only judged when
  hosts match, so a canonical/`www` variant isn't mistaken for staleness.
- **DOM veto** (`domContradictsJsonLd`): when the block carries no `url`, a site adapter that read a
  *complete* posting (title **and** company) whose title disagrees wins — the rendered DOM is what the
  user is looking at. Requiring both fields stops a weak selector from discarding good structured data.

A contradicted block is **discarded, not merged**: if it describes another posting, every field in it
is wrong.

### Round 2 — live-markup verification (the first fix didn't fire)

The user reported the bug persisted. Fetching live justjoin.it pages showed **both guards were dead
in production**:

- justjoin.it's `JobPosting` JSON-LD carries **no `url` field at all** → the URL cross-check never
  fires.
- The adapter found the title (`h1`) but **no company** — live markup is build-hashed MUI with no
  `data-testid` hooks; the company sits in `<a href="…?companies=X"><h2>X</h2></a>` (the only
  `company_profile_link` anchor reads "Go to company profile") — so the complete-posting requirement
  meant the DOM veto never fired either, and the stale block won every time.

Fixes:
- **justjoin.it adapter re-anchored to semantic hooks** (verified against live pages 2026-07-21):
  company via `a[href*="companies="] h2`; description via a new `sectionAfterHeading()` DOM helper
  (the description container has only hashed classes — its "Job description" / "Opis …" heading is
  the one stable anchor). Old selectors kept as fallbacks.
- **The staleness veto moved per-node into `extractFromJsonLd`** (`contradictsRenderedTitle`,
  replacing the whole-tier `domContradictsJsonLd`): `extract()` passes the rendered title only when
  the adapter read a complete posting, and each contradicted node is skipped individually — so if
  the SPA appends a fresh JSON-LD block after the stale one, the fresh block still wins with full
  structured data instead of falling back to the sparser adapter reading.

Known tradeoff: in the stale-discard path the adapter supplies no salary (live salary markup is
hash-classed only); title/company/description/url stay correct, which is the contract that matters.

## Verification

- `npm run typecheck` ✅ · `npm run test:coverage` ✅ (**300 tests**, 99.3% statements) ·
  `npm run build` ✅ · `npm run build:ext` ✅ · `npx eslint` ✅.
- New tests: `isApplyControl` / `findApplyAncestor` (nested click targets, walking past a non-apply
  candidate, no-match), `linkedin.test.ts` (top card, public markup, salary, empty), `syncJobs`
  (replace + removal). `registry.test.ts` updated — `linkedin.com` is now a registered host.

## Follow-ups

- Live-verify the LinkedIn and pracuj.pl selectors against current markup; they are fixture-verified
  only.
- Consider Supabase Realtime for the dashboard instead of focus/poll refresh if instant cross-tab
  updates become important (needs the table added to the realtime publication).

---

*Linked from [`claude.md` → Architecture Log](../../claude.md#5-architecture-log).*
