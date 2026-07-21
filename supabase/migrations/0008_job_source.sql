-- 0008: where a job came from (Spec 11 §3, Phase 15).
--
-- Manual entry means a job can now be authored by the USER rather than scraped
-- from a posting. That difference is not cosmetic — two behaviours depend on it,
-- and both are wrong without it:
--
--   1. `ghost_score` is a sum of POSTING signals (age, applicant counts, repost
--      markers). A hand-typed job has none of them, so the heuristics yield 0,
--      which the badge renders as "Clear" — the app claiming it checked the
--      posting and found it trustworthy when it checked nothing at all. With this
--      column the badge can say "not assessed" instead, which is the truth.
--
--   2. `JobUpdate` is deliberately narrow (status + description) because every
--      other field is "a record of what was published". That reasoning is right,
--      and it does not apply when the user IS the source: without this column a
--      typo in a manually-entered company name is permanent. Manual rows get a
--      wider editable set, chosen SERVER-SIDE from this column so a crafted
--      payload cannot widen its own permissions.
--
-- `default 'extension'` is the correct backfill: every row that exists today came
-- from the extension's /api/parse-job ingress, which was the only INSERT in the
-- codebase before this phase.

do $$
begin
  if not exists (select 1 from pg_type where typname = 'job_source') then
    create type job_source as enum ('extension', 'manual');
  end if;
end
$$;

alter table public.jobs
  add column if not exists source job_source not null default 'extension';

comment on column public.jobs.source is
  'Who authored this row: the extension''s capture pipeline, or the user typing it in. Decides whether the ghost score means anything and which fields are editable (Spec 11).';
