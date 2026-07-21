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
- **Library: dnd-kit (Phase 12).** Hand-rolled HTML5 drag-and-drop could highlight a target column
  but never report *where* in it the card would land — the API has no drop index — so the gap opened
  at the bottom of the column while the card landed wherever the sort put it. That mismatch is what
  forced the change. dnd-kit reports the element under the pointer, which buys three things at once:
  - a gap that opens **exactly where the card will land**, including between two cards;
  - **keyboard dragging**, closing the accessibility gap open since Phase 4 (§8);
  - **touch**, which HTML5 DnD does not support at all — the board was undraggable on a phone.
- **Structure:** a `DndContext` on the board; each column is both a `SortableContext`
  (`verticalListSortingStrategy`, so cards slide apart to open the gap) and a `useDroppable`, so an
  **empty** column — which has no cards to hover — is still a valid target. A `DragOverlay` carries
  the card under the pointer; the original stays in place at 40% opacity so the gap it leaves reads
  as *its* gap.
- **Drag preview:** while a drag is in flight the board holds a preview of the column contents and
  reflows it on every `dragover`. Nothing is persisted until the drop, and the preview is discarded
  either way. The reordering itself is a pure function (`lib/ordering.ts`), so it is unit-tested
  without a DOM.
- **The pointer sensor has a 5 px activation distance**, or a plain click on a card would be
  swallowed as a drag and never open the detail dialog.

### 3.4a Manual ordering (`jobs.position`)

Dropping a card *between* two others only means something if the position survives a refresh, so
migration `0005_job_position.sql` adds `position double precision`.

- **One comparable scale.** A row with no stored position sorts at `-created_at`, so cards that have
  never been dragged keep the newest-first order the board has always had, and a dragged card
  interleaves with them correctly. No backfill migration, no two-tier sort.
- **Fractional positions.** Inserting between two neighbours takes their midpoint, so a drop writes
  **one row** instead of renumbering the column. Repeated midpoint insertion at the same spot
  eventually exhausts float precision; at ~30 successive splits it is still exact, which is far
  beyond realistic use, and a renumbering pass can be added if that ever changes.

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
