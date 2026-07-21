---
name: design-system
description: Use when building or restyling ANY DidIApply UI — a page (login, dashboard, analytics, job detail), a component, or the extension popup. Encodes the "Signal & Pipeline" visual language (Spec 07) so generated UI is on-brand across web and popup: cool neutrals, one cobalt accent, semantic ghost colours, pipeline hues, depth from elevation not gradients, light + dark.
---

# DidIApply design system — "Signal & Pipeline"

The full spec is [Spec 07](../../../docs/specs/07-design-system.md); the **source of truth for values**
is [`src/app/globals.css`](../../../src/app/globals.css). The extension popup imports that file, so the
**same tokens style web AND popup** — build once, both surfaces stay consistent.

## The one-paragraph brief

DidIApply brings order to a chaotic job hunt and detects ghost postings. UI should feel calm,
organized, quietly confident. **One cobalt accent** used sparingly for primary action; **green/amber/
red strictly for ghost risk** (never decoration); **pipeline stage hues** so board status reads at a
glance; cool-biased neutrals (not pure grey); **depth from elevation + shadow, never gradients**; both
themes designed; **mono numerals** for scores/salary/counts.

## Hard rules

1. **Never hand-edit `src/components/ui/**`** — those are pristine shadcn. Compose in `features/**` /
   `components/shared/**`. (See the `add-shadcn-component` skill.)
2. **Style through tokens, never raw hex.** Use the Tailwind utilities the tokens generate — a new
   colour means a new token in `globals.css`, not an inline `#hex`.
3. **No gradient / mesh / "AI" backgrounds.** Elevation = layered `background`→`card` + soft shadow.
4. **The green/amber/red trio is semantic (ghost risk) only.** Don't use it as accent or decoration.
5. **Both light and dark must be legible** — the app uses `next-themes` (`class` strategy).

## Token cheat-sheet (Tailwind utilities)

- **Neutrals:** `bg-background` (canvas), `bg-card` / `bg-popover` (raised), `bg-muted` / `bg-secondary`
  (subtle), `text-foreground`, `text-muted-foreground`, `border-border`.
- **Accent:** `bg-primary text-primary-foreground` (primary buttons), `ring-ring` (focus),
  `bg-accent text-accent-foreground` (soft hover). One primary action per view.
- **Ghost risk (semantic):** `bg-good` / `bg-good-soft` / `text-good`, and `…-caution…`, `…-risk…`.
  Bands: clear 0–29 (green), caution 30–59 (amber), high_risk 60–100 (red).
- **Pipeline stages:** `bg-pipeline-{saved|applied|interviewing|offer|rejected|ghosted}`.
- **Charts:** `bg-chart-1..5` (cobalt/teal/violet/emerald/amber) — never greyscale.
- **Shape/type:** rounded via `--radius` (12px) — `rounded-md/lg`, pills for badges; `font-mono` +
  `tabular-nums` for all figures; uppercase labels get `tracking-wide`.

## Recipes

- **Primary button:** shadcn `<Button>` (default variant → cobalt). Secondary → `variant="outline"`,
  tertiary → `variant="ghost"`.
- **Ghost badge:** soft semantic badge + leading `bg-current` dot + mono score — copy
  `src/features/jobs/components/ghost-badge.tsx`.
- **Pipeline marker:** `<span className="size-2 rounded-sm bg-pipeline-{status}" />` before a label.
- **Metric / KPI:** big `font-mono tabular-nums` number; wear `text-risk` when the value is the one to
  worry about (see the analytics Insights card).
- **Card:** `<Card>` on the `bg-background` canvas; border + soft shadow carry elevation.

## Adding a new page (login, dashboard, a future page) or a popup view

1. Start from shadcn primitives; lay out with flex/grid + `gap`.
2. Canvas `bg-background`; content in `Card`s; one `bg-primary` action.
3. Encode state in **form + colour** (a badge, a coloured marker), not just text.
4. Figures in `font-mono tabular-nums`.
5. Verify **both themes** and (if it's shared) that the popup still looks right — same tokens, so it
   should.

## Before you finish

- Did you introduce any raw hex or a gradient? Replace with a token / elevation.
- Did any non-ghost element borrow the green/amber/red trio? Recolour it (accent or neutral).
- New logic (not styling)? It still ships with tests under the 85% gate (see `write-tests`).
