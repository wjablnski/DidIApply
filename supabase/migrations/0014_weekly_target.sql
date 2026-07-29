-- 0014: the weekly application target (Spec 24 §4, Phase 26).
--
-- Tier 6 measures the user's own effort, and five of its six figures are derived
-- from data the product already keeps. This is the one thing it cannot derive:
-- how many applications a week the user is AIMING for. Only they know that.
--
-- Three decisions are encoded here.
--
--   1. NULLABLE, and null is the default. `null` means "no target", which is a
--      real and permanent state, not an unset field waiting to be filled. The
--      product does not invent a goal — a dashboard that decides on the user's
--      behalf that five applications a week is the bar, and then renders them as
--      short of it, is a nag they did not ask for. Every target surface is ABSENT
--      until a target exists.
--
--   2. On `public.users`, not a new preferences table. It is one scalar belonging
--      to one user, and `users_self_select` / `users_self_update` (0001) are
--      already exactly the policies it needs: read your own row, write your own
--      row, `id = auth.uid()`. A new table would mean re-deriving that, and a
--      second place to get RLS wrong for no gain.
--
--   3. Bounded in the COLUMN as well as in Zod. "Between 1 and 100" is a fact
--      about the data, not about one code path: a target of 0 is indistinguishable
--      from having none (use `null`), and 100 a week is already far past anything
--      a human sustains. The check holds even if a future writer forgets the
--      schema, and it keeps the histogram-shaped nonsense (10^9 applications a
--      week) out of the progress bar's arithmetic.
--
-- `smallint` because the range fits ten times over, and the column is read on
-- every dashboard render.

alter table public.users
  add column if not exists weekly_application_target smallint
    check (weekly_application_target between 1 and 100);

comment on column public.users.weekly_application_target is
  'How many applications a week the user is aiming for. NULL = no target set, which is a real choice: no target surface renders without it (Spec 24 §4).';
