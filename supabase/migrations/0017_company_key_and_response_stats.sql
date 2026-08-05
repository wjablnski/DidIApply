-- 0017: company_key + company_response_stats — Spec 33 (Tier 9, Phase 35).
--
-- The ghost score has nine rules and all nine are properties of the PAGE
-- (age, expiry, salary disclosure, boilerplate, domain match). The one thing
-- it has never used is the thing this product has collected since Phase 17:
-- per employer, how many applications went out and how many were ever
-- answered. This migration adds the grouping key and the one door that reads
-- it across users.
--
-- ---------------------------------------------------------------------------
-- 1. jobs.company_key — the canonical grouping key (Spec 33 §5)
-- ---------------------------------------------------------------------------
--
-- Written by both writers (`toJobInsert`, `toCreateInsert`) from the SAME
-- `normalizeCompany` TypeScript function `duplicates.ts` already uses for
-- merge matching — never reimplemented in SQL (Spec 23's precedent: a second
-- diacritic-folding implementation that must agree with the first is a bug
-- generator, not a feature). Existing rows are backfilled by a one-off script,
-- not by this migration, following the `duplicate_of` precedent (0010) of
-- leaving old rows to degrone gracefully rather than computing history in DDL.
--
-- Nullable: a row with no `company_key` simply contributes to no employer's
-- aggregate, which is the correct behaviour for a row written by a client
-- older than this migration.

alter table public.jobs
  add column if not exists company_key text;

comment on column public.jobs.company_key is
  'Canonical grouping key from normalizeCompany() (Spec 33 §5) — never written by a client, only by the two ingress writers. Powers the cross-user employer-response aggregate; drives no per-row query on its own.';

-- Supports the aggregate function's lookup: one company, this user's excluded-
-- manual rows aside. Partial on `company_key is not null` — most of the table
-- will lag the backfill and a partial index costs nothing to maintain for rows
-- outside it.
create index if not exists jobs_company_key_idx
  on public.jobs (company_key)
  where company_key is not null;

-- ---------------------------------------------------------------------------
-- 2. company_response_stats(p_company_key) — the cross-user read (Spec 33 §6)
-- ---------------------------------------------------------------------------
--
-- The FIRST cross-user read in this product. Deliberately NOT the service-role
-- client (CLAUDE.md §8.5 sanctions exactly two service-role uses — account
-- erasure and the operator-page read — and this must not become a third): a
-- `security definer` function is the right shape because the k-anonymity and
-- integrity gates belong in SQL, where a future caller cannot forget them, not
-- in application code a component or a new page could bypass.
--
-- Definitions (Spec 33 §3):
--   application = a job with an event reaching `applied`
--   response    = the first departure from `applied` into `interviewing` /
--                 `offer` / `rejected` — a rejection IS a response
--   unanswered  = no response AND `now() - applied_at` >= 30 days
--                 (GHOST_DAYS = SILENCE_THRESHOLDS.applied.ghosted_likely,
--                 mirrored here as a literal because SQL cannot import the
--                 TypeScript constant — see the comment below)
--   decided     = responded + unanswered (pending-and-recent is in neither)
--
-- Manual rows are excluded (`source = 'extension'`) — Spec 07/11: a hand-typed
-- job carries no posting signal and must not carry an employer signal either,
-- and a manual row's "applied" event is not evidence about how an employer
-- treats real postings.
--
-- Withholding gates (Spec 33 §7), ALL enforced inside this function so no
-- caller can omit one:
--   • >= 5 decided applications total
--   • >= 3 DISTINCT users contributing (k-anonymity AND integrity: a signal
--     one account can produce is one account can forge)
--   • <= 3 decided applications counted PER user (one prolific user cannot
--     dominate the aggregate)
-- Below any gate: zero rows returned, not a null-rate row — "no data" and
-- "clean record" must be indistinguishable to the caller.
--
-- Returns ONLY decided/unanswered/users counts — no user id, no job id, no
-- title, no URL. A count of exactly how many users contributed is fine (it is
-- the k-anonymity gate itself, already >= 3); nothing more identifying leaves
-- this function. No stored aggregate, no materialized snapshot: it reads live
-- rows every call, so a deleted account's contributions vanish through the
-- existing Spec 19 cascade with nothing left to erase here.

create or replace function public.company_response_stats(p_company_key text)
returns table (decided bigint, unanswered bigint, users bigint)
language sql
stable
security definer
set search_path = ''
as $$
  with applied_jobs as (
    select
      j.id,
      j.user_id,
      e.created_at as applied_at
    from public.jobs j
    join public.job_events e
      on e.job_id = j.id
     and e.type = 'applied'
    where j.company_key = p_company_key
      and j.source = 'extension'
  ),
  first_response as (
    select
      e.job_id,
      min(e.created_at) as responded_at
    from public.job_events e
    where e.to_status in ('interviewing', 'offer', 'rejected')
    group by e.job_id
  ),
  decided_per_job as (
    select
      aj.id,
      aj.user_id,
      case
        when fr.responded_at is not null then false
        when now() - aj.applied_at >= interval '30 days' then true
        else null -- still pending and within the window: excluded entirely
      end as is_unanswered
    from applied_jobs aj
    left join first_response fr on fr.job_id = aj.id
  ),
  -- Cap each user's contribution at 3 decided applications so one prolific
  -- account cannot dominate the aggregate (Spec 33 §7).
  capped as (
    select id, user_id, is_unanswered
    from (
      select
        id, user_id, is_unanswered,
        row_number() over (partition by user_id order by id) as rn
      from decided_per_job
      where is_unanswered is not null
    ) ranked
    where rn <= 3
  ),
  totals as (
    select
      count(*) as decided,
      count(*) filter (where is_unanswered) as unanswered,
      count(distinct user_id) as users
    from capped
  )
  select t.decided, t.unanswered, t.users
  from totals t
  where t.decided >= 5 and t.users >= 3;
$$;

comment on function public.company_response_stats is
  'Spec 33 §6 — the only cross-user read in the product. Withholding gates (>=5 decided, >=3 distinct users, <=3 per user) live IN this function; returns zero rows below the gate, never a null-rate row. No stored aggregate.';

revoke all on function public.company_response_stats(text) from public, anon;
grant execute on function public.company_response_stats(text) to authenticated;
