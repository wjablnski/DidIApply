# Spec 11 — Manual Job Entry

**Status:** 🔵 Implemented (Phase 15 — migration `0008` applied)
**Phase:** 15
**Backlog item:** [1.2](../backlog.md#tier-1--the-products-own-promise-is-half-delivered)
**Related:** [Spec 02](02-api-parse-job.md) (the extension's ingress), [Spec 04 §7](04-dashboard-ui-ux.md) (job mutations), [Spec 01](01-database-schema.md) (schema)

---

## 1. Goal

Let a user **add and correct a job without the extension**.

Today the only `INSERT` in the entire codebase is in
[`/api/parse-job`](../src/app/api/parse-job/route.ts). Every job in the product must therefore have
been scraped from a supported site by a Chrome extension. That means:

- A **referral**, an application sent **by email**, a job found on a site with **no adapter**, or a
  posting **already taken down** cannot be tracked at all.
- The dashboard is **inert until the extension is installed** — the entire onboarding funnel rests on
  one artifact that is not yet in the Chrome Web Store (backlog 4.4).
- A user who wants to try the product before installing anything sees an empty board and leaves.

---

## 2. Ingress: a Server Action, not the parse API

**Decision: manual entry goes through a new `createJob` Server Action. It does not reuse
`/api/parse-job`.**

That route is the *extension's* ingress and its whole shape says so: it accepts a **draft** scraped
from a page, runs **ghost heuristics** over posting signals, and is rate-limited by IP-before-auth for
an unauthenticated flood. Driving it from our own dashboard would mean fabricating a draft to satisfy
a schema built for scraped input, and running fake-posting heuristics over text the user typed
themselves.

`createJob` follows the existing mutation pattern in
[`actions.ts`](../src/features/jobs/actions.ts): `'use server'`, Zod-validated input, the **user-scoped**
Supabase client so RLS applies (never the service-role key — [Spec 02 §3](02-api-parse-job.md)), and
`revalidatePath('/dashboard')`.

---

## 3. New column: `source`

A manually-typed job differs from a scraped one in two ways that the app must be able to tell apart,
and both are answered by one column (migration `0008_job_source.sql`):

```sql
create type job_source as enum ('extension', 'manual');

alter table public.jobs
  add column if not exists source job_source not null default 'extension';
```

The default is correct for backfill: every row that exists today came from the extension.

### 3.1 Problem it solves #1 — a ghost score of 0 is not "clear"

`ghost_score` is a sum of **posting signals**: the posting's age, applicant counts, repost markers.
A hand-typed job has none of them. Running the heuristics anyway yields `0`, which the badge renders
as **"Clear"** — the app claiming it checked the posting and found it trustworthy, when it checked
nothing at all. That is worse than saying nothing.

With `source`, the badge distinguishes **"not assessed"** from **"assessed clear"**. Manual jobs are
inserted with `ghost_score = 0`, `ghost_reasons = []` and render as *not assessed*, in neutral tokens
— never the semantic `good` green, which is reserved for a real verdict.

### 3.2 Problem it solves #2 — manual jobs must be fully editable

[`JobUpdate`](../src/types/job.ts) is deliberately narrow: only `status` and `description`. Its stated
reason is that every other field is *"extracted from the posting and is a record of what was
published"*, so letting the user rewrite it would corrupt what the heuristics and analytics reason
about. That reasoning is right — **and it does not apply when the user is the source.**

Without `source`, a typo in a manually-entered company name is permanent; the only fix is delete and
retype. So:

| `source` | Editable fields |
| --- | --- |
| `extension` | `status`, `description` — unchanged, the existing principle holds |
| `manual` | Every field the create form accepts (§4) |

**Enforced server-side**, not in the UI: `updateJob` loads the row's `source` first and picks the
schema from it. A crafted request cannot widen its own permissions, because the discriminator comes
from the database, never from the payload.

---

## 4. The form

One dialog, reached from an **"Add job"** button on the board. Fields:

| Field | Required | Notes |
| --- | --- | --- |
| `title` | ✓ | `NOT NULL` in the schema |
| `company` | ✓ | `NOT NULL` in the schema |
| `status` | ✓ | Defaults to `saved`; the user may add a job they already applied to |
| `url` | | Must match `^https?://` — the DB has a `CHECK`, so validate before it becomes a 400 |
| `salary_min` / `salary_max` / `currency` | | `max ≥ min` is already a `Job` refinement *and* a DB `CHECK` |
| `work_mode` · `contract_type` · `seniority` | | Existing enums, rendered as selects |
| `description` | | Free text; doubles as the user's notes until backlog 2.2 splits them |

**Only two fields are required.** The point of manual entry is capturing something in five seconds
before it is forgotten; a long form defeats its own purpose. Everything optional lives below the fold
of the dialog or behind a disclosure.

### 4.1 Status and `applied_at`

If the user creates a job **already in `applied`**, `applied_at` is stamped at insert. This keeps the
invariant from [Spec 10 §4.1](10-ghosting-detection.md) intact — a job in `applied` always has an
`applied_at` — which is what the silence timer depends on. `status_changed_at` defaults to `now()`.

### 4.2 Duplicate URLs

`uniq_jobs_user_url` is a partial unique index over `(user_id, url) where url is not null`. Inserting a
URL the user already saved raises Postgres **23505**, and an unhandled one would surface as a raw
constraint string.

`createJob` catches `23505` and returns a friendly, localized *"You have already saved this job"* —
ideally pointing at the existing card rather than only refusing.

### 4.3 The URL's scheme is part of validation

**Found while implementing.** `z.url()` validates URL *syntax*, not scheme, so it accepts
`javascript:alert(1)`. That string would be stored and later handed to `window.open()` by the card's
"Open original" action — a stored script-execution sink, not merely a malformed link.

The scheme is pinned to `http(s)` at the schema boundary, matching the column's
`check (url ~ '^https?://')`. The DB check would reject it too, but only as a raw constraint error
after a round trip; the rule belongs where the user types. A blank URL normalizes to `NULL`, since
`''` fails that same check.

---

## 5. i18n & a11y

- New `job.create.*` keys in **both** catalogs (`pl` default, `en`), covering every label, placeholder,
  validation message and the duplicate-URL case.
- **Every input gets a real, associated label.** The axe gate has already caught exactly one unlabelled
  field in this codebase; a form with ten inputs is where that recurs. Validation errors must be
  associated with their field (`aria-describedby`), not merely rendered near it.
- Errors follow the house rule: say what is wrong and how to fix it.

---

## 6. Testing

- **`createJob` input schema** — pure Zod, fully tested: required-field rejection, `salary_max < min`,
  bad URL shape, unknown status, `.strict()` rejecting stray keys.
- **Edit-permission selection** — the `source → schema` mapping is pure and tested directly, including
  the case that matters: an `extension` row rejecting a payload that a `manual` row would accept.
- **Server Actions themselves stay excluded** from the unit gate (they need a live session), per
  [Spec 05](05-testing-strategy.md) — which is precisely why the judgement above lives in pure modules
  and not inside the action.
- e2e: add a job, see it on the board, reload, still there.

---

## 7. Definition of done

- [ ] Migration `0008_job_source.sql` written **and applied** to the linked project
- [ ] `createJob` Server Action + `JobCreate` schema; `23505` mapped to a localized message
- [ ] `updateJob` picks its schema from the **row's** `source`, server-side
- [ ] Add-job dialog with labelled fields and associated validation errors
- [ ] Ghost badge renders *not assessed* for `source = 'manual'` — never `good` green
- [ ] `job.create.*` in `pl.json` and `en.json`
- [ ] `/preview` updated in step; `npm run typecheck`, `test:coverage`, `build` green
