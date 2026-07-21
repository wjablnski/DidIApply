# Spec 04 — Dashboard UI/UX (Kanban)

- **Status:** 🔵 Implemented (Kanban board, DnD, detail dialog, analytics — Phase 4; see [change log](../changes/2026-07-09-dashboard-kanban.md))
- **Owner:** Frontend
- **Depends on:** [01 — Database Schema](01-database-schema.md), [02 — Parse-Job API](02-api-parse-job.md)
- **Consumed by:** —

---

## 1. Goal

The web dashboard where users manage tracked applications on a **Kanban board**, inspect each job
(including its Ghostbuster score), and view basic analytics. **Every** UI element is built from
**shadcn/ui** and is dark/light-mode compatible with consistent spacing and typography.

---

## 2. Information Architecture

```
/(app)
├── /board        → Kanban board (default)
├── /job/[id]     → deep-link opens the Job Detail dialog over the board
└── /analytics    → Ghost & pipeline analytics
```

Top-level navigation uses shadcn/ui **`tabs`** (Board / Analytics) inside a shared app shell
(`src/components/shared/`). Theme toggle in the shell (dark/light).

The dashboard shares the sticky **`AppHeader`** (`src/components/shared/app-header.tsx`, Spec 08)
with the landing page — pipeline-dot logomark + "DidIApply" linking to `/`, with page-specific
controls (signed-in email, locale/theme toggles, sign-out) on the right. Above the tabs sits a
compact **summary strip** (`board-summary.tsx`): total / applied / interviewing / offer /
at-risk-pursued, mono `tabular-nums` figures with `bg-pipeline-*` markers and `text-risk` only when
the at-risk count is non-zero; counts come from the tested `features/analytics/stats` helpers.

---

## 3. Kanban Board

