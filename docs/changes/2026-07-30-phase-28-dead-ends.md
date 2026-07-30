# Phase 28 — Dead ends

**Date:** 2026-07-30
**Spec:** [26 — Dead Ends](../specs/26-dead-ends.md)
**Tier:** 8 (opens it)
**Migration:** none · **Dependency:** none · **Outside the repo:** nothing

---

## 1. What was wrong

Two screens stated a situation and offered nothing that would change it.

**The empty board.** [`board.tsx`](../../src/features/jobs/components/board.tsx) early-returned on
`jobs.length === 0`, and the action row holding the **only** `<AddJobDialog />` in the repo sat *inside
the branch below it*. So the first screen of the product — the one a brand-new account sees before
installing anything — was a card that said the board was empty and had **no entry point at all**. That
is the exact sentence [Spec 11](../specs/11-manual-job-entry.md) was written to make false: manual
entry has existed since Phase 15, and the control for it never reached the state that needs it most.

**The popup signed in as the wrong person.** The signed-in branch of
[`App.tsx`](../../extension/src/popup/App.tsx) did not even render the account — `popup.signedInAs`
existed in both catalogs and was referenced by nothing — so on a shared machine the popup silently
captured into somebody else's board with no way to notice, let alone act.

## 2. The rule

> A screen that states a situation must offer the action that changes it — **and must not pretend to
> offer one it cannot perform.**

The first half is the board. The second half is where the popup earns the wording, because the obvious
fix there is the wrong one.

## 3. Why the popup does not get a sign-out button

The extension **holds no session**. It stores no token, keeps no cookie of its own, and authenticates
by sending the web app's cookie (`credentials: 'include'`) — which is exactly why Phase 33's OAuth work
needs no extension change at all. So a "Sign out" button in the popup has **nothing local to clear**.

The tidy answer would be a `POST /api/auth-signout` the popup calls. It is rejected on one deciding
ground: it would make [Spec 17 §7](../specs/17-capture-retry-queue.md) **stale**. That section declined
to clear the retry queue on sign-out precisely because the extension can only ever observe *the session
stopped working*, which is indistinguishable from an expiry — so it must **hold** the queued captures
rather than discard them. A remote sign-out ingress introduces a fourth state the extension still cannot
distinguish, and the queue's whole safety argument has to be re-derived to accommodate a button.

So the popup gets **"Manage account"**, a labelled navigation to `${API_BASE}/settings`, and the web app
gets the real sign-out. The origin comes from [`api-base.ts`](../../extension/src/shared/api-base.ts),
never a literal — the same resolution `host_permissions` uses, so the two cannot disagree (the 2026-07-29
fix exists because they did).

## 4. What shipped

**The board (§3.1–§3.2).** The action row is now defined **above** the branch and rendered by both
states, so the add-job trigger cannot be lost to a layout decision again. The empty panel carries a
purpose title, a description of what the board is for, a **prominent** `<AddJobDialog prominent />`, and
one paragraph about the extension. Search is **hidden while the board is empty** — there is nothing to
search, and an empty search box competes with the one control that matters on a first-run screen.

`AddJobDialog` gained exactly one prop (`prominent`), which chooses `size="lg"` over
`variant="outline"`: one component, two appearances, rather than a second trigger that can drift.

**No link to the Chrome Web Store**, because there is no listing yet — backlog 4.4 owns that URL, and a
dead link on the first screen is worse than prose.

**The popup (§4.1).** The signed-in branch now names the account (`signedInAs`, finally used) and offers
**Manage account** → `chrome.tabs.create({ url: '${API_BASE}/settings' })`. `chrome.tabs.create` because
the popup's frame is not a browser window and cannot host the app.

**`/settings` (§4.2).** The Account tab gained a real sign-out card, **above** the deletion panel and
asking nothing before it acts — it is reversible, and asking twice for a reversible act trains the user
to click through the one that matters. It lives here because this is where the extension's link lands;
the dashboard header's sign-out is not where a user sent to `/settings` would look. The copy states the
relationship plainly: *the extension signs out with it — it uses this same session and stores nothing of
its own.*

That made a neighbouring string false: `settings.tabs.accountHint` said *"Nothing here is reversible"*,
which stopped being true the moment a sign-out joined the tab. Reworded in **both** catalogs rather than
left lying.

**The a11y gate (§3.5).** `/preview` always renders fixtures, so the empty board was in **no SSR output
the axe gate audits** — which is how a defect this visible survived. `clampPreviewRows` treated `0` as
unusable and fell back to the default; it now treats zero as a real request, and
[`e2e/a11y.spec.ts`](../../e2e/a11y.spec.ts) gains `/preview?rows=0` in both themes. Six surfaces × two
themes, 15 tests, green.

## 5. What was deliberately not built

- **No demo, sample or seeded cards.** A seeded row is a *real* row: Phase 18's response rate, Phase
  24's export and Phase 26's funnel would all then **measure a fictional application**. Phase 17
  refused to backfill history for the same reason, sign flipped.
- **No tour, no coach marks, no nagging.** The empty state explains itself; a product that nags is one
  people stop opening (Spec 24's rule about the un-set weekly target, applied again).
- **No colour.** Nothing here is a ghost signal, so nothing here is green, amber or red (Spec 07).

## 6. Tests

- [`board.test.tsx`](../../src/features/jobs/components/board.test.tsx) — the empty state renders its
  localized copy; **the add-job trigger exists on an empty board** (the regression guard for the actual
  defect); search is absent when empty and present with one job.
- [`extension/src/popup/App.test.tsx`](../../extension/src/popup/App.test.tsx) — new file; the popup had
  no test at all. Stubs `chrome` and mocks `../shared/messaging`, then asserts the account line renders
  and the button opens `/settings` **on the resolved origin**, asserted through `resolveApiBase` rather
  than a literal so a build pointed at a deployment still tests the wiring.
- [`mock-jobs.test.ts`](../../src/app/preview/mock-jobs.test.ts) — `?rows=0` is a value, not a fallback,
  and `previewBoard(0)` yields a genuinely empty board.
- [`vitest.config.ts`](../../vitest.config.ts) — the include glob now matches `.tsx` under `extension/`
  as well. Coverage still excludes every `.tsx`, so this widens what is **tested**, never what is
  counted.

## 7. Verification

| Check | Result |
| --- | --- |
| `npm run typecheck` | ✅ |
| `npx eslint .` | ✅ |
| `npm run test:coverage` | ✅ 99.03% statements · 95.06% branches · 99.07% functions · 99.54% lines |
| `npm run build` | ✅ |
| `npm run build:ext` | ✅ |
| `npx playwright test e2e/a11y.spec.ts --project=chromium` | ✅ 15 passed (incl. the new empty-board surface, both themes) |
