-- DidIApply — initial schema
-- Implements docs/specs/01-database-schema.md
-- Apply with the Supabase CLI (`supabase db push`) or the SQL editor.

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type work_mode     as enum ('remote', 'hybrid', 'on_site');
create type contract_type as enum ('full_time', 'part_time', 'contract', 'internship', 'temporary');
create type job_status    as enum ('saved', 'applied', 'interviewing', 'offer', 'rejected', 'ghosted');

-- ---------------------------------------------------------------------------
-- Profiles (mirror of auth.users)
-- ---------------------------------------------------------------------------
create table public.users (
  id           uuid primary key references auth.users (id) on delete cascade,
  email        text not null,
  display_name text,
  created_at   timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Jobs
-- ---------------------------------------------------------------------------
create table public.jobs (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.users (id) on delete cascade,
  title         text not null,
  company       text not null,
  salary_min    numeric(12, 2) check (salary_min >= 0),
  salary_max    numeric(12, 2) check (salary_max >= salary_min),
  currency      text check (char_length(currency) = 3),
  work_mode     work_mode,
  contract_type contract_type,
  description   text,
  status        job_status not null default 'saved',
  url           text check (url ~ '^https?://'),
  ghost_score   smallint not null default 0 check (ghost_score between 0 and 100),
  ghost_reasons jsonb not null default '[]'::jsonb,
  source_url    text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------
create index idx_jobs_user_status  on public.jobs (user_id, status);
create index idx_jobs_user_created on public.jobs (user_id, created_at desc);
create index idx_jobs_ghost_score  on public.jobs (user_id, ghost_score desc);
create unique index uniq_jobs_user_url
  on public.jobs (user_id, url)
  where url is not null;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.users enable row level security;
alter table public.jobs  enable row level security;

create policy "users_self_select" on public.users
  for select using (id = auth.uid());
create policy "users_self_update" on public.users
  for update using (id = auth.uid());

create policy "jobs_owner_select" on public.jobs
  for select using (user_id = auth.uid());
create policy "jobs_owner_insert" on public.jobs
  for insert with check (user_id = auth.uid());
create policy "jobs_owner_update" on public.jobs
  for update using (user_id = auth.uid());
create policy "jobs_owner_delete" on public.jobs
  for delete using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Triggers & functions
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

create trigger trg_jobs_updated_at
  before update on public.jobs
  for each row execute function public.set_updated_at();

create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.users (id, email) values (new.id, new.email);
  return new;
end;
$$ language plpgsql security definer set search_path = public;

create trigger trg_on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
