# Spec 06 — Environments (staging / production)

- **Status:** 🔵 Implemented (config + scaffolding live); CD host TBD
- **Owner:** Platform
- **Depends on:** [01 — Database Schema](01-database-schema.md), [05 — Testing Strategy](05-testing-strategy.md)
- **Consumed by:** app, extension, CI/CD

---

## 1. Goal

Give DidIApply two cleanly separated deployed tiers — **staging** and **production** — plus local
**development**, across **all three surfaces** (database, web app, extension), with no chance of one
tier's data or keys leaking into another. One canonical switch (`APP_ENV`) drives behavior everywhere.

## 2. Tiers

| Tier | `APP_ENV` | Supabase project | Web app | Extension build | Reached by |
| --- | --- | --- | --- | --- | --- |
| Local | `development` | local stack *or* the `staging` project | `npm run dev` | unpacked, API=`localhost:3000` | developer |
| **Staging** | `staging` | `didiapply-staging` | `staging` branch deploy | `build:ext:staging` | push to `staging` |
| **Production** | `production` | `didiapply-prod` | `main` branch deploy | `build:ext:prod` | push to `main` |

> **Isolation, not flags.** Each deployed tier is a **separate Supabase project** with its own URL,
> anon key, and service-role key — never a shared database toggled by a column.

## 3. The canonical switch: `APP_ENV`

- `NODE_ENV` is **not** used to distinguish tiers (it only has `development`/`production`/`test`).
- **`APP_ENV`** ∈ `development | staging | production` is the single source of truth, resolved by
  [`src/lib/env.ts`](../../src/lib/env.ts) → `getAppEnv()`:
  - reads `NEXT_PUBLIC_APP_ENV` (available on server **and** client) first, then server-only `APP_ENV`,
    defaulting to `development`; throws on an unknown explicit value.
- `NEXT_PUBLIC_APP_ENV` is exposed so the UI can show which tier it is — see the `EnvBadge`
  ([`src/components/shared/env-badge.tsx`](../../src/components/shared/env-badge.tsx)), which renders
  the tier in the dashboard header and **nothing in production**.

## 4. Database (Supabase)

- One project per deployed tier (see [`supabase/README.md`](../../supabase/README.md)).
- **Same migrations everywhere.** [`supabase/migrations/**`](../../supabase/migrations) is the single
  source of truth, applied per tier via `supabase link --project-ref <ref> && supabase db push`.
- Each tier supplies its own `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` /
  `SUPABASE_SERVICE_ROLE_KEY`.

## 5. Web app

- **The repo holds only local values.** [`.env.example`](../../.env.example) is copied to `.env.local`
  for local dev and is the **only** env file committed. There are intentionally **no**
  `.env.<tier>.example` files — staging / production values live in the **CI/CD provider's secret
  store** (GitHub Environments, see §7) and are injected at build/deploy time.
- The app is **host-agnostic**: any platform that provides these env vars and runs `next build` /
  `next start` works. (If Vercel is chosen later: map Production→`main`, a Preview env→`staging`, and
  set env vars per Vercel environment instead of in the workflow.)

## 6. Extension (build-time tiering)

The extension is bundled, so the target is baked at **build time** (Phase 5):

