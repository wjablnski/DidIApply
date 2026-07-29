# Interface-guideline fixes — font subset, destructive confirmation, tab in the URL

**Date:** 2026-07-29
**Type:** fix (UI correctness & interface guidelines)
**Scope:** `src/app/layout.tsx`, dashboard shell, job card, add-job dialog, mode toggle, both message catalogs
**Migration:** none · **Dependency:** none

---

## Why

A guideline pass over the whole web surface (Vercel's Web Interface Guidelines) turned up a
short list of real defects rather than style opinions. Five of them are fixed here. They have
nothing in common except that each is invisible in review and visible to a user.

## What changed

### 1. `latin-ext` on both fonts — the one with actual user impact

`Geist` and `Geist_Mono` were loaded with `subsets: ['latin']`. **Polish is this product's
default locale**, and of `ą ć ę ł ń ó ś ź ż` only `ó` is in the `latin` subset. Every other
Polish diacritic was being rendered from a fallback font — a different face, different metrics,
mid-word, on the locale most users see first. `subsets: ['latin', 'latin-ext']` on both.

This is the one change in the PR a user would notice unprompted.

### 2. `themeColor` in the `viewport` export

The document had no `theme-color`, so a mobile browser painted its chrome its own default
colour above a dark app. Both entries are the real `--background` tokens from `globals.css`
(light `#f5f7fb`, dark `#0c0e14`) behind `prefers-color-scheme`, and they live in the `Viewport`
export rather than `metadata`, which is where Next has wanted them since 14.

### 3. Deleting a job asks first

Deleting a card was **one click on a menu item**, and it is genuinely irreversible: the row is
gone and `job_events.job_id` is `on delete cascade`, so the Phase 17 timeline goes with it. A
"job deleted" toast is not a recovery path.

Undo was considered and rejected: re-creating the row hands back a *new* card with no history —
a different job wearing the same title. So the guard is asked before the fact. The dialog names
the job (`"{title}" at {company}`), which is the part that actually catches a click that landed
on the wrong card, and it is deliberately **lighter than the account-deletion panel** (Spec 19
§6.1, which makes the user type their own email): that one destroys everything, this one loses a
card the user can re-add in five seconds.

It is composed from the existing `Dialog` rather than adding shadcn's `alert-dialog` — no new
component in the pristine `src/components/ui/**`, no new dependency. `destructive` is the one
legitimate red outside ghost risk (Spec 07 §4).

Crucially the confirmation sits **behind the shell's `remove`**, not on the menu item, so the
card's ⋮ menu and the detail dialog cannot drift into one confirming and the other not.

That routing has one consequence worth stating, because it is the part the first build got wrong:
the detail dialog's own footer calls the same `remove`, so a confirmation raised from there would
open **on top of an already-open modal**. The two dialogs are siblings, not nested, so that is two
focus traps over each other and an `Escape` that both of them handle — the user answers "no" and
the detail dialog disappears anyway. `remove` therefore **closes the detail dialog** when the
request came from it, and **cancelling reopens it** (a `useRef`, since which dialog asked is
transient bookkeeping that must never cause a render of its own).

### 4. The dashboard tab lives in the URL

The board/analytics tab was `useState`, so "look at this" was un-sendable, a reload always
dropped the user back on the board — and so did the background `router.refresh()`.

`board-tabs.ts` mirrors `settings-tabs.ts` exactly, including its posture: the value arrives from
the query string, so it is **untrusted input** — unknown, missing, repeated (`?tab=a&tab=b`
arrives as an array) or hostile values narrow to the default and **never throw**. `board` is
first and therefore the fallback: a broken link should land on the page's subject, not on a panel
of statistics. `boardTabUrl` preserves everything else in the query (`?job=` holds the open
detail dialog) and **drops the parameter entirely** for the default tab, so clicking back to the
board returns the canonical URL rather than a noisier equivalent.

It syncs with **`history.replaceState`, not `router.replace` and not `push`** — the same
reasoning as the settings tabs: the server render does not depend on the tab beyond its initial
value, so a soft navigation per click would re-run four Supabase reads to produce identical
markup, and two tabs on one page are not two history entries (pushing them would make Back mean
*previous tab* and trap the user on `/dashboard`).

Only the **tab** goes in the URL. The search field deliberately does not: it would mean a
`replaceState` per keystroke.

### 5. Two small ones

- The job card's "open original" was a `DropdownMenuItem` calling `window.open`. It is now a real
  `<a href target="_blank" rel="noopener noreferrer">` via `render={…}` — middle-click, ⌘-click,
  "copy link address" and the status bar all work again, and it is a link to a screen reader.
- `transition-all` → `transition-transform` on the mode toggle's two icons (only the transform is
  animated; `transition-all` also animates properties that change on theme switch). Other
  `transition-all` hits are inside pristine `src/components/ui/**` and were left alone.
- `autoComplete="off"` (plus `data-1p-ignore` / `data-lpignore`) on the manual-entry fields. A
  job title, company and salary are not the user's own details, and password managers were
  offering to fill them.

## Deliberately not changed

`observability-dashboard.tsx`'s `toLocaleString('en-US')` reads like a hardcoded locale, but the
entire operator page is English-only and untranslated by design — an explicit, deterministic
locale is the correct call there, not a defect.

## Verification

`npm run typecheck` ✅ · `eslint .` ✅ · `npm run test:coverage` ✅ (99.01%) · `npm run build` ✅

`board-tabs.ts` is `features/**/*.ts` and therefore under the gate: `board-tabs.test.ts` pins
every declared tab, the fallback, the repeated-key array, that hostile values never throw, and
each `boardTabUrl` case (writes, drops for the default, preserves `?job=`, replaces rather than
appends, keeps path and hash). The new components are `.tsx` and excluded from the gate as the
view layer always has been.
