# Phase 15 — Manual job entry

**Date:** 2026-07-21
**Spec:** [Spec 11 — Manual Job Entry](../specs/11-manual-job-entry.md)
**Backlog item:** [1.2](../backlog.md)
**Migration:** `0008_job_source.sql` — **applied**

---

## What changed and why

Before this phase the **only `INSERT` in the entire codebase** was in `/api/parse-job`. Every job in
the product had to have been scraped from a supported site by a Chrome extension, which meant:

- A **referral**, an application sent **by email**, a job on a site with **no adapter**, or a posting
  **already taken down** could not be tracked at all.
- The dashboard was **inert until the extension was installed** — the whole onboarding funnel resting
  on one artifact that is not yet in the Chrome Web Store.

## Ingress: a Server Action, not the parse API

`createJob` is new, and deliberately does **not** reuse `/api/parse-job`. That route is the
*extension's* ingress and its whole shape says so: it wants a **draft scraped from a page**, runs
**ghost heuristics** over posting signals, and is rate-limited by IP-before-auth against an
unauthenticated flood. Driving it from our own dashboard would mean fabricating a draft to satisfy a
schema built for scraped input, and scoring text the user typed themselves.

## One new column, two problems

`source` (`'extension' | 'manual'`) exists because a user-authored row differs from a scraped one in
two ways the app must be able to tell apart.

### A ghost score of 0 is not "clear"

`ghost_score` sums **posting** signals — age, applicant counts, repost markers. A hand-typed job has
none of them, so the heuristics return `0`, which the badge rendered as **"Clear"**: the app claiming
it checked the posting and found it trustworthy when it checked nothing at all. That is worse than
saying nothing.

Manual rows now render a neutral **"not assessed"** badge, never the semantic `good` green, and the
detail dialog swaps the "0–100, lower is better" explainer for one that says there was no posting to
check. A number attached to a lie is still a lie.

### A typo in a manual job must be fixable

[`JobUpdate`](../../src/types/job.ts) is narrow — `status` and `description` only — because everything
else is *"a record of what was published"*. That reasoning is right, **and it does not apply when the
user is the source**: without `source`, a typo in a manually-entered company name would be permanent,
fixable only by delete-and-retype.

So the editable set is chosen by `updateSchemaForSource(source)`, and the discriminator is read from
the **database row**, never from the payload — a crafted request cannot declare itself `manual` and
widen its own permissions.

## A security fix found while testing

A test asserting that `javascript:alert(1)` is rejected **failed**: Zod's `z.url()` validates URL
*syntax*, not scheme, so it accepts it. That string would be stored and later handed to
`window.open()` by the card's "Open original" action — a stored script-execution sink.

The scheme is now pinned to `http(s)` at the schema boundary, matching the column's
`check (url ~ '^https?://')`. That check would have rejected it too, but only as a raw constraint
error after a round trip; the real fix belongs where the user types.

Blank URLs also now normalize to `NULL` rather than `''`, since `''` fails that same check.

## The form

**Only `title` and `company` are required** — they are the `NOT NULL` columns, and the point of manual
entry is capturing something in five seconds before it is forgotten. Everything else sits behind a
disclosure.

A form collects **strings**; `JobCreate` wants numbers, enums and nulls, and that conversion is where
the judgement is. It lives in [`create-form.ts`](../../src/features/jobs/lib/create-form.ts), tested:

- A blank salary is **absent, not zero** — the difference between "this job pays nothing" and "I did
  not fill this in". `0` is still accepted as a real value.
- `12 000`, `12 000` (non-breaking space, what a Polish keyboard produces) and `12000,50` all parse.
- `about 12k` is an **error**, not a silent `NaN` or `0`.
- Errors are returned as **catalog keys**, not messages — this module has no locale, and producing
  English "to translate later" is how a Polish-default form ends up half-English.

Every input has an associated `<label>`, and errors are bound with `aria-describedby` + `aria-invalid`
so they are announced rather than merely painted nearby — the axe gate has already caught exactly one
unlabelled field in this codebase.

## `applied_at` stays whole

A job created **already in `applied`** is stamped at insert. A job in `applied` must always carry that
timestamp — Phase 14's silence timer depends on the invariant, and a row created straight into the
column would otherwise have been the one hole in it. `status_changed_at` needs no help; its column
default is `now()`.

## Files

| File | Change |
| --- | --- |
| `supabase/migrations/0008_job_source.sql` | `job_source` enum + column, defaulting to `'extension'` |
| `src/types/job.ts` | `JobSource`, `JobCreate`, `ManualJobUpdate`, `updateSchemaForSource`, scheme-pinned `httpUrl` |
| `src/features/jobs/lib/create.ts` (+ test) | Insert mapping, `applied_at` invariant, `DUPLICATE_URL` sentinel |
| `src/features/jobs/lib/create-form.ts` (+ test) | String→payload parsing and per-field errors |
| `src/features/jobs/actions.ts` | `createJob`; `updateJob` now source-aware; `23505` → duplicate sentinel |
| `src/features/jobs/components/add-job-dialog.tsx` (+ test) | The form |
| `ghost-badge` · `job-detail-dialog` · `job-card` | "Not assessed" for manual jobs |
| `board-context` · `dashboard-shell` · `board` | `create` orchestration; the trigger next to search |
| `src/i18n/messages/{pl,en}.json` | `job.create.*`, `job.notAssessed*` |
| `src/app/preview/mock-jobs.ts` | A manual job, so the a11y gate sees the unassessed badge |

## Verification

- `npm run typecheck`, `npm run lint`, `npm run build` — pass
- `npm run test:coverage` — **548 tests**, 98.97% statements (gate 85%)
- Migration applied; `db:push --dry-run` reports the remote up to date
- **a11y gate: 16/16 e2e green**, including a new test that audits the add-job form. Running it
  exposed a gap in the claim this entry originally made: the gate reaches `/preview`'s *board*, so the
  "not assessed" badge was covered, but the **form was not** — nothing clicked its trigger. The new
  test opens the dialog, expands the optional disclosure, and audits **both** the pristine and the
  **error** state, since `aria-describedby` / `aria-invalid` only exist after a failed submit and
  auditing the clean form would miss exactly the wiring most likely to be wrong.
- That test pins `NEXT_LOCALE=en`. The product is Polish-default, so the first version silently never
  found its target — a test naming English copy against a Polish render fails as "element not found",
  which looks like a broken selector rather than a locale assumption.

## Still open

- **The wider `manual` edit path has no UI yet.** `updateJob` accepts it and it is tested, but the
  detail dialog still only exposes status + notes. Correcting a typo therefore works through the
  action but is not yet reachable by a user — a follow-up, not a claim of completeness.
- Duplicate detection is still **exact-URL only** (`uniq_jobs_user_url`). The same role added by hand
  and captured from LinkedIn remains two cards; fuzzy matching is backlog 3.3.
