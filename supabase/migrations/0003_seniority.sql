-- 0003: seniority — experience level extracted from the posting (Spec 01).
-- Normalized across boards: justjoin Intern…C-level, pracuj.pl praktykant…dyrektor,
-- LinkedIn Internship…Executive; `lead` absorbs everything above senior.

do $$
begin
  if not exists (select 1 from pg_type where typname = 'seniority') then
    create type seniority as enum ('intern', 'junior', 'mid', 'senior', 'lead');
  end if;
end
$$;

alter table public.jobs
  add column if not exists seniority seniority;

comment on column public.jobs.seniority is
  'Experience level extracted from the posting; null when the board did not state one.';
