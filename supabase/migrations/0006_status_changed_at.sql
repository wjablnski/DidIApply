-- 0006: how long a job has sat in its current lane (Spec 10 §4.1, Phase 14).
--
-- Feeds the silence timer — "nobody has replied in 34 days". Neither existing
-- timestamp can answer that question:
--
--   * `applied_at` is stamped ONCE, on the first transition into `applied`, and
--     deliberately never moves. A card that went applied → interviewing would
--     report weeks of "silence" the day after a successful interview.
--   * `updated_at` moves on ANY edit, so fixing a typo in a title would silently
--     reset the ghost clock.
--
-- So this column moves on a status change and ONLY on a status change. The two
-- timestamps keep crisply separate jobs and neither can substitute for the other:
-- `applied_at` = "when did I apply" (historical, for analytics), this one = "how
-- long have I been waiting in this lane".
--
-- The silence stage itself is NOT stored — it is derived at render from this
-- column (see features/jobs/lib/silence.ts). A stored stage would be wrong
-- between cron runs and could disagree with its own timestamp.

alter table public.jobs
  add column if not exists status_changed_at timestamptz not null default now();

comment on column public.jobs.status_changed_at is
  'When the job last entered its current status. Moves on status changes only; drives the derived silence stage (Spec 10).';

-- Backfill existing rows with the best evidence we have of when they entered
-- their current lane. `now()` from the DEFAULT would restart every clock at
-- migration time and claim a year-old application had just been submitted;
-- applied_at (when set) is exactly this moment for the `applied` majority, and
-- created_at is the honest floor for everything else.
update public.jobs
   set status_changed_at = coalesce(applied_at, created_at)
 where status_changed_at > coalesce(applied_at, created_at);

-- The silence query is "this user's jobs in a waiting lane, oldest first".
create index if not exists jobs_user_status_changed_at_idx
  on public.jobs (user_id, status, status_changed_at);
