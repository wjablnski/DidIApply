# 2026-07-08 — CI/CD, Playwright e2e, and project skills

- **Type:** Tooling / Developer & AI experience
- **Branch:** `ci/pipeline-and-skills`
- **Breaking changes:** None.

---

## What changed

Added the automated quality gate (GitHub Actions), end-to-end testing (Playwright), and a set of
project-scoped Claude Code **skills** that encode this repo's conventions.

### Added — CI/CD
- **`.github/workflows/ci.yml`** — deduped triggers (`pull_request` for feature branches, `push` only
  on `main`) so each commit runs the pipeline **once**, structured as a DAG that **builds exactly once**:
  - **`static`** — typecheck + lint.
  - **`test`** — `test:coverage` (**fails below 85%**); uploads coverage.
  - **`build`** — `npm run build`, uploads the `.next` output as an artifact (cache excluded).
  - **`e2e`** (`needs: build`) — restores the build artifact and runs Playwright via `next start`
    (**no rebuild**), with **dummy public Supabase env** (no secrets); uploads the report.
  - `static`/`test`/`build` run in parallel; Node 22 with npm cache, run cancellation, least-privilege permissions.

### Added — e2e testing
- **Playwright** (`@playwright/test`), `playwright.config.ts` (production build via `webServer`,
  dummy Supabase env fallback), and `e2e/auth.spec.ts` (login page renders; unauthenticated
  `/dashboard` redirects to `/login`). Scripts: `test:e2e`, `test:e2e:ui`.
- `.gitignore` updated for Playwright artifacts; `lint` script made explicit (`eslint .`).

### Added — project skills (`.claude/skills/`)
- `add-feature` — add a Next.js feature/route/Server Action per the modular architecture.
- `add-shadcn-component` — shadcn/ui (base-nova) CLI + composition + theming rules.
- `supabase-data-access` — RLS-scoped clients, Server Action mutations, migration workflow.
- `chrome-extension-mv3` — MV3 popup/background/content, typed messaging, storage toggle (Spec 03).
- `write-tests` — Vitest unit (85% gate) + Playwright e2e conventions.
- `README.md` — skill index.

### Added / updated — docs
- `docs/specs/05-testing-strategy.md` — new CI/CD section + Playwright tooling/scripts.
- `claude.md` — CI/CD + e2e in the stack, skills section, structure, commands, Architecture Log.
- This change-log entry.

---

## Why

- **Automate the mandate.** The ≥85% coverage gate and the typecheck/lint/build checks now run on
  every push/PR, so `main` can't regress. CI mirrors the local Definition of Done exactly.
- **E2e without secrets.** Public pages render with dummy Supabase env, so CI validates real user
  flows (auth redirect, login render) without a live backend or leaked keys.
- **Skills = durable conventions.** Encoding "how we build here" as skills means every future Claude
  session (and contributor) follows the same architecture, testing, and security rules without
  re-deriving them — reducing drift and review overhead.

## Verification

- `npm run typecheck` ✅ · `npm run lint` ✅ · `npm run test:coverage` ✅ (61 tests, 100% on the gated set) ·
  `npm run build` ✅ · `npm run test:e2e` ✅ (2 passed).

## Follow-ups

- Enable branch protection on `main` requiring the `quality` (and `e2e`) checks.
- CD (Vercel deploy + Supabase migration apply) in a later phase.

---

*Linked from [`claude.md` → Architecture Log](../../claude.md#5-architecture-log).*
