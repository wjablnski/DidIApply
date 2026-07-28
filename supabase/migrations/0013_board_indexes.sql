-- 0013: board indexes (Spec 23 §5).
--
-- One statement, and one statement deliberately absent.

-- Drop the redundant status index.
--
-- `idx_jobs_user_status` is (user_id, status) from 0001_init.sql.
-- `jobs_user_status_position_idx` is (user_id, status, position) from
-- 0005_job_position.sql. The first is a strict PREFIX of the second, so every
-- query the narrow index can serve, the wide one serves too — while both are
-- maintained on every insert and every update. The backlog said to drop it
-- "whenever `jobs` is next touched"; Phase 25 touches it.
--
-- `idx_jobs_user_created` (user_id, created_at desc) STAYS: it is exactly the
-- order the paged board read requires (§3.4 — a paged read has to be ordered or
-- it can return a row twice and miss another), and it is not a prefix of
-- anything.
drop index if exists public.idx_jobs_user_status;

-- No pg_trgm, no unaccent, no GIN index — and this is the statement that is
-- deliberately absent rather than forgotten.
--
-- The backlog states the trigger for that work: "the moment the dashboard stops
-- doing one select('*')" — meaning the moment search moves to the server. It has
-- not. Spec 23 §2 keeps search client-side over the complete store on purpose,
-- so a trigram index would add an extension, a GIN index maintained on every
-- write, and a second diacritic-folding implementation that has to agree with
-- `normalizeForSearch` on Polish (the `ł` NFD gap) — to serve no query at all.
--
-- THE TRIGGER HAS NOT FIRED. Restated here so its absence reads as a decision.
