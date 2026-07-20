# 2026-07-20 — Phase 8: Visual design system ("Signal & Pipeline")

- **Type:** Design system + re-skin (new spec)
- **Spec:** [07 — Design System](../specs/07-design-system.md)
- **Phase:** 8 — Visual design refresh
- **Branch:** `feat/design-system-phase-8`
- **Breaking changes:** None (visual only; token names added, none removed).

---

## What changed

The UI was the stock shadcn **monochrome** theme — every `--primary`/`--chart`/`--accent` sat at
chroma 0 (pure grey), which is exactly why it read as flat and colourless. Phase 8 replaces the token
system with a designed one, **"Signal & Pipeline"**, and wires the semantic colours into the
components that carry state.

### Tokens — `src/app/globals.css` (single source of truth; the popup `@import`s it)
- **Cool-biased neutrals** (canvas `#f5f7fb` / `#0c0e14`, layered `card` surfaces) instead of pure grey.
- **One cobalt accent** (`--primary` `#3452e1` / `#6d86ff`) for primary action; accent-tinted soft/hover.
- **Semantic ghost tokens** `--good` / `--caution` / `--risk` (+ `-soft`) → Tailwind `bg-good`,
  `text-risk`, `bg-caution-soft`, …
- **Pipeline stage tokens** `--pipeline-{saved…ghosted}` → `bg-pipeline-applied`, …
- **Coloured charts** (`--chart-1..5` = cobalt/teal/violet/emerald/amber), radius bumped to 12px.
- Both themes tuned independently; **no gradients** (depth from surfaces + shadow).

### Components wired to the new semantics
- `ghost-badge.tsx` — soft green/amber/red badge + leading dot + mono score (was grey + a lone amber).
- `board-column.tsx` — a `bg-pipeline-{status}` marker in each column header.
- `analytics-panel.tsx` — ghost-distribution bars use the semantic trio; pipeline-funnel bars use stage
  hues (`CountRow` gained an optional `barClass`).
- **Extension popup (`popup/App.tsx`)** — recomposed to the design language: brand glyph, a signed-in
  pill, a **live job-preview card** (title/company/host + the semantic ghost pill, from a `persist:false`
  scan on open), a cleaner settings section, and a signed-out prompt. Tokens alone recoloured the
  popup; this makes its *layout* match the system. (+3 pl/en popup keys.)

### Design-system skill
- `.claude/skills/design-system/SKILL.md` — encodes the tokens, hard rules (no gradients; semantic
  trio = ghost risk only; never hand-edit `components/ui`), and recipes, so any session generates
  on-brand UI for web **and** popup. Added to the skills index.

## Why these choices

- **Token-level re-skin.** Because both surfaces read from `globals.css` and the popup imports it, the
  whole product (dashboard + popup) re-skins from one file — no page-by-page rewrite.
- **Colour that means something.** The green/amber/red trio is reserved for ghost risk; pipeline stages
  get a separate hue progression — so board status and risk both read at a glance without collision.
- **Constraint honoured.** No "AI" gradient/mesh backgrounds; elevation carries depth.

## Verification

- `npm run typecheck` (app + ext) ✅ · `npm run test:coverage` ✅ · `npm run build` ✅ ·
  `npm run build:ext` ✅ (popup picks up the tokens) · `npx eslint .` ✅.
- A rendered proposal (light + dark, all key screens) was reviewed and approved before implementation.

## Follow-ups

- Page-level polish (login hero, dashboard header spacing), a11y contrast audit, and applying the
  chart tokens if/when richer charts land.

---

*Linked from [`claude.md` → Architecture Log](../../claude.md#5-architecture-log).*
