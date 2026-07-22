# Spec 13 — Application Timeline & Notes

**Status:** 🔵 Implemented (Phase 17 — migration `0009` applied)
**Phase:** 17
**Backlog item:** [2.2](../backlog.md#tier-2--turn-a-database-into-an-insight)
**Related:** [Spec 10](10-ghosting-detection.md) (silence timer), [Spec 14](14-time-analytics.md) (built on this), [Spec 01](01-database-schema.md)

---

## 1. Goal

Give every application a **history** and a place for the user's own words.

Two gaps, one shape:

- **Nothing is recorded.** A recruiter calls, an interview is set for Thursday, a rejection arrives
  with a reason — none of it has anywhere to go. `description` currently doubles as notes
  ([Spec 11 §4](11-manual-job-entry.md)), which conflates *what the posting said* with *what happened
  to me*.
- **Status changes are thrown away.** Every move already *is* an event. The app writes the new status,
  overwrites `status_changed_at`, and forgets the previous one ever existed.

---

## 2. Why this comes before time-based analytics

**This ordering is a correction, made after re-reading the backlog as it instructs.** Backlog 2.1
(time-based analytics) was listed first. It cannot be built correctly first.

`status_changed_at` records only **the current lane's** entry time. There is no history. So for a job
that went `applied → interviewing → offer`, the column holds the moment it reached *offer* — and
"time to first response", the single most valuable metric in a job-search tracker, would be computed
against the wrong date. It would look plausible and be wrong, which is worse than absent.

The event log below is the data source that makes those metrics honest, so it lands first and
[Spec 14](14-time-analytics.md) is written against it.

---

## 3. Two tables, because they are two different things

Rejected: one `job_events` table with an optional note body. Notes and events have different
lifecycles — a note is **edited and deleted by its author**, an event is an **immutable fact about
what happened**. Merging them means either mutable history or uneditable notes.

### 3.1 `job_events` — immutable history (migration `0009`)

```sql
create type job_event_type as enum ('status_changed', 'created', 'applied');

create table public.job_events (
  id         uuid primary key default gen_random_uuid(),
  job_id     uuid not null references public.jobs (id) on delete cascade,
  user_id    uuid not null references public.users (id) on delete cascade,
  type       job_event_type not null,
  from_status job_status,
  to_status   job_status,
  created_at timestamptz not null default now()
);
```

- **`user_id` is denormalized on purpose.** RLS policies must be checkable without joining `jobs`;
  a policy that joins is a policy that can be defeated by a slow plan or a future view.
- **`on delete cascade`** keeps the GDPR story intact (backlog 4.1): deleting a job or a user takes
  its history with it.
- **No `UPDATE` policy.** History is append-only; an editable event log is not a log.

### 3.2 `job_notes` — the user's words (same migration)

```sql
create table public.job_notes (
  id         uuid primary key default gen_random_uuid(),
  job_id     uuid not null references public.jobs (id) on delete cascade,
  user_id    uuid not null references public.users (id) on delete cascade,
  body       text not null check (char_length(body) between 1 and 5000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
```

`description` keeps its current meaning — *what the posting said* — and stops being asked to double as
notes. Existing content is **not migrated**: for an extension-captured job it genuinely is the posting
text, and moving it would destroy that.

---

## 4. Events are written by a trigger, not by app code

The same decision as [Spec 10 §4.1a](10-ghosting-detection.md), for the same reason and now with
precedent: there is more than one writer (the Server Action, the extension's insert, manual entry, a
hand-written SQL fix), and an invariant that must hold for all of them belongs where all of them go
through.

An `AFTER INSERT OR UPDATE` trigger on `jobs` appends an event when `status` actually changes. App
code appending events would drift the first time a path forgot to.

**Consequence to accept:** rows that already exist get **no back-history**. The timeline starts the
day this ships. Inventing plausible past events would poison exactly the metrics Spec 14 is about, so
the UI says "history starts here" rather than pretending.

---

## 5. Surfaces

- **Job detail dialog** — a chronological timeline (status moves + notes interleaved), and an "add
  note" field. This is where someone already goes for detail.
- **Notes are editable and deletable by their author; events are not.** The UI must not offer an
  affordance the database will refuse.
- Relative dates ("3 days ago") come from the same server-provided `now` as the silence timer
  ([Spec 10 §7](10-ghosting-detection.md)) — never `Date.now()` in render.

---

## 6. i18n

`job.timeline.*` and `job.notes.*` in both catalogs. Event descriptions are **rendered from their
type and statuses**, never from a stored English string — the same mistake the ghost reasons made and
Phase 11 had to fix.

Relative dates go through `next-intl`'s formatter, so Polish gets its own plural forms rather than
`n dni temu` assembled by hand.

---

## 7. Testing

- Event → sentence mapping is pure and fully tested, including an unknown type degrading to something
  neutral rather than throwing.
- Timeline merge/sort (events + notes into one ordered list) is pure and tested, including identical
  timestamps and a stable tie-break.
- Note validation (empty, whitespace-only, over 5000 chars) is tested at the schema.
- The trigger itself is verified by construction and a clean migration, like `0007`; DB triggers stay
  outside the unit gate.

---

## 8. Definition of done

- [ ] Migration `0009` (both tables, RLS, indexes, the append trigger) written **and applied**
- [ ] RLS: select/insert own rows; **no update policy on `job_events`**; notes updatable by author
- [ ] Timeline + note composer in the detail dialog; notes editable, events not
- [ ] `job.timeline.*` / `job.notes.*` in `pl.json` and `en.json`; nothing rendered from stored English
- [ ] `/preview` updated in step; typecheck, coverage, build, a11y gate green
