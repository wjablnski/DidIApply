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
| E2E | **Playwright** (`playwright.config.ts`, tests in `e2e/`) |
| Path alias | `@/*` resolved in `vitest.config.ts` |

Scripts:

```bash
npm test               # unit: run once
npm run test:watch     # unit: watch mode
npm run test:coverage  # unit: run + enforce the 85% gate
npm run test:e2e       # e2e: Playwright (auto-builds + starts the app)
npm run test:e2e:ui    # e2e: Playwright debug UI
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
- `src/components/**` **and every `src/**/*.tsx`** — presentational shadcn/ui + view components
  (including feature-level components like the Kanban board). Covered by component/e2e tests where
  they carry logic, not by the unit gate; logic worth locking down is extracted into tested `*.ts`
  `features/**` modules.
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

- [ ] New/changed **logic** has colocated unit tests; new user-facing flows have an e2e test.
- [ ] `npm run test:coverage` passes (≥85%, gate green).
- [ ] `npm run typecheck`, `npm run lint`, and `npm run build` pass.
- [ ] No network/DB calls in unit tests.
- [ ] **CI is green** (the same checks run in GitHub Actions).

---

## 7. Continuous Integration (CI/CD)

GitHub Actions ([`.github/workflows/ci.yml`](../../.github/workflows/ci.yml)) is the automated gate.

- **Triggers (one run per change):** `pull_request` into `main` validates feature branches; `push`
  runs only on `main` (post-merge). This avoids the double run you get when both events fire for the
  same commit. To get CI on a branch before it's ready, open a **draft PR**.
- **Jobs (a DAG — the app is built exactly once):**
  - **`static`** — `typecheck` + `lint`.
  - **`test`** — `test:coverage` (**fails below 85%**); uploads the coverage artifact.
  - **`build`** — `npm run build`, then uploads the `.next` output as an artifact (cache excluded).
  - **`e2e`** (`needs: build`) — restores the build artifact, installs Playwright Chromium, and runs
    `test:e2e` via `next start` (**no rebuild**), with **dummy public Supabase env** (no secrets).
    Uploads the Playwright report.
  - `static`, `test`, and `build` run in parallel; only `e2e` waits on `build`.
- **Node:** 22 (npm cache). Superseded runs are cancelled. Least-privilege `permissions: contents: read`.

> Branch protection on `main` should require the `static` / `test` / `build` (and ideally `e2e`)
> checks before merge — configure this in GitHub repo settings.

**Deployment (CD)** is not wired yet — planned via Vercel (Next app) + Supabase migrations in a later
phase; this document is updated when it lands.

---

## 8. Current status

Unit infra live; logic layer at **100%** coverage (types, env, ghostbuster rules, jobs board helper,
auth schema, `cn`) across 61 tests. Playwright e2e live with an auth smoke suite (login render +
unauthenticated redirect). CI runs the full gate on every branch and PR.
