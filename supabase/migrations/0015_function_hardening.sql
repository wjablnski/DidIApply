-- 0015: database-linter hardening — pinned search_path + least-privilege EXECUTE.
--
-- Nothing here changes behaviour. It closes the two classes of warning Supabase's
-- database linter raises against this schema, and — just as important — records
-- which of its findings are **deliberate**, so a future reader does not "fix"
-- something the specs put there on purpose.
--
-- 1. `function_search_path_mutable` (WARN) — `set_updated_at` and
--    `touch_status_changed_at` were created without a pinned `search_path`. They
--    are `security invoker` trigger functions, so this is not the classic
--    definer-hijack hole, but the mitigation is free and the rule should hold for
--    every function in the schema rather than for the ones we remembered:
--    a resolvable name inside a function body must not depend on who calls it.
--    Both bodies touch only `NEW` and `now()` (`pg_catalog`, always implicitly
--    searched), so `search_path = ''` is the strictest setting that still works.
--
-- 2. `*_security_definer_function_executable` (WARN) — a `security definer`
--    function that `anon` or `authenticated` may call runs as its owner, so
--    EXECUTE on one is a privilege grant and must be **deliberate**. Three of the
--    six flagged here are deliberate and stay exactly as they are; three are
--    trigger bodies that no client should ever be able to call directly.
--
--    Kept (each is a specified door, and the specs explain the door):
--      • `rate_limit_hit`        — Spec 09: the only writer to the RLS-locked
--                                  `rate_limit_hits`; anon+authenticated because
--                                  the limiter runs before auth.
--      • `record_parse_failure`  — Spec 20 §3: same idiom; a parse failure can
--                                  happen before `auth.getUser()`.
--      • `has_role`              — Spec 20 §6: pinned to `auth.uid()`, so it can
--                                  only ever report on its own caller;
--                                  `authenticated` only, never `anon`.
--
--    Revoked here (callable by nobody; PostgreSQL checks EXECUTE on a trigger
--    function when the trigger is CREATED, not when it fires, so every existing
--    trigger keeps working):
--      • `handle_new_user`       — inserts a `public.users` row for a new auth
--                                  user. Reachable by a client, it would be a
--                                  profile-row writer with the owner's rights.
--      • `record_job_event`      — Spec 13's append-only history writer. Callable
--                                  directly, it would let a client forge timeline
--                                  events for the metrics Spec 14 computes.
--      • `rls_auto_enable`       — a schema-level guard function that is not in
--                                  this repo's migrations (it predates them or
--                                  was created in the console). Revoked
--                                  defensively and only if it exists, so this
--                                  migration is a no-op where it is absent.
--
-- Deliberate findings this migration does NOT change:
--
--    • `rls_enabled_no_policy` (INFO) on `public.parse_failures` and
--      `public.rate_limit_hits`. That is the design, not an oversight: RLS on
--      with **no policies** denies all direct access, and the single door is the
--      `security definer` RPC above (Spec 09 §4, Spec 20 §3). Adding a policy to
--      silence the notice would open a table whose whole point is being shut.
--      `user_roles` follows the same rule in the write direction — read-your-own,
--      **no write policy**, so nobody can self-grant a role (Spec 20 §6).
--
--    • `auth_leaked_password_protection` (WARN) is a **dashboard toggle**
--      (Authentication → Policies → leaked-password protection, backed by Have I
--      Been Pwned). It is Auth service configuration, not schema, so no migration
--      can set it — it is an operator action, recorded in the change log.

-- ---------------------------------------------------------------------------
-- 1. Pin the search_path on the two unpinned trigger functions
-- ---------------------------------------------------------------------------

alter function public.set_updated_at() set search_path = '';
alter function public.touch_status_changed_at() set search_path = '';

-- `handle_new_user` already pins `public`; make it strict and rely on the fully
-- qualified `public.users` its body already uses.
alter function public.handle_new_user() set search_path = '';

-- ---------------------------------------------------------------------------
-- 2. Least-privilege EXECUTE on the trigger bodies
-- ---------------------------------------------------------------------------

revoke all on function public.set_updated_at() from public, anon, authenticated;
revoke all on function public.touch_status_changed_at() from public, anon, authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.record_job_event() from public, anon, authenticated;

-- Not created by this repo's migrations: revoke only if it is there.
do $$
declare
  fn record;
begin
  for fn in
    select p.oid::regprocedure as signature
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'rls_auto_enable'
  loop
    execute format('revoke all on function %s from public, anon, authenticated', fn.signature);
  end loop;
end
$$;

comment on function public.set_updated_at is
  'Bumps updated_at on write. search_path pinned and EXECUTE revoked from client roles (0015).';
comment on function public.record_job_event is
  'Spec 13 append-only history writer. Trigger-only: EXECUTE revoked from client roles so a timeline event cannot be forged (0015).';
