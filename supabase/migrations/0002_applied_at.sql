-- 0002 — Track when the user actually applied to a posting (Spec 01).
--
-- `updated_at` cannot answer "when did I apply?": it moves on every edit. This is
-- a distinct, meaningful moment — set when a job first enters `applied`, and set
-- directly by the extension's auto-capture, which fires on the Apply click.
--
-- Left NULL for existing rows on purpose: we do not know when those were applied
-- to, and inventing a timestamp would be worse than showing "—".

alter table public.jobs
  add column if not exists applied_at timestamptz;

comment on column public.jobs.applied_at is
  'When the user applied. Set on the first transition into status=applied, or at capture time when the extension records an Apply click. NULL means never applied.';

-- Analytics filters on "applied and awaiting a reply", which is this column plus
-- status; the partial index keeps that cheap without indexing the NULL majority.
create index if not exists jobs_user_applied_at_idx
  on public.jobs (user_id, applied_at desc)
  where applied_at is not null;
