# 2026-07-08 — Phase 2: Foundation

- **Type:** Application scaffold / Architecture
- **Phase:** 2 — Foundation
- **Branch:** `feat/foundation-scaffold`
- **Breaking changes:** None (first application code).

---

## What changed

Stood up the runnable foundation for the web app + backend: Next.js scaffold, Supabase auth &
clients, the shared domain model, the DB migration, base shadcn/ui + theming, and the **testing
infrastructure with an enforced 85% coverage gate**.

### Tooling / stack landed
- **Next.js 16.2** (App Router, TypeScript strict, Turbopack) + **React 19.2**.
- **Tailwind v4** + **shadcn/ui** (base-nova / Base UI, lucide icons). Components added: button,
  card, dialog, badge, dropdown-menu, tabs, sonner, switch, input, label, select, tooltip,
  separator, skeleton.
- **Supabase**: `@supabase/supabase-js` + `@supabase/ssr`.
- **Zod v4**, **Zustand** (for Phase 4 DnD), **OpenAI SDK** (server-only, wired for Phase 3),
  **next-themes** (dark/light).
- **Vitest** + `@vitest/coverage-v8` + Testing Library.

### Added — application
- `src/types/{job,parse-job}.ts` — the **single source of truth** domain model & wire contracts
  (Job, enums, GhostReason, `ghostBand`, ParseJob request/response, error envelope). Mirrors Specs 01 & 02.
- `src/lib/env.ts` — request-time env getters (throw only when called → build-safe).
- `src/lib/supabase/{client,server,middleware}.ts` — RLS-scoped browser & server clients + session refresh.
- `src/lib/openai.ts` — `server-only` OpenAI client (compile-time guard against client-side import).
- `src/features/ghostbuster/rules.ts` — canonical ghost reason registry + score math (Spec 02 §5.1).
- `src/features/jobs/lib/board.ts` — Kanban grouping/counting helpers (Spec 04 §3).
- `src/features/auth/` — `LoginInput` schema, `authenticate`/`signOut` Server Actions, `LoginForm`.
- `src/app/` — `(auth)/login`, protected `(dashboard)/dashboard`, root redirect; layout wired with
  ThemeProvider + TooltipProvider + Toaster.
- `src/proxy.ts` — Next "proxy" (session refresh + route guard).
- `supabase/migrations/0001_init.sql` — full Spec 01 schema (enums, tables, RLS, indexes, triggers).
- `.env.example`, `components.json`, Vitest config/setup.

### Added — tests (61, logic layer at 100%)
- `types/job.test.ts`, `types/parse-job.test.ts`, `features/ghostbuster/rules.test.ts`,
  `features/jobs/lib/board.test.ts`, `lib/env.test.ts`, `features/auth/schema.test.ts`,
  `lib/utils.test.ts`.

### Added — docs
- `docs/specs/05-testing-strategy.md` — the testing spec + coverage policy.
- `claude.md` — testing mandate callout, updated stack/principles/structure/log/roadmap/commands.

---

## Why these choices

- **Contracts defined once, in `src/types/`.** The API route (Phase 3), dashboard (Phase 4), and
  extension (Phase 5) all import the same Zod schemas — no drift across the three clients.
- **Build-safe env access.** Getters throw at call time, not import time, so `next build` succeeds
  without secrets and misconfiguration fails loudly at runtime.
- **`server-only` on the OpenAI client** turns the "extension/browser must never call OpenAI"
  security invariant into a compile error, not a convention.
- **shadcn base-nova (Base UI)** is what the current CLI scaffolds; composition uses the `render`
  prop pattern. `src/components/ui/**` stays pristine.
- **`proxy.ts` over `middleware.ts`** — Next 16 deprecates the `middleware` filename; adopting
  `proxy` now avoids the warning and future breakage.
- **85% coverage gate scoped to logic.** Enforcing the gate over `types`/`lib`/`features` (not the
  view layer) keeps it meaningful — it measures 85% of *logic*, and pushes logic out of components
  into tested feature modules.

## Verification

- `npm run typecheck` ✅ · `npm run test:coverage` ✅ (61 tests, 100% on the gated set) ·
  `npm run build` ✅ (routes `/`, `/login`, `/dashboard`, proxy active).

## Follow-ups

- Apply `0001_init.sql` to the Supabase project and set `.env.local` (manual, needs project creds).
- Phase 3: implement `/api/parse-job` against the contracts in `src/types/parse-job.ts`.

---

*Linked from [`claude.md` → Architecture Log](../../claude.md#5-architecture-log).*
