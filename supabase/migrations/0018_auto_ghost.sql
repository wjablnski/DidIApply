-- 0018: automatic ghosting after 30 days of silence (Spec 34 §3).
--
-- Until now the silence timer (Spec 10) only *suggested* `ghosted_likely` and
-- never moved a card. The user asked for the opposite on one lane: a job that
-- has sat in `applied` for 30 days with no status change moves to `ghosted` by
-- itself. Spec 10 is amended to say so; `interviewing` still only suggests.
--
-- Three parts:
--
--   1. `job_events.automatic` — so the timeline can say *moved automatically*
--      instead of presenting a move the user never made as if they had.
--   2. `auto_ghost_stale_applications()` — the one writer. It flags its own
--      transaction (`dia.auto_ghost`), and the existing history trigger reads
--      that flag when it records the move.
--   3. A daily `pg_cron` schedule calling it.
--
-- The 30 below must equal `SILENCE_THRESHOLDS.applied.ghosted_likely` in
-- `src/features/jobs/lib/silence.ts` (and so `GHOST_DAYS`, Spec 33).
-- `src/features/jobs/lib/auto-ghost.test.ts` reads this file and fails if they
-- drift, because SQL cannot import the TypeScript constant.
--
-- What does NOT change:
--   * Metrics. `→ ghosted` already means "resolved without a response"
--     (Spec 14), and Spec 33's `unanswered` is time-derived only, so an
--     automatic move adds nothing that could feed the employer signal back
--     into itself.
--   * The clock. `touch_status_changed_at` resets `status_changed_at` on the
--     move exactly as on a manual one; a user who moves the card back to
--     `applied` gets another 30 days.
--   * Archived jobs are moved too: archiving is a view, not a state (Spec 30).

-- ---------------------------------------------------------------------------
-- 1. Mark automatic events
-- ---------------------------------------------------------------------------
alter table public.job_events
  add column if not exists automatic boolean not null default false;

comment on column public.job_events.automatic is
  'True when the status change was made by auto_ghost_stale_applications(), not by the user (Spec 34 §3).';

-- Same body as 0009, plus `automatic` on status changes. CREATE OR REPLACE
-- keeps the function's owner and the EXECUTE revocation from 0015.
create or replace function public.record_job_event()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.job_events (job_id, user_id, type, from_status, to_status)
    values (new.id, new.user_id, 'created', null, new.status);

    if new.status = 'applied' then
      insert into public.job_events (job_id, user_id, type, from_status, to_status)
      values (new.id, new.user_id, 'applied', null, 'applied');
    end if;

    return new;
  end if;

  if new.status is distinct from old.status then
    insert into public.job_events (job_id, user_id, type, from_status, to_status, automatic)
    values (
      new.id,
      new.user_id,
      'status_changed',
      old.status,
      new.status,
      coalesce(current_setting('dia.auto_ghost', true) = 'on', false)
    );
  end if;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. The writer
-- ---------------------------------------------------------------------------
create or replace function public.auto_ghost_stale_applications()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  moved integer;
begin
  -- Transaction-local, so it can never leak into a user's own later move.
  perform set_config('dia.auto_ghost', 'on', true);

  update public.jobs
     set status = 'ghosted'
   where status = 'applied'
     and status_changed_at <= now() - interval '30 days';
  get diagnostics moved = row_count;

  perform set_config('dia.auto_ghost', 'off', true);
  return moved;
end;
$$;

comment on function public.auto_ghost_stale_applications is
  'Moves every job silent in `applied` for 30 days to `ghosted`. Run daily by pg_cron; not callable by clients (Spec 34 §3).';

-- It touches every user's rows, so no client role may call it.
revoke all on function public.auto_ghost_stale_applications() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. The schedule
-- ---------------------------------------------------------------------------
create extension if not exists pg_cron with schema pg_catalog;

-- Idempotent: drop a previous schedule of the same name before creating it.
do $$
begin
  if exists (select 1 from cron.job where jobname = 'auto-ghost-stale-applications') then
    perform cron.unschedule('auto-ghost-stale-applications');
  end if;
end;
$$;

-- 03:15 UTC daily: after midnight across Europe, before anyone opens the board.
select cron.schedule(
  'auto-ghost-stale-applications',
  '15 3 * * *',
  'select public.auto_ghost_stale_applications()'
);
