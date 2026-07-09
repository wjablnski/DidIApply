# 2026-07-08 — Multi-environment setup (staging / production)

- **Type:** Platform / Configuration
- **Branch:** `feat/multi-environment-setup` (stacks on the CI branch)
- **Breaking changes:** None.

---

## What changed

Introduced cleanly separated **staging / production** tiers (plus local development) across the database, web app, and
(future) extension, driven by a single canonical `APP_ENV` switch. Host-agnostic per the current
"deploy target undecided" decision. Full design: [Spec 06 — Environments](../specs/06-environments.md).

### Added — config
- **`APP_ENV`** in [`src/lib/env.ts`](../../src/lib/env.ts): `getAppEnv()` (`development | staging |
  production`) resolves `NEXT_PUBLIC_APP_ENV` → `APP_ENV` → default `development`, throws on an
  unknown value; plus `isProduction()`. Unit-tested (85% gate maintained).
- **`EnvBadge`** ([`src/components/shared/env-badge.tsx`](../../src/components/shared/env-badge.tsx)) —
  shows the tier in the dashboard header, renders nothing in production.

### Env config stays local; other tiers live in CI/CD
- **The repo keeps only local values.** `.env.example` (copied to `.env.local`) gains
  `APP_ENV`/`NEXT_PUBLIC_APP_ENV` and is the **only** env file committed — there are **no**
  `.env.<tier>.example` files. staging/production values live in **GitHub Environment secrets**
  and are injected at build/deploy time.
- [`supabase/README.md`](../../supabase/README.md) — per-tier project isolation + migration workflow;
  `supabase/.gitignore` for CLI working files.

### Added — CD skeleton with per-Environment secret injection
- [`.github/workflows/deploy.yml`](../../.github/workflows/deploy.yml): `push` to `staging`/`main`
  (+ `workflow_dispatch`) sets `environment: <tier>`, so `${{ secrets.X }}` resolves to **that tier's**
  values (same secret names across environments). The **build** step injects `NEXT_PUBLIC_*` (inlined)
  plus server secrets; migrations run per tier and are **skipped until secrets exist** (safe to merge);
  a required-reviewer rule on `production` gates prod. The app-deploy step is a host placeholder.

### Added / updated — docs
- `docs/specs/06-environments.md`, spec index, and the registry (stack, structure, spec table,
  Architecture Log). This change-log entry.

---

## Why

- **Isolation over flags.** A separate Supabase project per tier means a leaked staging key or a bad
  test migration can never touch production data — far safer than one DB toggled by a column.
- **One switch.** `APP_ENV` (not `NODE_ENV`, which can't express custom tiers) gives every surface —
  app, extension, CD — a single, validated source of truth.
- **Host-agnostic now.** Deploy target is undecided, so the app only depends on standard env vars +
  `next build`/`next start`; the CD `deploy` step is a clearly-marked placeholder.
- **Safe to merge early.** Migrations and prod gating activate only once GitHub Environment secrets
  are configured, so nothing breaks before real projects exist.

## Verification

- `npm run typecheck` ✅ · `npm run lint` ✅ · `npm run test:coverage` ✅ (85% gate held) ·
  `npm run build` ✅.

## Follow-ups

- Create the two Supabase projects (`didiapply-staging`, `didiapply-prod`); in each GitHub Environment
  (`staging` / `production`) add the tier's secrets (`NEXT_PUBLIC_SUPABASE_URL`,
  `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `OPENAI_API_KEY`,
  `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF`, `SUPABASE_DB_PASSWORD`); add a required reviewer on
  `production`. Full steps: [Spec 06 §9](../specs/06-environments.md#9-setup-steps).
- Pick a deploy host and replace the `deploy` placeholder step.
- Phase 5: extension build variants (`build:ext:staging|prod`).

---

*Linked from [`claude.md` → Architecture Log](../../claude.md#5-architecture-log).*
