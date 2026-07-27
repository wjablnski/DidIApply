-- 0010: duplicate & repost detection (Spec 18, Phase 21).
--
-- The only duplicate the product could see was the SAME URL TWICE:
--
--   create unique index uniq_jobs_user_url on public.jobs (user_id, url) …
--
-- which catches a double-click and nothing that actually happens. One role gets
-- posted to NoFluffJobs *and* pracuj.pl *and* the company's careers page, an
-- aggregator re-hosts it under a fourth URL, a board reposts it a month later
-- with a fresh id — four different `url` values, four cards. Phase 19 made this
-- worse in direct proportion to how well it worked.
--
-- Three columns, no new table: a suspicion is a property of the row it is about.
-- The unique index above STAYS and stays hard — it is what makes Spec 17's retry
-- idempotent. Nothing here ever blocks a write (Spec 18 §2): a fuzzy match that
-- rejected an insert would silently lose a real application, because auto-capture
-- fires unattended during a navigation with nobody watching.

do $$
begin
  if not exists (select 1 from pg_type where typname = 'duplicate_status') then
    create type duplicate_status as enum ('suspected', 'dismissed', 'merged');
  end if;
end
$$;

alter table public.jobs
  -- `on delete set null`, NOT cascade. Deleting the older card must never delete
  -- the job the user actually applied for — the reference is a hint about where
  -- this row came from, not an ownership edge.
  add column if not exists duplicate_of uuid references public.jobs (id) on delete set null,
  -- NULL = never flagged. Set to 'suspected' by the writers; moves to
  -- 'dismissed' or 'merged' only on a user action.
  add column if not exists duplicate_status duplicate_status,
  -- Where else this one job was seen. Grows on a merge; never shrinks.
  add column if not exists alternate_urls text[] not null default '{}';

comment on column public.jobs.duplicate_of is
  'The earlier card this row looks like (Spec 18 §4). Written only by the two writers — /api/parse-job and createJob — never by the client.';
comment on column public.jobs.duplicate_status is
  'The user''s verdict on the suspicion. NULL means never flagged.';
comment on column public.jobs.alternate_urls is
  'Other URLs the same posting was seen at, appended when a duplicate is merged into this card.';

-- Merging deletes the loser, so the winner has to be found from the loser's own
-- row — but the reverse lookup ("does anything point at this card?") is what the
-- `on delete set null` above runs on every delete, and what a future back-scan
-- (Spec 18 §7) would need. Partial, because the overwhelming majority of rows
-- have no duplicate at all.
create index if not exists jobs_duplicate_of_idx
  on public.jobs (duplicate_of)
  where duplicate_of is not null;

-- No RLS changes. These are columns on `jobs`, which already carries the
-- per-user policies from 0001 — there is nothing new to lock down beyond keeping
-- them out of the client-writable update schemas (`JobUpdate` / `ManualJobUpdate`
-- are `.strict()`, so they are rejected there by construction) and reaching them
-- only through the dedicated Server Actions.

-- Deliberately NO back-scan of existing rows. The check runs on write (Spec 18
-- §7). A one-off sweep of a board that already exists is a follow-up, and it must
-- reuse `features/jobs/lib/duplicates.ts` rather than reimplement the comparison
-- in SQL — two definitions of "the same job" that disagree is a bug nobody can see.
