-- 0016: next_action_at + archived_at (Spec 30, Phase 32).
--
-- Two columns, one rule: do not let a bookkeeping act contaminate the record.
--
--   1. `next_action_at` is a future INTENTION, not an event that happened — it
--      must never be written into `job_events` (Spec 13's append-only history
--      is what the response rate, the reach funnel and the response-time
--      histogram are computed from; an interview that hasn't happened yet has
--      no business in a table of things that did). One column, not three typed
--      ones (`interview_at` / `follow_up_at` / `deadline_at`): the lane
--      (`status`) already implies what kind of date this is, so a second axis
--      would let a card carry two contradictory dates and would need its own
--      rule for which one wins — exactly the rule "derive it from status"
--      already gives for free. `timestamptz`, read as a day (Spec 24's
--      `dayKey`) — the product acts on a day honestly; a wall-clock time the
--      user typed plus a timezone is a second class of bug.
--
--   2. `archived_at` marks a job hidden from the board WITHOUT removing it from
--      the metrics — archiving is a view, never a delete. `null` means visible;
--      set means archived. It is written by exactly two Server Actions
--      (`archiveJob` / `restoreJob`) and is deliberately absent from every
--      client-writable Zod schema (`JobUpdate`, `ManualJobUpdate`, `JobCreate`)
--      so a card edit can never smuggle a value into it. Setting it must not
--      touch `status_changed_at` — that column has its own trigger-protected
--      meaning (Spec 10's silence timer), and archiving an old application must
--      not reset its silence clock.
--
-- Both nullable, both default null: every existing row is valid with no backfill.

alter table public.jobs
  add column if not exists next_action_at timestamptz,
  add column if not exists archived_at timestamptz;

comment on column public.jobs.next_action_at is
  'The user''s own next step for this job (interview, follow-up, deadline) — a future intention, never written to job_events. NULL = no date set. Label is derived from status (Spec 30 §3).';

comment on column public.jobs.archived_at is
  'When the user archived this job. NULL = visible on the board. Archiving hides a job from every column but it still counts in every metric — set/cleared only by the archiveJob/restoreJob Server Actions, never by a client update payload (Spec 30 §4).';
