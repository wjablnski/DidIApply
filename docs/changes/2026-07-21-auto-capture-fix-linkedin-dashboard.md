# 2026-07-21 — Fix: auto-capture never armed · LinkedIn support · dashboard liveness & layout

- **Type:** Bug fix + feature extension
- **Specs:** [03 — Extension §12](../specs/03-extension-architecture.md) · [02 — Parse-Job §5.2](../specs/02-api-parse-job.md) · [04 — Dashboard §3](../specs/04-dashboard-ui-ux.md)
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

## Verification

- `npm run typecheck` ✅ · `npm run test:coverage` ✅ (**296 tests**, 99.3% statements) ·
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
