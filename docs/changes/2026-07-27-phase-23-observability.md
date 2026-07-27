# Phase 23 — Observability (parse failures & fail-open events)

**Date:** 2026-07-27
**Spec:** [20 — Observability](../specs/20-observability.md)
**Backlog:** [4.2](../backlog.md#tier-4--things-a-real-saas-cannot-skip) — Tier 4's second build phase
**Branch:** `feat/phase-23-observability`

---

## What was invisible

Two failures in this codebase were, by design, **correct and completely silent** ([Spec 20 §1](../specs/20-observability.md)):

- The rate limiter **fails open**. [`rate-limit.ts`](../../src/features/security/rate-limit.ts) catches
  a store outage, logs `console.warn`, and allows the request through — the right call (a limiter that
  locks users out of their own board when *its own* store hiccups is worse than one that lets a burst
  through), but `console.warn` in a serverless function is a line in a log nobody reads. The limiter
  could be down for a day and the only symptom would be a bill.
- A **parse failure** — `/api/parse-job` returning `unparseable_content` or `internal_error` — is the
  single best early signal that **a board redesigned its markup and an adapter just broke.** It was
  returned to one extension, shown to one user as "couldn't read this page", and forgotten. Phase 19
  shipped eight adapters; [Spec 16 §9](../specs/16-site-adapters.md) says every one of them will rot
  when its board changes, and [Spec 16 §7](../specs/16-site-adapters.md) flagged that **nothing reads
  `completeness`** even though the ingress computes it on every request.

This phase makes both **visible** — not with a vendor, but with one in-repo `parse_failures` table and
a small operator-only dashboard. Sentry was the alternative and was declined on purpose ([Spec 20 §8](../specs/20-observability.md)):
[Spec 15](../specs/15-follow-up-reminders.md) already sits blocked on exactly this class of
vendor/data-processor decision, and the in-repo version is a table and a `select` that receives **no
user data at all**, so it adds nothing to the [Spec 19](../specs/19-data-rights.md) privacy surface.

## The one rule everything else follows from

**Record diagnostics, never content, never identity beyond what a support conversation needs** — and
**never let the record change the response.** Both halves are load-bearing, and the second is the same
rule Phase 21's duplicate scan learned: an advisory record that can take down the write path is worse
than no record.

So a failure row carries `at`, `code`, `board_host` (**host only**, never a full URL — the path is the
posting the user was looking at), `extractor`, `completeness`, and `ext_version`. It carries **no
posting content**, **no full URL**, and **no `user_id`** — the table answers *"is a board broken?"*,
which is not a per-user question, and omitting the id means [Spec 19](../specs/19-data-rights.md)'s
erasure has nothing to reach here (Spec 19 §4.4 depends on that being true). The `sourceUrl → host`
reduction happens **inside the pure recorder, before anything is stored**, so a full URL cannot leak
through a code path that forgot to trim it.

## What ships

One migration, one pure recorder, one pure operator gate, one pure summary, the ingress wiring, and a
neutral dashboard.

### The table — the `rate_limit_hits` idiom, reused

[`0011_parse_failures.sql`](../../supabase/migrations/0011_parse_failures.sql) is the same shape as
[`rate_limit_hits`](../../supabase/migrations/0004_rate_limits.sql): **RLS-locked with no policies**
(RLS with none denies all direct access), written **only** through a `security definer`
`record_parse_failure` RPC granted to `anon` **and** `authenticated`. Both roles, because the ingress
can fail *before* `auth.getUser()` — an `invalid_request` on a malformed body arrives unauthenticated,
and a pre-auth failure is exactly one worth recording. The grant is on the writer, not the table, so
the failure stream stays unreadable by any user regardless. A `completeness` `CHECK (0..1)` guards the
one numeric column, and an opportunistic ~1% 90-day retention sweep (the `rate_limit_hit` idiom) keeps
the table from growing without bound — 90 days is plenty to spot a board redesign.

### The pure core (under the 85% gate)

The judgement lives in two pure modules, both tested (the operator check is a **database** function —
see the RBAC section below):

- [`lib/record.ts`](../../src/features/observability/lib/record.ts) — `boardHostFromUrl` reduces a
  `sourceUrl` to its registrable host (`https://x.nofluffjobs.com/job/…` → `nofluffjobs.com`), a
  malformed/absent URL yields `null` rather than throwing, and the full path **never** appears in the
  built arguments. `buildParseFailureRecord` assembles the RPC arguments; a missing `ext_version`
  becomes `null`.
- [`lib/summary.ts`](../../src/features/observability/lib/summary.ts) — windows the raw rows into
  by-board (desc, alpha tie-break), by-code, and a per-UTC-day timeline, separating the
  `rate_limit_store_unavailable` fail-open count from parse failures. `now`-injected, so it is testable
  without a clock.

The glue that calls Supabase — [`record-failure.ts`](../../src/features/observability/record-failure.ts)
— is thin, swallows every error, and is excluded from the gate (same treatment as
[`security/store.ts`](../../src/features/security/store.ts)).

### Best-effort, and it never changes the response

`record-failure.ts` wraps the RPC in a `try/catch` that swallows everything. A failed
`record_parse_failure` (store down, network blip, missing env) never propagates — the caller returns
the exact `422`/`400`/`500` it was already going to return, at the same latency. It is **awaited** (so
the write lands before a serverless instance freezes) but its result is **ignored**. Observability that
adds a failure mode to the thing it observes is a net loss.

### Wired into the ingress at exactly the right exits

[`/api/parse-job/route.ts`](../../src/app/api/parse-job/route.ts) has three failure exits, and each now
fires the best-effort recorder before returning unchanged:

- the Zod reject → `invalid_request` (records with `sourceUrlFromBody(body)`, since `req` isn't built yet);
- the missing-title/company reject → `unparseable_content`, which **throws into the catch**;
- the catch-all → `internal_error`.

The catch keys on the resolved error code and **skips `duplicate_job`** — it is not a failure
([Spec 17 §4](../specs/17-capture-retry-queue.md) treats it as success) and a healthy board produces it
constantly. No exit changed its status, body, or order.

The limiter's fail-open path keeps its `console.warn` (a local dev still wants it) **and** additionally
fires the recorder with `code: 'rate_limit_store_unavailable'`, the policy name riding in the
`extractor` column so "how healthy is the platform" stays one table, one query. `rate-limit.ts` stays
**pure** — it takes an injected `FailOpenReporter` (no-op by default), and a fire-and-forget
`(policyName) => void recordRateLimitFailOpen(policyName)` is threaded at every call site (the parse
ingress, [`auth/actions.ts`](../../src/features/auth/actions.ts), and
[`reset-actions.ts`](../../src/features/auth/reset-actions.ts)) so the module imports no Supabase.

### The operator dashboard — two gates, RBAC not an env allowlist, neutral colour

[`/admin/observability`](../../src/app/admin/observability/page.tsx) is gated twice, in order:

1. **Signed in** — `/admin` is now in
   [`PROTECTED_PREFIXES`](../../src/features/auth/routes.ts), the cheap gate the middleware can do.
2. **Operator** — the route calls `supabase.rpc('has_role', { p_role: 'operator' })` on the
   **user-scoped** client. A signed-in **non**-operator (no grant, `null`, or an RPC error — all
   "not an operator", so it **fails closed**) gets `notFound()` — a **404, not a 403** — so the route
   does not even confirm it exists, the same enumeration-safety posture as Spec 12's auth flows.

**Why not `ADMIN_EMAILS`.** This dashboard was first built behind an `ADMIN_EMAILS` env allowlist
([Spec 20 §6](../specs/20-observability.md), as originally written), and it was safe: the email came
from the server-verified `getUser()`, the var was server-only, it failed closed, and non-operators
got a 404. But it coupled authorization to a **mutable identity** (an email) and to **deploy-time
config** (grant = edit a var + redeploy). RBAC replaces it with a role held **as data**:
migration [`0012_user_roles.sql`](../../supabase/migrations/0012_user_roles.sql) adds an `app_role`
enum, a **`user_roles`** table (RLS-locked, read-your-own, **no write policy** — the
`rate_limit_hits` posture, so a user can read their roles but never grant one), and a
`has_role(app_role)` `security definer stable` function that tests the caller's own `auth.uid()`
against the table. Granting an operator is now a SQL `insert`, revoking is a `delete`, and neither
needs a redeploy — the authorization decision moved out of the app and into the database, checked
against the verified JWT. The rest of the gate (404 not 403, service-role read, neutral colour) is
unchanged.

The failure stream is read with the **service-role client** — the only reader that can see the
RLS-locked table — constructed in the Server Component and never imported anywhere that reaches the
browser. It reads; it never writes with those privileges. This is one of the two sanctioned
service-role readers (the other is Spec 19's erasure); it is **never** used for a job insert.

The dashboard is [**neutral in colour, deliberately**](../../src/features/observability/components/observability-dashboard.tsx):
green/amber/red is ghost risk (Spec 07), and a failing board is an operational fact, not a ghost band.
A spike earns emphasis through weight and size; the bars use the cobalt accent, figures are mono
numerals, and both themes come free from the tokens.

## Why Spec 21 (versioning) came first

`ext_version` is the field that turns "this board is failing" into an **actionable** signal: a wave of
`unparseable_content` from `pracuj.pl` is a `group by ext_version` away from telling *the board
redesigned* (fix the adapter, ship it) from *a cohort is on an old build* (do nothing, wait for
updates). Phase 22 shipped that field on the ingress first, so this phase's column has something to
receive. The dependency is one-directional and graceful — a pre-Phase-22 build sends nothing, the
server reads `undefined`, and the row records `ext_version: null`. Spec 20 does not break without Spec
21; it is merely blunter. And because the version travels **with the queued payload**
([Spec 21 §4](../specs/21-extension-versioning.md)), a capture drained by a newer build still
attributes the failure to the build whose **adapter extracted** the draft — the build the fix has to
reach.

## What this phase does not do

No success table (a `201` is not breaking; capture *volume* is a separate, opt-in question with a
larger retention story), no Sentry (complementary, not excluded — it catches the *unanticipated* crash,
a different question from "which adapter is degrading"; if added later, its data-processor disclosure
joins the privacy policy then), and no `user_id` (kept out so Spec 19 has nothing to erase here).

## Files

| File | Change |
| --- | --- |
| `supabase/migrations/0011_parse_failures.sql` | **New.** RLS-locked table + `record_parse_failure` RPC (security definer, granted anon+authenticated, ~1% 90-day sweep). |
| `supabase/migrations/0012_user_roles.sql` | **New.** RBAC: `app_role` enum + RLS-locked `user_roles` (read-own, no-write) + `has_role(app_role)` `security definer` function. Replaces the `ADMIN_EMAILS` gate. |
| `src/features/observability/lib/record.ts` | **New.** Pure: `boardHostFromUrl` (host reduction, malformed→null), `sourceUrlFromBody`, `buildParseFailureRecord`. |
| `src/features/observability/lib/summary.ts` | **New.** Pure: `summarizeFailures` (windowed by-board / by-code / timeline; fail-open separated; `now`-injected). |
| `src/features/observability/lib/{record,summary}.test.ts` | **New.** Colocated tests for the two pure modules. |
| `src/features/observability/record-failure.ts` | **New.** Glue: `recordParseFailure` / `recordRateLimitFailOpen` — best-effort, swallows all errors (excluded from the gate). |
| `src/features/observability/components/observability-dashboard.tsx` | **New.** Presentational: by-board bars, by-day-and-code timeline, fail-open count; neutral colour, mono numerals. |
| `src/app/admin/observability/page.tsx` | **New.** Server Component: signed-in + `has_role('operator')` gate (404 for non-operators), service-role read, 30-day window. |
| `src/app/api/parse-job/route.ts` | Records at all three failure exits; threads the fail-open reporter into both `enforce` calls. |
| `src/features/security/rate-limit.ts` | Takes an injected `FailOpenReporter` (no-op default); reports the fail-open with the policy name. |
| `src/features/auth/{actions,reset-actions}.ts` | Thread `recordRateLimitFailOpen` into their `enforceAll` calls. |
| `src/features/auth/routes.ts` | `/admin` added to `PROTECTED_PREFIXES`. |
| `src/features/security/rate-limit.test.ts` · `src/features/auth/routes.test.ts` | Fail-open reporter assertions + `/admin` classifier test. |
| `.env.example` | Removed the `ADMIN_EMAILS` block; a note now points at the `user_roles` SQL grant. Refreshed service-role reader comment. |

## Verification

- `npm run typecheck` ✅ · `npm run test:coverage` ✅ (statements well above the 85% gate) ·
  `npm run build` ✅ (`/admin/observability` compiles as a dynamic route).
- `0011_parse_failures.sql` and `0012_user_roles.sql` dry-run, then applied via `npm run db:push`.
- **Operator, outside the repo:** grant the role with a SQL `insert into public.user_roles (user_id,
  role) values ('<auth.users.id>', 'operator')`, run against the database (SQL console / service-role),
  never self-serve. Until a user is granted, the dashboard admits no one (fails closed) — the safe
  default, not a bug. No env var, no redeploy.
