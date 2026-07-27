-- 0012: role-based access control for operator surfaces (Spec 20 §6, revised).
--
-- Replaces the ADMIN_EMAILS env allowlist. Two problems with the allowlist it
-- supersedes: authorization was keyed on the (mutable) email identity, and "who
-- is an operator" was deploy-time config that needed a redeploy to change. Here a
-- role is DATA — granted with a SQL insert, revoked with a delete — and the check
-- runs in the database against the verified JWT, not a string compare in the app.

-- The role vocabulary. An enum (not free text) so a typo is a migration error,
-- not a silently-never-matching grant. Extensible: add values as surfaces need them.
do $$
begin
  if not exists (select 1 from pg_type where typname = 'app_role') then
    create type public.app_role as enum ('operator');
  end if;
end
$$;

create table if not exists public.user_roles (
  user_id    uuid            not null references auth.users (id) on delete cascade,
  role       public.app_role not null,
  granted_at timestamptz     not null default now(),
  primary key (user_id, role)
);

alter table public.user_roles enable row level security;

-- A user may READ their own roles (so the app can gate UI without a privileged
-- read). There is deliberately NO insert/update/delete policy: with RLS on and no
-- write policy, the API cannot grant a role at all. Grants happen out-of-band
-- (SQL console / service-role migration), never self-serve — a user cannot make
-- themselves an operator, which is the whole point.
drop policy if exists user_roles_select_own on public.user_roles;
create policy user_roles_select_own
  on public.user_roles for select
  using (auth.uid() = user_id);

-- The authoritative check, callable from the app and reusable in future RLS
-- predicates. SECURITY DEFINER so it sees user_roles regardless of the caller's
-- own RLS, but it only ever tests auth.uid() = the caller — it cannot be coaxed
-- into reporting on anyone else. STABLE so the planner can inline it. Fixed
-- search_path so a shadowed table cannot hijack a security-definer body.
create or replace function public.has_role(p_role public.app_role)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.user_roles
    where user_id = auth.uid()
      and role = p_role
  );
$$;

-- Only authenticated callers can even ask; anon is never an operator.
revoke all on function public.has_role(public.app_role) from public;
grant execute on function public.has_role(public.app_role) to authenticated;

comment on table public.user_roles is
  'RBAC role grants (Spec 20 §6). RLS: read-your-own, no write policy — grants are out-of-band only.';
comment on function public.has_role(public.app_role) is
  'True if the current JWT user holds the given role. The operator gate for /admin/* (Spec 20 §6).';
