# Database-linter hardening (migration `0015`)

**Date:** 2026-07-28 · **Migration:** [`0015_function_hardening.sql`](../../supabase/migrations/0015_function_hardening.sql) (applied) · **Code change:** none

## 1. Why

Supabase's database linter raised nine findings against the schema. None of them was a live
vulnerability, and that is exactly why they were worth closing: a warning list nobody acts on stops
being read, and then the one finding that *does* matter arrives on a page everybody has learned to
scroll past. The work here is one migration and, just as much, a written record of **which findings are
deliberate** — so the next reader does not "fix" something a spec put there on purpose.

## 2. What the migration changes

**`function_search_path_mutable` (WARN) — `set_updated_at`, `touch_status_changed_at`.** Both were
created without a pinned `search_path`. They are `security invoker` trigger bodies, so this is not the
classic definer-hijack hole; the rule is still worth holding for the whole schema rather than for the
functions we happened to remember — *a name inside a function body must not resolve differently
depending on who called it*. Both touch only `NEW` and `now()` (`pg_catalog`, always implicitly
searched), so `search_path = ''` is the strictest setting that still works. `handle_new_user` was pinned
to `public` and is now pinned to `''` as well, since its body already writes `public.users` fully
qualified.

**`*_security_definer_function_executable` (WARN) — six functions.** EXECUTE on a `security definer`
function is a privilege grant, so it has to be deliberate. Three of the six are, and are untouched:

| Function | Why the grant stays |
| --- | --- |
| `rate_limit_hit` | Spec 09 — the only writer to the RLS-locked `rate_limit_hits`; granted to `anon` too because the limiter runs **before** auth. |
| `record_parse_failure` | Spec 20 §3 — same idiom; a parse failure can happen before `auth.getUser()`, and a pre-auth failure is one worth recording. |
| `has_role` | Spec 20 §6 — pinned to `auth.uid()`, so it can only ever report on its own caller; `authenticated` only, never `anon`. |

The other three are trigger bodies no client should be able to call at all, and EXECUTE is now revoked
from `public`, `anon` and `authenticated`: `handle_new_user` (a profile-row writer running with the
owner's rights), `record_job_event` (Spec 13's append-only history writer — callable directly, it would
let a client **forge** the timeline events Spec 14's metrics are computed from), and `rls_auto_enable`,
which is not in this repo's migrations and is therefore revoked from inside a `do` block that finds it
by name, so the migration is a no-op wherever it is absent. Revoking is safe for all three because
PostgreSQL checks EXECUTE on a trigger function when the trigger is **created**, not when it fires.

## 3. What the migration deliberately does not change

**`rls_enabled_no_policy` (INFO) on `public.parse_failures` and `public.rate_limit_hits`.** That is the
design. RLS on with **no policies** denies all direct access, and the single door is the
`security definer` RPC above (Spec 09 §4, Spec 20 §3). Adding a policy to silence the notice would open
a table whose entire purpose is being shut. `user_roles` is the same rule in the write direction —
read-your-own, **no write policy**, so nobody can self-grant a role (Spec 20 §6).

**`auth_leaked_password_protection` (WARN)** is Auth *service* configuration (Authentication → Policies
→ leaked-password protection, backed by Have I Been Pwned), not schema. No migration can set it.

## 4. Operator actions outside the repo

- **Enable leaked-password protection** in the Supabase dashboard. It is the one linter finding this
  repo cannot close, and it is worth closing: it rejects a sign-up or password change whose password
  appears in a known breach corpus, which is a real attack this product is otherwise open to.
- **Operator role granted** to user `8a18b670-1125-4bf0-b67f-636e9eb2c693` — an out-of-band row in
  `public.user_roles`, exactly as Spec 20 §6 prescribes (a grant is data; no env var, no redeploy). It
  unlocks `/admin/observability`; `operator` is currently the only value of `app_role`, so it is the
  highest privilege the application defines.

## 5. A way in for operators (Spec 20 §6 amendment)

Granting the role exposed the other half of the problem: `/admin/observability` had **no link anywhere
in the product**, so an operator reached it by remembering a URL, and a dashboard nobody can find is a
dashboard nobody reads — which was the whole complaint Phase 23 set out to fix. The dashboard header
now shows an activity-icon link to it **only when `has_role('operator')` returns `true`** for the
signed-in user.

The link is **convenience, never the gate.** The route re-runs the identical RPC server-side and still
answers `notFound()` — a 404, not a 403 — to anyone who is not an operator, so nothing about access
depends on whether a control was rendered. The check runs on the **user-scoped** client in both places,
so the database sees the caller's own JWT and `has_role` can only ever report on `auth.uid()`; anything
but `true` (missing grant, `null`, RPC error) means "not an operator" and the link is simply absent,
which is the same answer the route gives, told in the UI.

## 6. Verification

Dry-run first (`npm run db:push -- --dry-run`), then applied. No application code changed, so the gate
is unaffected; `typecheck` · `eslint .` · `test:coverage` · `build` were green on the same commit range.
