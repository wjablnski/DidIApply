# Spec 07 — Design System ("Signal & Pipeline")

- **Status:** 🔵 Implemented (token system live in `src/app/globals.css`; web + popup — Phase 8; see [change log](../changes/2026-07-20-design-system.md))
- **Owner:** Design / Frontend
- **Depends on:** [04 — Dashboard UI/UX](04-dashboard-ui-ux.md)
- **Consumed by:** every UI surface — dashboard, login, analytics, job detail, **and the extension popup**
- **Skill:** [`.claude/skills/design-system/`](../../.claude/skills/design-system/SKILL.md) encodes this spec so any session generates on-brand UI.

---

## 1. Goal & philosophy

DidIApply brings **order and confidence to a chaotic job hunt** and **detects deception** (ghost
postings). The visual language serves that: calm and organized, quietly confident, and legible at a
glance. One design language across **every surface** — the Next dashboard and the extension popup —
because the popup imports the same `globals.css` and reuses the app's shadcn components via the `@`
alias.

**Principles**

1. **One accent, used sparingly.** A single confident **cobalt** carries primary action. Everything
   else is quiet so the accent stays meaningful.
2. **Colour means something.** The **green/amber/red trio is reserved strictly for ghost risk** (a
   semantic state), never decoration. **Pipeline stages** get their own progression of hues so board
   status reads without reading.
3. **Chosen neutrals.** Surfaces are cool-biased (a hair toward the accent), not pure grey — the old
   theme was literally chroma-0 greyscale, which is why it read as flat.
4. **Depth from elevation, never gradients.** Layered surfaces (`background` → `card`) + soft shadow.
   **No "AI" gradient / mesh backgrounds** — a hard constraint.
5. **Both themes designed.** Light and dark are each tuned (not inverted); the accent works on both
   grounds.
6. **Data looks like data.** Figures — ghost scores, salary, counts — use the mono face with
   `tabular-nums`, reinforcing the "detector" identity.

---

## 2. Tokens (source of truth: `src/app/globals.css`)

All colours are CSS custom properties consumed through Tailwind v4 `@theme inline`, so a token change
re-skins every shadcn component at once. Values below are the canonical palette.

### 2.1 Neutrals & accent

| Token | Light | Dark | Role |
| --- | --- | --- | --- |
| `--background` | `#f5f7fb` | `#0c0e14` | app canvas |
| `--card` / `--popover` | `#ffffff` | `#14171f` | raised surfaces |
| `--secondary` / `--muted` | `#eef1f7` | `#1b1f2a` | subtle fills |
| `--foreground` | `#171a21` | `#edf0f6` | primary text |
| `--muted-foreground` | `#5c6474` | `#98a0b0` | secondary text |
| `--border` | `#e2e6ef` | `#262b38` | hairlines |
| `--primary` | `#3452e1` | `#6d86ff` | **accent** — primary action |
| `--accent` / `--accent-foreground` | `#e7ebfd` / `#2c3fb0` | `#1c2340` / `#aebcff` | accent-tinted hover/soft |
| `--ring` | `#3452e1` | `#6d86ff` | focus ring |
| `--destructive` | `#b02d22` | `#f2685a` | destructive action |

### 2.2 Ghost risk — semantic state (utilities `bg-good` / `text-risk` / `bg-caution-soft` …)

| Band | Score | Token (light → dark) | Soft fill |
| --- | --- | --- | --- |
| clear | 0–29 | `--good` `#0b7048` → `#33c089` | `--good-soft` |
| caution | 30–59 | `--caution` `#8a5a05` → `#f0b12f` | `--caution-soft` |
| high_risk | 60–100 | `--risk` `#b02d22` → `#f2685a` | `--risk-soft` |

### 2.2a Contrast (WCAG AA) — enforced, not aspirational

Every **text** token pair must clear **4.5:1** against the surface it sits on, in **both** themes.
The light palette originally failed on all four semantic pairs (good 2.69, caution 2.18, risk 3.33,
destructive 4.07 — the dark palette already passed), because the system was authored dark-first.
The light foregrounds above are the corrected values.

This is now a **CI gate, not a review habit**: `e2e/a11y.spec.ts` runs axe-core over the landing,
login and board surfaces in light *and* dark and fails on any WCAG 2.1 A/AA violation
([Spec 05 §6](05-testing-strategy.md)). A new token that fails contrast cannot merge.

Non-text marks (pipeline dots, chart fills, badge dots) are exempt from 4.5:1 — they carry no text
and are never the sole carrier of meaning (a label always accompanies them).