### 3.1 Columns = `job_status`
In board order: **Saved · Applied · Interviewing · Offer · Rejected · Ghosted**
(matches the `job_status` enum in [Spec 01 §3](01-database-schema.md#3-enumerated-types)).

### 3.2 Layout
- One column per status; each column header shows the status label + a shadcn/ui **`badge`** count.
- Cards render with shadcn/ui **`card`**. Columns scroll independently; the board scrolls
  horizontally on narrow viewports (no page-level horizontal scroll).
- **All six columns stay on a single row.** They flex to share the available width and stop at a
  readable minimum (`min-w-44`), past which the row scrolls horizontally using the app's custom
  scrollbar ([Spec 07 §2.6](07-design-system.md)). The board must **never wrap**: a wrapped pipeline
  reads as two unrelated groups and destroys the left-to-right progression the board exists to show.

### 3.3 Job Card contents
- Title (truncated), company, salary range (formatted with `currency`), work-mode `badge`,
  contract-type `badge`.
- **Ghost badge:** color-coded by band — `clear` (green), `caution` (amber), `high_risk` (red) —
  showing `ghost_score` as **`N/100`**, never a bare number: a lone figure tells the user neither its
  range nor which direction is bad. Band labels are a single consistent scale
  (**Low / Moderate / High risk**), not a mix of grammatical forms. Hover/focus shows a tooltip that
  **states what the score measures and its direction** (`0` = no warning signals, `100` = very likely
  a ghost posting) before listing the top `ghost_reasons`.
- Per-card shadcn/ui **`dropdown-menu`** (⋯): Open details, Move to status ▸, Open original URL, Delete.

### 3.4 Drag & Drop
- Dragging a card to another column updates `status`.
- **State separation (mandatory):** DnD/board state lives in a **Zustand** store
  (`src/features/jobs/store/boardStore.ts`), completely decoupled from the presentational
  components. The view reads selectors; it never owns board mutation logic.
- **Optimistic update:** move the card immediately in the store, then call the `updateJobStatus`
  **Server Action**. On failure, roll back and show an error **`toast`**.
- **Drops land at the end of the column — always** (Phase 12, revised). Mid-column insertion was
  built (sortable contexts, a live reorder preview, fractional midpoint positions) and then removed:
  the preview kept fighting the sortable's own displacement and mis-landing cards, and choosing an
  exact slot is not a decision this board needs. One drop target per column deletes the whole class
  of bugs and most of the machinery.
- **Library: dnd-kit** (`@dnd-kit/core` only — the sortable and utilities packages were removed with
  the mid-column model). Columns are the **only** droppables; cards are plain `useDraggable`s. That
  still buys the three things HTML5 DnD could not do: an honest drop affordance, **keyboard
  dragging** (grip handle → Space lifts, arrows steer, Space drops), and **touch**.
- **Affordances during a drag:** the card in the air is *removed from its source column*, so the gap
  closes behind it (cards below slide up via a framer `layout` transform); the hovered column shows a
  card-sized dashed **skeleton slot after its last card** — the literal spot the card will land. The
  slot only fades in and out: it sits at the end, so nothing below it ever needs to move.
- A `DragOverlay` carries the card under the pointer. It renders the presentation-only `JobCard`,
  never the draggable wrapper — two registrations under one id resolve to the wrong rect.
- **The pointer sensor has a 5 px activation distance**, or a plain click on a card would be
  swallowed as a drag and never open the detail dialog.

### 3.4a Ordering (`jobs.position`) — append-only

A drop is only meaningful if it survives a refresh, so `position` (migration `0005_job_position.sql`,
`double precision`) persists it. The semantics are deliberately minimal:

- **Every move appends**: the stored position is `max(effective position in the destination) + 1`.
  This happens in **one place** — the shell's `move()` — so the ⋮ menu (the accessible path) and a
  drop produce the same board.
- **One comparable scale.** A row that has never been moved sorts at `-created_at`, so untouched
  cards keep the newest-first order the board has always had (new captures appear at the top), and
  moved cards accumulate below in the order the user placed them. No backfill, no two-tier sort.
- Dragging the bottom card to the bottom of its own column is detected (`isLastInColumn`) and is a
  no-op — no write, no re-render.
- All of it is pure and unit-tested in [`lib/ordering.ts`](../../src/features/jobs/lib/ordering.ts);
  the DnD components stay presentational.

### 3.5 Board search (Phase 13)

- A search field above the columns filters the board to cards whose **title or company** contains the
  query. Filtering is client-side and per keystroke — the job list is already in memory, so there is
  nothing to debounce.
- **Normalization:** case-insensitive, whitespace-trimmed and **diacritic-folded**, so `lodz` finds
  `Łódź`. The folding must handle `ł` explicitly: it is a stroked letter, not a base + combining
  mark, so Unicode NFD cannot decompose it — the classic gap in diacritic-stripping for a
  Polish-default product.
- **Columns stay, cards filter.** Every lane remains visible (it is still a drop target); its header
  badge shows the **visible** count while a query is active. `BoardSummary` above the tabs is *not*
  filtered — it summarizes the pipeline, not the current view.
- **Motion:** cards animate out and in as the query changes (`AnimatePresence mode="popLayout"` over
  the existing `layout` transforms — exiting cards pop out of the flow so siblings slide up
  immediately). Opacity + scale only, per Spec 08 §5a; tagged `data-motion` so reduced motion pins
  them.
- **Empty-result fallback:** when nothing matches, the columns give way to a panel that echoes the
  query and offers a one-click **clear**. This is distinct from the empty-board card (no jobs at
  all), which keeps its existing copy.
- **Drag interplay:** dragging stays live while filtered, and a drop still appends after **all**
  cards in the column, hidden ones included — append is computed from the store (§3.4a), not from
  the view, so filtering can never reorder what the user is not looking at.
- Search is **view state**: it lives in the board component, resets on unmount, filters nothing in
  analytics, and is never persisted.

---

## 4. Job Detail — shadcn/ui `dialog`

Opened by clicking a card or navigating to `/job/[id]`. Contents:

- Full title, company, canonical URL (link out), source URL.
- **Editable: `status` and `description` (notes) only.** Everything else — title, company, salary,
  currency, work mode, contract type, `applied_at`, ghost score/reasons — is **extracted from the
  posting** and rendered read-only: it is a record of what the employer published, and letting a user
  rewrite it would corrupt the very data the ghost heuristics and analytics reason about. The
  restriction is enforced in the shared Zod `JobUpdate` schema (`.strict()`, two fields), so the
  Server Action rejects anything else — not just the UI.
- Enum values are always rendered through the i18n catalogs; a select shows the **translated label**,
  never the raw stored value (Base UI's `Select.Value` needs an explicit formatter for this).
- **`applied_at`** is displayed as the "when did I apply?" record — set on the first transition into
  `applied`, or stamped by the extension's auto-capture (Spec 03 §12). Never hand-edited.
- **Ghostbuster panel:** big score, band, and the list of `ghost_reasons` rendered as
  severity-colored `badge`s with their human labels.
- Save → success `toast`; validation error → inline + error `toast`.

---

## 5. Analytics Tab

- Pipeline funnel: count of jobs per `status`.
- Ghost overview: distribution across bands (`clear`/`caution`/`high_risk`), most common
  `ghost_reasons.code`, average `ghost_score`.
- **Insights (actionable):** a highlighted card surfacing the counts most worth acting on:
  - **`atRiskPursued`** — `high_risk` postings in an active-pursuit status (`applied`/`interviewing`):
    "you've applied to N likely-ghost postings" (rendered in a warning tone when > 0).
  - **`expired`** — postings carrying the deterministic `expired_posting` signal (JSON-LD
    `validThrough` in the past).
  - **`salaryDisclosed`** — how many postings disclosed pay (`N / total`).
- All aggregations are **pure functions** in `src/features/analytics/stats.ts` (unit-tested); the panel
  is presentation only.
- Built from shadcn/ui primitives (`card`, `tabs`, `badge`); charts follow the project chart palette.

---

## 6. Required shadcn/ui Components

| Component | Usage |
| --- | --- |
| `card` | Job cards, analytics tiles |
| `dialog` | Job detail / edit |
| `badge` | Status counts, work-mode/contract, ghost band, ghost reasons |
| `dropdown-menu` | Per-card actions |
| `tabs` | Board / Analytics nav |
| `toast` | Success/error feedback (optimistic-move rollback) |
| `switch`, `button`, `input`, `select`, `tooltip` | Detail form, theme toggle, filters |

> No custom unstyled components where a shadcn/ui equivalent exists. `src/components/ui/` stays
> pristine; composition happens in `src/features/jobs/`.

---

## 7. Data & State Flow

```
Server Component (board page)
   → fetch jobs (Supabase, RLS, user session)
   → hydrate Zustand boardStore
        ↑ selectors            ↓ actions (optimistic)
   Presentational components   Server Actions (updateJobStatus, updateJob, deleteJob)
                                   → Supabase (Zod-validated) → revalidate
```

- **Reads:** Server Components fetch RLS-scoped jobs on the server.
- **Writes:** **Server Actions** only (no direct client→DB writes), each Zod-validated.
- **Client state:** only ephemeral board/DnD/UI state lives client-side (Zustand).

---

## 8. Theming & Accessibility

- Dark/light via shadcn/ui theming; verify contrast for ghost-band colors in both modes.
- All interactive elements keyboard-navigable; DnD has a keyboard alternative (move via
  `dropdown-menu`). Ghost badges expose `aria-label` with the risk summary.

---

## 9. Acceptance Criteria

- [ ] Board renders six columns matching the `job_status` enum, in order.
- [ ] Cards, dialog, badges, dropdown-menu, tabs, toast are all shadcn/ui.
- [ ] DnD state is in Zustand, decoupled from view; moves are optimistic with rollback + toast.
- [ ] The detail dialog edits **only** `status` and `description`; every other field is read-only and
      `JobUpdate` rejects it server-side.
- [ ] No enum is ever shown as its raw stored value (`saved`, `full_time`, …) in either locale.
- [ ] Every user-facing number carries its unit or range; no bare figure is left unexplained.
- [ ] The board shows all six columns on one row, without horizontal scrolling when the viewport
      allows and **without ever wrapping** when it does not.
- [ ] Columns are visibly delimited lanes (bordered panel + recessed surface), with the surface
      hierarchy canvas → column → card holding in **both** themes.
- [ ] Job mutations go through Server Actions, Zod-validated against the shared `Job` schema.
- [ ] Ghost band colors are legible in dark and light mode.
- [ ] `/job/[id]` deep-links open the detail dialog.
- [ ] No page-level horizontal scroll; the board region scrolls instead.