- Env inputs per build: `API_BASE_URL` (the tier's app origin) and `APP_ENV`.
- Produce **two artifacts** with **distinct names + stable `key`s** (e.g. "DidIApply (Staging)") so
  staging and prod can be installed side-by-side, each with its own `host_permissions`.
- Scripts (to add with the extension): `build:ext:staging` / `build:ext:prod`.
- The no-secrets rule still holds — the extension only ever gets a public `API_BASE_URL`, never keys.

## 7. CI/CD — how the tiers are split

- **CI** ([`ci.yml`](../../.github/workflows/ci.yml)) validates every PR (Spec 05). It uses **dummy**
  public Supabase values for e2e, so it needs **no** real secrets.
- **CD** ([`deploy.yml`](../../.github/workflows/deploy.yml), skeleton): `push` to `staging` → deploy
  **staging**; `push` to `main` → deploy **production**; plus manual `workflow_dispatch`.

### The mechanism: GitHub Environments

Secrets are **not** in the repo — they live in **GitHub Environments** and are injected at build time.

1. **Settings → Environments** → create `staging` and `production`.
2. In **each** environment add the **same secret names** with that tier's **values**:

   | Secret | Used for |
   | --- | --- |
   | `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` | app (inlined at build) |
   | `SUPABASE_SERVICE_ROLE_KEY` / `OPENAI_API_KEY` | server runtime (never client) |
   | `SUPABASE_ACCESS_TOKEN` / `SUPABASE_PROJECT_REF` / `SUPABASE_DB_PASSWORD` | run migrations against the tier |

3. The deploy job sets `environment: <tier>`, so **`${{ secrets.X }}` automatically resolves to that
   tier's value** — one job definition, per-tier values, no `_STAGING`/`_PROD` name suffixes.
4. The **build** step injects `NEXT_PUBLIC_*` (they must exist at build to be inlined) plus the
   server-only secrets; the **deploy** step forwards them to the host's runtime.
5. Add a **required-reviewer** rule on `production` to gate prod deploys; optionally restrict each
   environment to its deployment branch (`production`→`main`, `staging`→`staging`).

The migrate + deploy steps are **guarded** and skip cleanly until the secrets exist, so `deploy.yml`
is safe to merge before any real project is wired up. The app "deploy" step is a **placeholder** for
the chosen host.

> **GitLab CI equivalent:** the same idea maps to *environment-scoped CI/CD variables* — define the
> same variable keys scoped to `staging` / `production` environments and reference `$VAR` in the job.

## 8. Secrets & security

| Secret | Where it lives | Never in |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_*`, `NEXT_PUBLIC_APP_ENV` | GitHub Environment secrets → inlined at build | — (public) |
| `SUPABASE_SERVICE_ROLE_KEY` | GitHub Environment secrets → server runtime | client bundle, extension |
| `OPENAI_API_KEY` | GitHub Environment secrets → server runtime | client bundle, extension |
| `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF`, `SUPABASE_DB_PASSWORD` | GitHub Environment secrets (CD only) | repo, client, extension |

## 9. Setup steps

### 9a. Supabase (do once per tier: staging, then production)

1. **Create the project** at [supabase.com](https://supabase.com) → *New project* (e.g.
   `didiapply-staging`, `didiapply-prod`). Choose a region and set a **database password** — save it
   (that's `SUPABASE_DB_PASSWORD`).
2. **Apply the schema**: SQL Editor → paste [`supabase/migrations/0001_init.sql`](../../supabase/migrations/0001_init.sql)
   → Run. (Or let CD run it — see below.)
3. **Collect values** (Project Settings → API): *Project URL* → `NEXT_PUBLIC_SUPABASE_URL`; *anon
   public* key → `NEXT_PUBLIC_SUPABASE_ANON_KEY`; *service_role* key → `SUPABASE_SERVICE_ROLE_KEY`;
   the *Reference ID* (Settings → General) → `SUPABASE_PROJECT_REF`.
4. **Auth** (Authentication → Providers → Email): set redirect/site URL to that tier's app origin; for
   staging you may keep email confirmation off to ease testing.
5. **Access token for CI migrations** (once, account-level): Account → *Access Tokens* → generate →
   `SUPABASE_ACCESS_TOKEN` (same token can serve both tiers).

### 9b. GitHub

1. **Create environments**: repo → Settings → *Environments* → **New environment** → `staging`, then
   `production`.
2. **Protect production**: open `production` → enable **Required reviewers** (add yourself);
   optionally **Deployment branches** → *Selected* → `main`. For `staging`, optionally limit to `staging`.
3. **Add secrets** in **each** environment (same names, per-tier values):
   `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`,
   `OPENAI_API_KEY`, `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF`, `SUPABASE_DB_PASSWORD`.
4. **Create the `staging` branch**: `git switch main && git pull && git switch -c staging && git push -u origin staging`.
5. **(Recommended) Branch protection** on `main`: require the CI checks (`static` / `test` / `build`,
   ideally `e2e`) before merge.

### 9c. Deploy flow (after the above)

- Push/merge to `staging` → **staging** deploy (migrations + build + deploy).
- Push/merge to `main` → **production** deploy, **paused for your approval** (required reviewer).
- The `deploy` step is currently a placeholder — plug in the chosen host when picked.

## 10. Acceptance criteria

- [ ] `getAppEnv()` resolves `development | staging | production` from `NEXT_PUBLIC_APP_ENV`/`APP_ENV`,
      defaults to `development`, throws on invalid — **unit-tested**.
- [ ] Non-production tiers show an `EnvBadge`; production shows none.
- [ ] Only local `.env.example` is committed; per-tier values live in CI/CD Environment secrets, not the repo.
- [ ] `deploy.yml` selects secrets via `environment:`, injects `NEXT_PUBLIC_*` at build, gates prod via
      a required reviewer, and skips migrations until secrets are set.
- [ ] Each deployed tier maps to an isolated Supabase project sharing the same migrations.
