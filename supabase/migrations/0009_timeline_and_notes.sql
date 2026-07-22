-- 0009: application history and the user's own notes (Spec 13, Phase 17).
--
-- Two tables, not one. A NOTE is edited and deleted by its author; an EVENT is an
-- immutable fact about what happened. Merging them forces a choice between
-- mutable history and uneditable notes, and both are wrong.

-- ---------------------------------------------------------------------------
-- Events — append-only history
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_type where typname = 'job_event_type') then
    create type job_event_type as enum ('created', 'applied', 'status_changed');
  end if;
end
$$;

create table if not exists public.job_events (
  id          uuid primary key default gen_random_uuid(),
  job_id      uuid not null references public.jobs (id)  on delete cascade,
  -- Denormalized on purpose: an RLS policy must be checkable without joining
  -- `jobs`. A policy that joins is a policy whose cost grows with the table and
  -- whose correctness depends on a second table's policies.
  user_id     uuid not null references public.users (id) on delete cascade,
  type        job_event_type not null,
  from_status job_status,
  to_status   job_status,
  created_at  timestamptz not null default now()
);

-- The timeline query: one job's history, oldest first.
create index if not exists job_events_job_created_idx
  on public.job_events (job_id, created_at);

-- Spec 14 reads every event for a user when computing response times.
create index if not exists job_events_user_created_idx
  on public.job_events (user_id, created_at);

-- ---------------------------------------------------------------------------
-- Notes — the user's words
-- ---------------------------------------------------------------------------
create table if not exists public.job_notes (
  id         uuid primary key default gen_random_uuid(),
  job_id     uuid not null references public.jobs (id)  on delete cascade,
  user_id    uuid not null references public.users (id) on delete cascade,
  body       text not null check (char_length(body) between 1 and 5000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists job_notes_job_created_idx
  on public.job_notes (job_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.job_events enable row level security;
alter table public.job_notes  enable row level security;

-- Events are READ-ONLY to clients. There is deliberately no insert, update or
-- delete policy: history is written by the trigger below (which is
-- `security definer`, so it is not subject to these policies) and an editable
-- log is not a log.
drop policy if exists job_events_select_own on public.job_events;
create policy job_events_select_own on public.job_events
  for select using (auth.uid() = user_id);

drop policy if exists job_notes_select_own on public.job_notes;
create policy job_notes_select_own on public.job_notes
  for select using (auth.uid() = user_id);

drop policy if exists job_notes_insert_own on public.job_notes;
create policy job_notes_insert_own on public.job_notes
  for insert with check (auth.uid() = user_id);

drop policy if exists job_notes_update_own on public.job_notes;
create policy job_notes_update_own on public.job_notes
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists job_notes_delete_own on public.job_notes;
create policy job_notes_delete_own on public.job_notes
  for delete using (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- History is written by a trigger, not by app code
-- ---------------------------------------------------------------------------
--
-- The same decision as 0007's `touch_status_changed_at`, for the same reason and
-- now with precedent: there is more than one writer (the dashboard's Server
-- Actions, the extension's insert through /api/parse-job, manual entry, and any
-- hand-written SQL fix). An invariant that must hold for all of them belongs
-- where all of them go through. App code appending events would drift the first
-- time a path forgot to, and a gap in a history table is invisible.
--
-- `security definer` because clients have no insert policy on job_events — the
-- trigger is the only writer, by construction rather than by convention.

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

    -- A job captured or entered straight into `applied` never produces an UPDATE,
    -- so without this its application moment would be missing from the history
    -- that Spec 14 measures against.
    if new.status = 'applied' then
      insert into public.job_events (job_id, user_id, type, from_status, to_status)
      values (new.id, new.user_id, 'applied', null, 'applied');
    end if;

    return new;
  end if;

  -- `is distinct from`, not `<>`: NULL <> NULL is NULL, which would skip the row.
  if new.status is distinct from old.status then
    insert into public.job_events (job_id, user_id, type, from_status, to_status)
    values (new.id, new.user_id, 'status_changed', old.status, new.status);
  end if;

  return new;
end;
$$;

comment on function public.record_job_event is
  'Appends to job_events whenever a job is created or its status actually changes. The only writer of that table (Spec 13 §4).';

drop trigger if exists jobs_record_event on public.jobs;

create trigger jobs_record_event
  after insert or update on public.jobs
  for each row
  execute function public.record_job_event();

-- Deliberately NO backfill. Rows that already exist get no history: the timeline
-- starts today. Inventing plausible past events would poison exactly the metrics
-- Spec 14 is about, and a fabricated median is worse than an honest "—".