### 2.3 Pipeline stages (utilities `bg-pipeline-applied` …)

`saved` slate `#64748b` · `applied` cobalt `#3452e1` · `interviewing` violet `#7c5cfc` · `offer` teal
`#0fa99b` · `rejected` red `#e0483b` · `ghosted` zinc `#8a93a6` (dark variants in `globals.css`).

### 2.4 Charts

`--chart-1..5` = cobalt / teal / violet / emerald / amber — reach for these (via `bg-chart-*` or the
semantic/pipeline tokens) for any data viz; never greyscale bars.

### 2.5 Shape & type

- `--radius: 0.75rem` (12px); `--radius-sm` derived. Pills for badges/toggles.
- **UI type:** `--font-sans` (Geist Sans). **Data:** `--font-mono` (Geist Mono) + `tabular-nums`.
- Uppercase labels get letter-spacing; headings get `text-wrap: balance`.

### 2.6 Scrollbars

The native scrollbar is the one piece of browser chrome rendered *inside* our surfaces, and left
unstyled it reads as a different application — most visibly in a scrolling dialog. It is therefore
part of the system, styled in `@layer base` in `globals.css`:

- Thin, **transparent track**, thumb as a floating pill (`--input`), hover `--muted-foreground`.
- Coloured **through tokens**, so both themes follow automatically — no separate dark rules.
- `scrollbar-width` / `scrollbar-color` on `html` (inherited; Firefox + standard) plus a
  `::-webkit-scrollbar*` block (Chromium/Safari).
- The popup `@import`s this file, so **web and extension share one scrollbar treatment**.

### 2.7 Motion (Phase 11)

Timing is a token like colour is. The values live in `src/lib/motion.ts`, the shared primitives in
`src/components/shared/motion.tsx`, and the full rationale in
[Spec 08 §5a](08-landing-page.md#5a-motion-phase-11).

- **One easing** for the whole app — a gentle decelerate (`EASE_OUT`). Arriving content should look
  like it is settling, not like it is being thrown.
- **Three durations:** `feedback` (0.18 s, hover/press — must feel instant), `enter` (0.5 s), `demo`
  (0.9 s, the landing hero's drag loop). Nothing exceeds one second.
- **`transform` and `opacity` only.** Both are composited, so animations hold 60 fps and reach the
  panel's refresh rate without touching layout or paint. Animating width, height, `top` or
  `box-shadow` moves the work back onto the main thread.
- **`prefers-reduced-motion` is handled in CSS**, via `data-motion` + a media query in `globals.css`
  — not by branching on `useReducedMotion()`, which desynchronises SSR from the client and produces
  a hydration mismatch for the users who opted out. The e2e a11y suite asserts every `[data-motion]`
  element is opaque under reduced motion.
- **Animate to explain or to acknowledge, never to decorate.** The one looping animation in the
  product is the landing hero's drag demo, and it loops because it *is* the pitch.
- **The extension popup stays static** — no animation library in the MV3 bundle.

---

## 3. Component patterns

- **Buttons.** Primary = solid cobalt, one per view where possible. Secondary = `outline`. Tertiary =
  `ghost`. Never two competing solid-accent buttons in one area.
- **Ghost badge.** Soft semantic badge (`bg-{band}-soft text-{band}`) with a leading `bg-current` dot
  + mono score. See `src/features/jobs/components/ghost-badge.tsx`.
- **Board column.** Header carries a `size-2 rounded-sm bg-pipeline-{status}` marker before the label.
- **Analytics.** Insights first (summary before detail); the count that needs attention wears the risk
  colour; ghost-distribution bars use the semantic trio, pipeline bars use stage hues.
- **Cards.** `card` surface on `background` canvas + border + soft shadow for elevation.

---

## 4. Do / Don't

- ✅ Accent for the primary action; ✅ green/amber/red **only** for ghost risk; ✅ pipeline hues for
  stage; ✅ mono for figures; ✅ both themes legible; ✅ motion on `transform`/`opacity` only.
- ❌ No gradient/mesh/"AI" backgrounds. ❌ Don't spend the semantic trio on decoration. ❌ Don't
  hand-edit `src/components/ui/**` (compose in `features/**`). ❌ Don't reintroduce greyscale charts.

---

## 5. Acceptance criteria

- [x] All theming flows through tokens in `globals.css`; the extension popup inherits it via `@import`.
- [x] Ghost bands render green/amber/red; board columns carry pipeline markers; analytics bars are
      coloured semantically.
- [x] Light **and** dark both legible; no gradient backgrounds anywhere.
- [x] A `design-system` skill encodes these tokens + patterns for future sessions.
