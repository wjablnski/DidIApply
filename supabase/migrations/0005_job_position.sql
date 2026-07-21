-- 0005: manual card ordering on the board (Spec 04 §3.4, Phase 12).
--
-- Dropping a card between two others only means something if the position
-- survives a refresh. Fractional on purpose: inserting between two neighbours is
-- their midpoint, so a drop updates ONE row instead of renumbering the column.
--
-- Deliberately nullable with no backfill. A row that has never been dragged sorts
-- by `-created_at` on the same scale (see `features/jobs/lib/ordering.ts`), so
-- untouched cards keep their newest-first order and interleave correctly with
-- dragged ones.

alter table public.jobs
  add column if not exists position double precision;

comment on column public.jobs.position is
  'Manual board order within a status column; null = never dragged, ordered by -created_at instead (Spec 04 §3.4).';

-- The board reads one user's jobs and orders within each status column.
create index if not exists jobs_user_status_position_idx
  on public.jobs (user_id, status, position);
