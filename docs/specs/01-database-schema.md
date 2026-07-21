# Spec 01 — Database Schema (Supabase)

- **Status:** 🟡 Draft
- **Owner:** Backend
- **Depends on:** —
- **Consumed by:** [02 — Parse-Job API](02-api-parse-job.md), [04 — Dashboard UI/UX](04-dashboard-ui-ux.md)

---

## 1. Goal

Define the Postgres schema (managed via Supabase) that stores users and their tracked job
applications, including the Ghostbuster risk data. The schema must:

- Enforce **per-user data isolation** via Row Level Security (RLS).
- Model job status as first-class Kanban columns.
- Store ghost-detection output (`ghost_score`, `ghost_reasons`) alongside each job.
- Map 1:1 to the shared **Zod** schemas in `src/types/` so validation is identical on the API and DB boundaries.

---

## 2. Entity Overview

```
auth.users (Supabase-managed)
    │ 1
    │
    ▼ 1
public.users (profile)            public.jobs
    id (PK, = auth.users.id) ─────< user_id (FK)
    email                          id (PK)
    display_name                   title, company, salary_min/max, currency
    created_at                     work_mode, contract_type, description
                                   status, url, ghost_score, ghost_reasons
                                   source_url, applied_at, created_at, updated_at
```

- `public.users` is a **profile mirror** of Supabase's `auth.users` (we never write to `auth.*` directly).
- `public.jobs` is owned by exactly one user; all reads/writes are RLS-scoped to `auth.uid()`.

---

## 3. Enumerated Types

Enums are enforced at the DB level (Postgres `enum`) **and** mirrored in Zod. Changing an enum
requires a migration **and** a change-log entry.

| Enum | Values | Notes |
| --- | --- | --- |
| `work_mode` | `remote`, `hybrid`, `on_site` | Nullable when the posting is ambiguous. |
| `contract_type` | `full_time`, `part_time`, `contract`, `internship`, `temporary` | Nullable when unknown. `contract` is reserved for B2B (see the catalog labels). |
| `seniority` | `intern`, `junior`, `mid`, `senior`, `lead` | *(Migration 0003.)* Normalized across boards; `lead` absorbs expert/manager/director/C-level. Nullable when the posting states none. |
| `job_status` | `saved`, `applied`, `interviewing`, `offer`, `rejected`, `ghosted` | Kanban columns, in board order. Default `saved`. |
| `currency` | ISO-4217 stored as `text` with a `CHECK (char_length = 3)` | Not a hard enum to avoid churn; validated in Zod against a curated list. |

