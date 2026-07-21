-- 0007: keep `status_changed_at` honest, in the database (Spec 10 §4.1, Phase 14).
--
-- The column means "when did this job enter its current lane", and the silence
-- timer is only as trustworthy as that invariant. Enforcing it in the Server
-- Action is not enough, for two reasons:
--
--   1. `updateJobStatus` fires for a same-column REORDER too — dragging a card to
--      the bottom of the lane it is already in writes `status` unchanged. Setting
--      the timestamp unconditionally there would reset the clock, so a 40-day-old
--      silent application would look freshly submitted because the user tidied
--      their board. Doing it conditionally from app code costs an extra round
--      trip and only covers the one writer that remembers to.
--   2. There is more than one writer: this action, the extension's insert through
--      /api/parse-job, manual entry (Spec 11), and any hand-written SQL fix.
--
-- A BEFORE UPDATE trigger makes the invariant hold for every writer, in the same
-- statement that changes the status, so the two can never disagree. `is distinct
-- from` (not `<>`) because the enum is nullable in principle and NULL <> NULL is
-- NULL, which would skip the bump.

create or replace function public.touch_status_changed_at()
returns trigger
language plpgsql
as $$
begin
  if new.status is distinct from old.status then
    new.status_changed_at := now();
  end if;
  return new;
end;
$$;

comment on function public.touch_status_changed_at is
  'Bumps jobs.status_changed_at only when the status actually changes, so a same-column reorder cannot reset the silence clock (Spec 10).';

drop trigger if exists jobs_touch_status_changed_at on public.jobs;

create trigger jobs_touch_status_changed_at
  before update on public.jobs
  for each row
  execute function public.touch_status_changed_at();
