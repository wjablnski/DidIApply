# Spec 26 — Dead Ends

- **Status:** 🟢 Approved — implementation is Phase 28
- **Phase:** 28 (Tier 8, items 8.1–8.2)
- **Backlog items:** [8.1, 8.2](../backlog.md#tier-8--the-things-no-spec-was-ever-written-for)
- **Depends on:** [Spec 11](11-manual-job-entry.md) (`createJob` — the action the empty board is missing), [Spec 03](03-extension-architecture.md) (popup ↔ background ↔ content)
- **Related:** [Spec 04](04-dashboard-ui-ux.md) (the board), [Spec 08](08-landing-page.md) (the extension CTA and why it is still prose), [Spec 17 §7](17-capture-retry-queue.md) (the sign-out decision this spec re-opens and then upholds), [Spec 22 §5.4](22-closing-the-gate.md) (`/preview` is the a11y gate's only route into the board)

---

## 1. Goal

Two screens tell a user exactly what their situation is and then offer nothing that would change it.

> **The empty board.** A brand-new account opens `/dashboard` and reads *"No jobs yet"*. That is the
> first screen of the product, and the only screen anyone sees before installing anything. It has no
> button on it.

> **The popup, signed in as the wrong person.** A shared laptop, a colleague's session, a second
> account: the popup says who you are and gives you no way to stop being them.

| Item | Deliverable |
| --- | --- |
| 8.1 | The empty board becomes a first-run screen: it carries the add-a-job action and says what the extension does, in both catalogs, auditable by the a11y gate |
| 8.2 | The popup's signed-in state gains a route to the surface that owns the session — labelled honestly, because the extension cannot sign anybody out |

Nothing here is new capability. Both are entry points that exist and are unreachable from the state
that needs them.

---

## 2. The one decision this spec hangs off: **a screen that states a situation must offer the action that changes it — and must not pretend to offer one it cannot perform**

The first half is the empty board, and it is a two-line fix.

The second half is the popup, and it is the interesting one, because the honest implementation of
"sign out" here is **not a sign-out button**. `extension/src/background/api.ts` authenticates with
the user's session cookie (`credentials: 'include'`) and `/api/auth-state` returns nothing but
`{ signedIn, email }`. The extension stores no token, no refresh token and no session — it has
**nothing to clear**. A "Sign out" button in the popup could therefore only do one of two things:
call a web endpoint that clears the cookie, or lie.

So the rule is: the popup offers a route to the surface that owns the cookie, and its label says that
is what it does.

### 2.1 Why not a cookie-authenticated sign-out endpoint

The tidier-looking option is `POST /api/auth-signout`, called from the popup with
`credentials: 'include'`. It is rejected:

- It is a **CSRF surface** for a feature that saves one click. Any page could cause the POST; the
  damage is low (a nuisance sign-out, not a breach) but the mitigation is not free — an `Origin`
  check, or a header only a CORS-preflighted request can set, both of which then have to be right
  and stay right.
- It adds a **third** authenticated ingress to the app (`/api/parse-job`, `/api/auth-state`, this)
  and therefore a third thing the Phase 10 limiter has to have a policy for.
- It creates a state transition the extension currently does not have: *the session ended, and I am
  the one who ended it*. [Spec 17 §7](17-capture-retry-queue.md) deliberately did **not** wire
  "clear the retry queue on sign-out", on the stated grounds that the extension has no sign-out
  control and the only thing it can observe is *the session stopped working* — which is
  indistinguishable from an expired one and must **hold**, not discard. An endpoint would make that
  reasoning stale. A link does not.

The link is the smaller change **and** the one that leaves Spec 17 §7 true, which is the deciding
argument rather than a bonus.

---

## 3. The empty board (8.1)

### 3.1 What is wrong

[`board.tsx`](../../src/features/jobs/components/board.tsx) early-returns on
`jobs.length === 0`, and the action row — search plus `<AddJobDialog />` — is inside the branch below
it. `board.tsx:190` is the **only** use of `AddJobDialog` in the repo, so on an empty board the
product has no entry point at all: [Spec 11](11-manual-job-entry.md) built manual entry precisely so
"the dashboard is inert until a Chrome extension is installed" would stop being true, and the button
never reached the state where that sentence still applies.

### 3.2 The shape

**The action row moves above the branch.** One row owns "the things that act on the board as a
whole", both states render it, and there is no second place for the add button to be missing from.
Within it:

- `<AddJobDialog />` — always.
- The **search field is hidden when the board is empty**. There is nothing to search, and an empty
  search box on a first-run screen competes with the one control that matters.

**The empty panel keeps the early return.** Six empty columns is a worse empty state than one panel:
it shows the product's structure to somebody who has no reason to care about it yet, and it is six
drop targets with nothing to drop. The panel gains:

1. A title and a line that says what the board is *for*, not that it is empty.
2. The primary action (the same `AddJobDialog` trigger, or a visually prominent duplicate of it —
   one component, not two implementations).
3. A short second path: **the extension**, described in prose — what it does (captures a posting from
   the page you are on, and flags ghost postings), not a link.

### 3.3 Why the extension step is prose and not a link

There is no listing URL. [Spec 08](08-landing-page.md) governs the extension CTA and backlog **4.4**
owns the listing; inventing a `#` link or a "coming soon" badge on the product's first screen is
worse than a sentence. When 4.4 lands, this string and the landing CTA gain the same URL, and this
spec's §3.3 is the note that says so — the absence is a decision, not an oversight.

### 3.4 What the empty state must not do

- **No demo data, no sample cards, no "here's what a board looks like" fixtures.** This is not
  restraint for its own sake: seeded rows would be real rows, and every metric in Phases 18, 24 and
  26 is computed from real rows and the Phase 17 event log. A sample card creates a fictional
  application, and the response rate, the funnel and the streak would then *measure* it. Phase 17
  refused to backfill history for exactly this reason; inventing it at the other end of the timeline
  is the same mistake.
- **No onboarding tour, no checklist, no progress ring.** The product has three things to do
  (capture, or add by hand; move a card; look at the numbers). A tour is what you build when the
  first screen cannot say it.
- **No nagging.** [Spec 24 §5](24-momentum-analytics.md) established the rule that a surface renders
  only when it has something to say — a greyed-out row inviting you to set a goal is a dashboard that
  nags, and a dashboard that nags is one people stop opening. An empty board is allowed to be quiet.

### 3.5 The a11y gate can currently not see this screen

`/preview` always renders fixtures, so the empty state is in **no** SSR output the axe gate audits,
and [Spec 22 §5.4](22-closing-the-gate.md) makes the board's route into that gate `/preview`'s only
job. Phase 25 gave `/preview` a `?rows=n` parameter that is **per column**; `?rows=0` must therefore
produce a genuinely empty board (no jobs at all, not six empty columns' worth of nothing), and
`e2e/a11y.spec.ts` gains that URL in both themes. Without it the first screen of the product is the
one screen nothing audits.

---

## 4. The popup's way out (8.2)

### 4.1 The shape

In the popup's **signed-in** branch, next to the account line that already shows the email:

- A control that opens the web app in a new tab, at the surface that owns the session — `/settings`
  (Phase 24's account page, which is where deletion and export already live and where a sign-out
  control on the web belongs).
- Its label is about **going there**, not about signing out: *"Manage account"* / *"Zarządzaj
  kontem"*, with the email above it as the statement of who you are. A control labelled "Sign out"
  that opens a tab and leaves you signed in is the dishonesty this spec exists to avoid.
- It uses `chrome.tabs.create` — an ordinary link would open inside the popup's 400×600 frame, which
  is not a browser window and cannot host the app.

### 4.2 The web side

The web app must actually *have* a sign-out control for the link to lead anywhere. If `/settings`
does not already expose one, Phase 28 adds it to the **Account** tab (Phase 27's third tab, which
already holds the account-scoped actions), calling the existing sign-out path. This is a Server
Action on the user's own session client; it is not a new API surface and the extension never calls
it.

### 4.3 What this deliberately does not touch

- **The retry queue.** Entries are stamped with the signed-in email and a mismatch is discarded
  **silently** at drain time (Phase 20) — "not the current user's to know about". After switching
  accounts, the previous account's queued captures are dropped without a message, and that stays
  true. Announcing them would tell the new user that the previous one had unsent applications.
- **The badge count.** It counts what is queued, which after a switch may be entries that will be
  discarded. Making the badge account-aware means reading the stamp to decide what to display, which
  is one step from displaying it. Out of scope, and §4.3 is where a future reader finds out that it
  was considered.

---

## 5. Copy

New keys in **both** `en.json` and `pl.json` with full parity (§8.6):

- `board.empty*` — the title, the line about what the board is for, and the extension sentence. The
  existing `board.emptyTitle` / `board.emptyDescription` are re-used or replaced, not duplicated.
- `popup.manageAccount` (extension catalogs, `use-intl` shared) — the control's label.
- `settings.account.signOut` — if the web control is new.

Polish is the default locale, so the Polish string is the one to read aloud when judging whether the
empty state sounds like a product or like an error.

---

## 6. Testing

- **`board.test.tsx`** — with an empty job list, the add-job trigger is in the output. This is the
  regression that matters: the defect was that a component existed in one branch only, and only a
  render assertion on the empty branch catches its return.
- **`board.test.tsx`** — with an empty job list, the search input is **absent**; with jobs, present.
- **Popup** — the signed-in branch renders the manage-account control; clicking it calls
  `chrome.tabs.create` with the resolved API origin (`api-base.ts`, not a literal — the Phase 27b
  lesson about three copies of one origin applies to the fourth).
- **`e2e/a11y.spec.ts`** — `/preview?rows=0` audited in both themes.
- **`e2e/extension.spec.ts`** — the popup's signed-out branch is already asserted; the signed-in
  branch cannot be (the harness has no session and, per Phase 25, must never fabricate one), so the
  control is covered by the unit test and the e2e is unchanged. Stated here so the gap is on purpose.

---

## 7. Out of scope (deliberately)

- A real sign-out **in** the extension (see §2.1 — it needs an endpoint, and the endpoint costs more
  than the click it saves).
- Clearing or re-attributing the retry queue on an account change (§4.3).
- Any onboarding flow, tour, or sample data (§3.4).
- The Chrome Web Store link (backlog 4.4; §3.3).
- An account **switcher** in the popup. The extension cannot hold two sessions, because it holds
  none.

---

## 8. Definition of done

- [ ] The board's action row renders in both states; `AddJobDialog` is reachable from an empty board.
- [ ] The search field is hidden when there is nothing to search.
- [ ] The empty panel says what the board is for and describes the extension in prose, with no link.
- [ ] `/preview?rows=0` renders a genuinely empty board and is in the a11y gate, both themes.
- [ ] The popup's signed-in branch routes to `/settings` in a new tab, labelled as navigation.
- [ ] `/settings` has a sign-out control.
- [ ] Copy in both catalogs with key parity; Polish reads as the default, not as a translation.
- [ ] No seeded or demo job rows anywhere in the product path.
- [ ] Gate green: typecheck · lint · `test:coverage` ≥85% · build.