> **Ghosted vs. ghost_score:** `status = 'ghosted'` is a *user/workflow* state ("employer went
> silent after I applied"). `ghost_score` is the *pre-apply* Ghostbuster risk that the posting was
> fake to begin with. They are intentionally independent.

---

## 4. Tables

### 4.1 `public.users`

| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `uuid` | PK, FK → `auth.users(id)` ON DELETE CASCADE | Same id as the auth user. |
| `email` | `text` | NOT NULL | Mirrored from auth. |
| `display_name` | `text` | NULL | Optional. |
| `created_at` | `timestamptz` | NOT NULL DEFAULT `now()` | |

Populated automatically by a trigger on `auth.users` insert (see §6).

### 4.2 `public.jobs`

| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `uuid` | PK DEFAULT `gen_random_uuid()` | |
| `user_id` | `uuid` | NOT NULL, FK → `public.users(id)` ON DELETE CASCADE | Owner. |
| `title` | `text` | NOT NULL | Job title. |
| `company` | `text` | NOT NULL | Employer. |
| `salary_min` | `numeric(12,2)` | NULL, `CHECK (salary_min >= 0)` | |
| `salary_max` | `numeric(12,2)` | NULL, `CHECK (salary_max >= salary_min)` | |
| `currency` | `text` | NULL, `CHECK (char_length(currency) = 3)` | ISO-4217. |
| `work_mode` | `work_mode` | NULL | Enum. |
| `contract_type` | `contract_type` | NULL | Enum. |
| `seniority` | `seniority` | NULL | Enum (migration `0003_seniority.sql`). |
| `description` | `text` | NULL | Cleaned posting body. |
| `status` | `job_status` | NOT NULL DEFAULT `saved` | Kanban column. |
| `url` | `text` | NULL, `CHECK (url ~ '^https?://')` | Canonical posting URL. |
| `ghost_score` | `smallint` | NOT NULL DEFAULT 0, `CHECK (ghost_score BETWEEN 0 AND 100)` | Ghostbuster risk. |
| `ghost_reasons` | `jsonb` | NOT NULL DEFAULT `'[]'::jsonb` | Array of reason objects (see §5). |
| `source_url` | `text` | NULL | Page the extension captured from (may differ from canonical `url`). |
| `position` | `double precision` | NULL | Board order within a status column (migration `0005_job_position.sql`, Spec 04 §3.4a). **Append-only:** every move stores `max(effective position in the destination) + 1`, so a moved card lands — and stays — at the end of its column. NULL = never moved; those rows sort by `-created_at` on the same scale, so no backfill is needed and untouched cards keep their newest-first order. (The type is `double precision` from the withdrawn between-cards design; appends only ever write integers.) |
| `applied_at` | `timestamptz` | NULL | When the user applied. Set on the **first** transition into `status='applied'`, or stamped at capture time by the extension's auto-capture (Spec 03 §12). NULL = never applied. Distinct from `updated_at`, which moves on every edit. Added in `0002_applied_at.sql`. |
| `created_at` | `timestamptz` | NOT NULL DEFAULT `now()` | |
| `updated_at` | `timestamptz` | NOT NULL DEFAULT `now()` | Bumped by trigger (see §6). |

---

## 5. `ghost_reasons` JSON shape

`ghost_reasons` is a JSON array of typed reason objects so the UI can render explanations and the
score is auditable:

```jsonc
[
  {
    "code": "reposted_frequently",   // stable machine code (enum, see Spec 02)
    "label": "Reposted 4× in 60 days", // human-readable
    "weight": 25,                      // points this reason contributed to ghost_score
    "severity": "high"                 // "low" | "medium" | "high"
  }
]
```

The **canonical list of reason codes** and how they map to weights is owned by
[Spec 02 — Parse-Job API](02-api-parse-job.md#5-ghostbuster-heuristics). The DB stores the output;
the API produces it.

---

## 6. Triggers & Functions

1. **`handle_new_user()`** — `AFTER INSERT ON auth.users`: inserts a matching `public.users` row
   (id, email). Keeps profile in sync without client writes to auth tables.
2. **`set_updated_at()`** — `BEFORE UPDATE ON public.jobs`: sets `updated_at = now()`.

---

## 7. Row Level Security (RLS)

RLS is **enabled** on both tables. Policies use `auth.uid()`.

### `public.users`
- `SELECT` / `UPDATE`: `id = auth.uid()` (a user may read/update only their own profile).
- No client `INSERT`/`DELETE` (managed by trigger + auth cascade).

### `public.jobs`
- `SELECT`, `INSERT`, `UPDATE`, `DELETE`: `user_id = auth.uid()`.
- `INSERT` additionally enforces `WITH CHECK (user_id = auth.uid())` so a user cannot create rows for others.

> The `/api/parse-job` route writes jobs using the **user's authenticated Supabase session**
> (server-to-server), so RLS still applies. The service-role key is **never** shipped to any client.

---

## 8. Indexes

| Index | Columns | Reason |
| --- | --- | --- |
| PK | `jobs(id)` | — |
| `idx_jobs_user_status` | `jobs(user_id, status)` | Kanban board board-per-column queries. |
| `idx_jobs_user_created` | `jobs(user_id, created_at DESC)` | Recent-first lists. |
| `idx_jobs_ghost_score` | `jobs(user_id, ghost_score DESC)` | Ghost analytics / high-risk filter. |
| `uniq_jobs_user_url` | UNIQUE `jobs(user_id, url)` WHERE `url IS NOT NULL` | Prevent duplicate saves of the same posting per user. |

---

## 9. Reference Migration SQL (illustrative — not yet applied)

```sql
-- Enums
create type work_mode      as enum ('remote', 'hybrid', 'on_site');
create type contract_type  as enum ('full_time', 'part_time', 'contract', 'internship', 'temporary');
create type seniority      as enum ('intern', 'junior', 'mid', 'senior', 'lead'); -- 0003
create type job_status     as enum ('saved', 'applied', 'interviewing', 'offer', 'rejected', 'ghosted');

-- Profiles
create table public.users (
  id           uuid primary key references auth.users(id) on delete cascade,
  email        text not null,
  display_name text,
  created_at   timestamptz not null default now()
);

-- Jobs
create table public.jobs (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.users(id) on delete cascade,
  title         text not null,
  company       text not null,
  salary_min    numeric(12,2) check (salary_min >= 0),
  salary_max    numeric(12,2) check (salary_max >= salary_min),
  currency      text check (char_length(currency) = 3),
  work_mode     work_mode,
  contract_type contract_type,
  seniority     seniority,      -- 0003
  position      double precision, -- 0005 (manual board order; null = sort by -created_at)
  description   text,
  status        job_status not null default 'saved',
  url           text check (url ~ '^https?://'),
  ghost_score   smallint not null default 0 check (ghost_score between 0 and 100),
  ghost_reasons jsonb not null default '[]'::jsonb,
  source_url    text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index idx_jobs_user_status  on public.jobs (user_id, status);
create index idx_jobs_user_created on public.jobs (user_id, created_at desc);
create index idx_jobs_ghost_score  on public.jobs (user_id, ghost_score desc);
create unique index uniq_jobs_user_url on public.jobs (user_id, url) where url is not null;

-- RLS
alter table public.users enable row level security;
alter table public.jobs  enable row level security;

create policy "users_self_select" on public.users for select using (id = auth.uid());
create policy "users_self_update" on public.users for update using (id = auth.uid());

create policy "jobs_owner_select" on public.jobs for select using (user_id = auth.uid());
create policy "jobs_owner_insert" on public.jobs for insert with check (user_id = auth.uid());
create policy "jobs_owner_update" on public.jobs for update using (user_id = auth.uid());
create policy "jobs_owner_delete" on public.jobs for delete using (user_id = auth.uid());

-- Triggers
create or replace function public.set_updated_at() returns trigger as $$
begin new.updated_at = now(); return new; end; $$ language plpgsql;

create trigger trg_jobs_updated_at
  before update on public.jobs
  for each row execute function public.set_updated_at();

create or replace function public.handle_new_user() returns trigger as $$
begin
  insert into public.users (id, email) values (new.id, new.email);
  return new;
end; $$ language plpgsql security definer;

create trigger trg_on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
```

---

## 10. Zod Mapping (`src/types/job.ts`)

The DB row and the shared Zod schema must stay identical. Illustrative:

```ts
export const WorkMode      = z.enum(['remote', 'hybrid', 'on_site']);
export const ContractType  = z.enum(['full_time', 'part_time', 'contract', 'internship', 'temporary']);
export const JobStatus     = z.enum(['saved', 'applied', 'interviewing', 'offer', 'rejected', 'ghosted']);

export const GhostReason = z.object({
  code: z.string(),
  label: z.string(),
  weight: z.number().int().min(0).max(100),
  severity: z.enum(['low', 'medium', 'high']),
});

export const Job = z.object({
  id: z.string().uuid(),
  user_id: z.string().uuid(),
  title: z.string().min(1),
  company: z.string().min(1),
  salary_min: z.number().nonnegative().nullable(),
  salary_max: z.number().nonnegative().nullable(),
  currency: z.string().length(3).nullable(),
  work_mode: WorkMode.nullable(),
  contract_type: ContractType.nullable(),
  seniority: Seniority.nullable().default(null),
  position: z.number().nullable().default(null),
  description: z.string().nullable(),
  status: JobStatus.default('saved'),
  url: z.string().url().nullable(),
  ghost_score: z.number().int().min(0).max(100).default(0),
  ghost_reasons: z.array(GhostReason).default([]),
  source_url: z.string().url().nullable(),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
}).refine(j => j.salary_max == null || j.salary_min == null || j.salary_max >= j.salary_min, {
  message: 'salary_max must be ≥ salary_min', path: ['salary_max'],
});
```

---

## 11. Open Questions

- Do we need a `notes` / `applied_at` timestamp per job for ghosting-detection on the *tracking*
  side (employer silence)? Likely yes in Phase 6 — deferred.
- Multi-currency salary normalization for analytics — deferred to Analytics feature.

## 12. Acceptance Criteria

- [ ] Migration applies cleanly to a fresh Supabase project.
- [ ] RLS verified: user A cannot read/write user B's jobs.
- [ ] Zod schema in `src/types/` matches every column and enum.
- [ ] `handle_new_user` populates `public.users` on signup.
- [ ] Duplicate `(user_id, url)` insert is rejected.
