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
| E2E | **Playwright** (`playwright.config.ts`, tests in `e2e/`), **two projects** — see below |
| Path alias | `@/*` resolved in `vitest.config.ts` |

Playwright runs **two projects**, and they cannot be one:

| Project | `testDir` | Why it is separate |
| --- | --- | --- |
| `chromium` | `e2e/` (ignoring `e2e/extension/**`) | The web app against the built Next server. |
| `extension` | `e2e/extension/` | An MV3 extension can only be loaded by `chromium.launchPersistentContext` with `--load-extension` — there is no `browser.newContext()` path — so the fixture *replaces* `context` and cannot share the project above. It uses `channel: 'chromium'` (the full build; the default headless shell has no extension support) and requires `npm run build:ext` first, which CI runs. Details in [Spec 22 §4.2](22-closing-the-gate.md). |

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

## 6. Accessibility gate (`e2e/a11y.spec.ts`)

Accessibility and dark/light QA are a **CI check, not a manual sweep** — a one-off audit rots the
moment the next component lands.

- **Tool:** `@axe-core/playwright`, filtered to `wcag2a · wcag2aa · wcag21a · wcag21aa` (the level
  [Spec 04 §8](04-dashboard-ui-ux.md) commits to). Any violation fails the build.
- **Surfaces:** landing (`/`), login (`/login`), the board + analytics (`/preview`), and — since
  Phase 25 — the **extension popup** (`e2e/extension/popup.spec.ts`, at its real 400×600 size), each
  in **both themes**, driven by Playwright's `colorScheme` (which is what next-themes resolves in its
  default `system` mode, and what the popup's own `prefers-color-scheme` listener reads). Half of our
  colour decisions are theme-scoped, so a single-theme audit misses half the regressions; the light
  palette's four failing semantic pairs were found exactly this way.
- **One tag list, one summariser.** `e2e/axe.ts` holds both, and every audited surface imports them
  ([Spec 22 §4.4](22-closing-the-gate.md)). Two copies of a WCAG tag list drift, and the day they do,
  one surface is quietly held to a lower standard than the other.
- **Interactive state:** the job detail dialog is audited *after* opening it — focus trapping and
  labelling defects only exist post-interaction and are invisible to a static page scan.
- **Reduced motion:** every context runs with `reducedMotion: 'reduce'`. That is the contract from
  [Spec 08 §5a](08-landing-page.md) — under reduced motion each animated element must already sit in
  its final state — so the audit doubles as proof that nothing is left stuck at `opacity: 0`. A
  dedicated test walks every `[data-motion]` element and asserts exactly that.
- **Why `/preview`:** the real `/dashboard` requires a Supabase session e2e does not have. The
  preview route renders the same board/card/analytics components over mock data
  (`src/app/preview/mock-jobs.ts`) and is exposed to the test server by the **server-only**
  `ENABLE_PREVIEW=1` (set in `playwright.config.ts`). It is a **404 for every user in every other
  build**, and being server-only the flag can never leak into a client bundle or a deployed build's
  static output.
- **`/preview` is test infrastructure, not a demo.** It is the gate's only path to the board, so a
  board change that is not mirrored here leaves the suite passing against a page the product no
  longer resembles. It was briefly deleted in Phase 11 and restored for exactly this reason. Since
  Phase 25 **most of keeping it in step is a test, not a request**:
  [`mock-jobs.test.ts`](../../src/app/preview/mock-jobs.test.ts) iterates the exported enum arrays
  rather than listing values, so **adding** a `JobStatus`, a `ContractType`, a `DuplicateStatus`, a
  ghost band, a silence stage or a required `Job` column fails a unit test until a fixture covers it
  ([Spec 22 §5](22-closing-the-gate.md)).
  **What is still yours to remember:** `/preview` and `/dashboard` render the *same* `DashboardShell`,
  so a new panel inside it appears in both for free — but a board surface added **outside** that shell
  has to be added to the preview page as well. That one line is the whole remaining obligation.
- **Failure output:** violations are asserted as one readable line each (rule, impact, selector,
  element HTML, fix hint) rather than raw axe objects, so a red build says what to change.
- **Keyboard drag-and-drop is under test** since Phase 25 —
  [`e2e/board-keyboard-dnd.spec.ts`](../../e2e/board-keyboard-dnd.spec.ts) drives the grip handle
  (lift → steer → drop), asserts the count badges follow, that the drop appends, that `Escape`
  cancels, and that the ⋮ menu produces the same board ([Spec 22 §3](22-closing-the-gate.md)). It
  replaces this section's former *Known gap* note. **Pointer dragging stays untested on purpose**:
  synthesising a pointer drag through a real collision-detection pipeline is the classic flaky e2e,
  and the pointer path is the one a human exercises daily — the keyboard path is the one nobody
  notices breaking.

---

## 7. Definition of Done (every PR)

- [ ] New/changed **logic** has colocated unit tests; new user-facing flows have an e2e test.
- [ ] `npm run test:coverage` passes (≥85%, gate green).
- [ ] `npm run typecheck`, `npm run lint`, and `npm run build` pass.
- [ ] **`npm run test:e2e` passes, including the a11y gate** — new UI surfaces get added to
      `e2e/a11y.spec.ts`, and new colour tokens must clear WCAG AA in both themes.
- [ ] No network/DB calls in unit tests.
- [ ] **CI is green** (the same checks run in GitHub Actions).

---

## 8. Continuous Integration (CI/CD)

GitHub Actions ([`.github/workflows/ci.yml`](../../.github/workflows/ci.yml)) is the automated gate.

- **Triggers (one run per change):** `pull_request` into `main` validates feature branches; `push`
  runs only on `main` (post-merge). This avoids the double run you get when both events fire for the
  same commit. To get CI on a branch before it's ready, open a **draft PR**.
- **Jobs (a DAG — the app is built exactly once):**
  - **`static`** — `typecheck` + `lint`.
  - **`test`** — `test:coverage` (**fails below 85%**); uploads the coverage artifact.
  - **`build`** — `npm run build`, then uploads the `.next` output as an artifact (cache excluded).
  - **`e2e`** (`needs: build`) — restores the build artifact, runs **`npm run build:ext`** (the
    extension is a separate Vite target, so the restored Next build does not contain it), installs
    Playwright Chromium, and runs `test:e2e` via `next start` (**no rebuild**), with **dummy public
    Supabase env** (no secrets). Uploads the Playwright report, which covers both projects.
  - `static`, `test`, and `build` run in parallel; only `e2e` waits on `build`.
- **Node:** 22 (npm cache). Superseded runs are cancelled. Least-privilege `permissions: contents: read`.

> Branch protection on `main` should require the `static` / `test` / `build` (and ideally `e2e`)
> checks before merge — configure this in GitHub repo settings.

**Deployment (CD)** is not wired yet — planned via Vercel (Next app) + Supabase migrations in a later
phase; this document is updated when it lands.

---

## 9. Current status

Unit infra live; logic layer at **100%** coverage (types, env, ghostbuster rules, jobs board helper,
auth schema, `cn`) across 61 tests. Playwright e2e live with an auth smoke suite (login render +
unauthenticated redirect). CI runs the full gate on every branch and PR.
