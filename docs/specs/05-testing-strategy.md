# Spec 05 — Testing Strategy & Coverage Gate

- **Status:** 🔵 Implemented (infra live as of Phase 2)
- **Owner:** All
- **Depends on:** —
- **Consumed by:** every feature spec

---

## 1. Mandate (non-negotiable)

> **The repository must maintain at least 85% test coverage, and every piece of business logic —
> existing and new — ships with tests.** No PR may lower coverage below the gate.

This is enforced automatically: `npm run test:coverage` fails the build if any coverage metric
(statements / branches / functions / lines) drops below **85%**. CI and local runs use the same gate.

---

## 2. Tooling

| Concern | Choice |
| --- | --- |
| Test runner | **Vitest** (`vitest.config.ts`) |
| Coverage | **@vitest/coverage-v8**, thresholds 85% (statements/branches/functions/lines) |
| DOM env | **jsdom** |
| Component testing | **@testing-library/react** + `@testing-library/user-event` + `@testing-library/jest-dom` |
| Path alias | `@/*` resolved in `vitest.config.ts` |

Scripts:

```bash
npm test            # run once
npm run test:watch  # watch mode
npm run test:coverage  # run + enforce the 85% gate
```

---

## 3. Test layout

- **Colocated.** A unit test lives next to its subject: `board.ts` → `board.test.ts`.
- **Naming.** `*.test.ts` / `*.test.tsx`.
- **Style.** Arrange–Act–Assert. Prefer table-driven cases (`it.each`) for pure functions.
- **No network / no real DB in unit tests.** External I/O is mocked or covered by integration tests.

---

## 4. What the 85% gate measures

Coverage is enforced over the **business-logic layer**, which is where bugs cost the most:

**Included** (`coverage.include`):
- `src/types/**` — Zod schemas, enums, domain helpers.
- `src/lib/**` — pure utilities and typed helpers.
- `src/features/**` — feature logic (rules, reducers, stores, hooks, pure helpers).

**Excluded** (`coverage.exclude`, with rationale):
- `src/components/**` — presentational shadcn/ui + view components. Covered by component/e2e tests where they carry logic, not by the unit gate.
- `src/lib/supabase/**`, `src/lib/openai.ts` — thin SDK wrappers around third-party clients; exercised by integration tests against a live Supabase / mocked OpenAI.
- `src/features/**/actions.ts` — Next.js **Server Actions**; require a live Supabase session, covered by integration/e2e.
- `src/**/index.ts` — barrels (no logic).
- `src/proxy.ts`, generated/config files.

> Excluding the view layer keeps the gate meaningful: 85% of *logic*, not 85% diluted by JSX. When a
> component gains real logic, extract it into a tested `features/**` module (per "thin pages, fat
> features") rather than lowering the gate.

---

## 5. What to test, by layer

| Layer | Test focus |
| --- | --- |
| Zod schemas (`types/`) | valid parse, each rejection path, refinements, enum boundaries |
| Ghostbuster (`features/ghostbuster/`) | score math, clamping, band thresholds, reason registry integrity |
| Kanban logic (`features/jobs/`) | grouping/order, counts, DnD store transitions (Phase 4) |
| Parse-job route (Phase 3) | request/response validation, heuristics, error codes (integration) |
| Server Actions | happy path + auth failure (integration, mocked Supabase) |
| Components with logic | render + interaction via Testing Library |

---

## 6. Definition of Done (every PR)

- [ ] New/changed **logic** has colocated tests.
- [ ] `npm run test:coverage` passes (≥85%, gate green).
- [ ] `npm run typecheck` and `npm run build` pass.
- [ ] No network/DB calls in unit tests.

---

## 7. Current status (Phase 2)

Infra live; logic layer at **100%** coverage (types, env, ghostbuster rules, jobs board helper,
auth schema, `cn`). 61 tests. The gate is wired and green.
