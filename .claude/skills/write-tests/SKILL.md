---
name: write-tests
description: Use when writing or updating tests in DidIApply — Vitest unit tests (colocated, enforcing the ≥85% coverage gate) and Playwright end-to-end tests. Explains what to cover per layer, the coverage policy, and the commands.
---

# Writing tests (DidIApply)

The repo enforces **≥85% coverage** and every piece of business logic ships with tests. Full policy:
[Spec 05 — Testing Strategy](../../../docs/specs/05-testing-strategy.md).

## Unit tests (Vitest)

- **Colocate:** `board.ts` → `board.test.ts`. Name `*.test.ts` / `*.test.tsx`.
- **Import explicitly** from `vitest` (`describe`, `it`, `expect`, `vi`) — globals are on, but explicit
  imports keep `tsc` happy.
- **Style:** Arrange–Act–Assert; prefer `it.each` for pure functions.
- **No network / no real DB** in unit tests.
- **What to cover by layer:** Zod schemas → valid parse + each rejection path + refinements + enum
  boundaries; ghostbuster → score math, clamping, band thresholds; jobs → grouping/order/counts;
  env/lib → each branch (set/unset).
- **Coverage gate** is measured over `src/types`, `src/lib`, `src/features` (logic). The view layer,
  SDK wrappers (`lib/supabase/**`, `lib/openai.ts`), Server Actions, barrels, and `proxy.ts` are
  excluded — see `vitest.config.ts`. If a component has real logic, extract it into a tested
  `features/**` module rather than lowering the gate.

```bash
npm test               # run once
npm run test:watch     # watch
npm run test:coverage  # enforce the 85% gate
```

Gotcha: Zod v4 `z.uuid()` validates the UUID version/variant — use real v4 UUIDs in fixtures
(e.g. `11111111-1111-4111-8111-111111111111`), not `1111…1111`.

## End-to-end tests (Playwright)

- Live in `e2e/*.spec.ts` (separate from Vitest's `src/**`). Config: `playwright.config.ts`.
- Test user-visible flows against a running build (auth, board, ghost badge). Keep them resilient:
  assert on server-rendered text/roles.
- CI runs e2e with **dummy** public Supabase env values (no secrets); tests must not require a real
  backend to render public pages.

```bash
npx playwright install chromium   # once
npm run test:e2e
npm run test:e2e:ui               # debug UI
```

## Before every PR

- [ ] New/changed logic has colocated unit tests; relevant e2e added for new user flows.
- [ ] `npm run typecheck`, `npm run test:coverage`, `npm run build`, `npx eslint .` all green.
