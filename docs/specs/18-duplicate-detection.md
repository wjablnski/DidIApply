# Spec 18 — Duplicate & Repost Detection

**Status:** 🟢 Approved — implementation may begin
**Phase:** 21
**Backlog item:** [3.3](../backlog.md#tier-3--capture-reach-and-reliability)
**Depends on:** [Spec 02](02-api-parse-job.md) (the ingress), [Spec 11](11-manual-job-entry.md) (`createJob`, `source`), [Spec 13](13-application-timeline.md) (`job_events` — what a merge would destroy)
**Migration:** `0010_duplicates.sql`

---

## 1. Goal

The only duplicate the product can see today is the **same URL twice**:

```sql
create unique index uniq_jobs_user_url
  on public.jobs (user_id, url)
  where url is not null;
```

That catches a double-click. It catches nothing that actually happens. The same role is posted to
NoFluffJobs *and* pracuj.pl *and* the company's own careers page; an aggregator like Indeed re-hosts
it under a fourth URL ([Spec 16 §6.2](16-site-adapters.md)); a board reposts it a month later with a
fresh id. Every one of those is a different `url`, so every one of those is **a new card** — and
Phase 19 makes this worse in direct proportion to how well it works. More adapters mean more boards
covered mean more copies of one job on one board.

Two consequences, and they are different problems with different answers:

- **The user's board fills with the same job.** Answer: detect it and *tell them*.
- **A posting that keeps reappearing is a ghost signal.** `reposted_frequently` already exists in
  [`rules.ts`](../../src/features/ghostbuster/rules.ts) (weight 25, `high`) and today fires only on
  `signals.repostHint` — a marker the page happened to publish. Answer: the user's **own history** is
  a better repost detector than the page's self-report.

---

## 2. The rule that governs everything below: a fuzzy match never blocks a save

Auto-capture fires unattended, during a navigation, from a page the user is leaving
([Spec 17](17-capture-retry-queue.md)). If a fuzzy match rejected the insert, the failure mode is:
*the user applied for a job, we decided it looked like one they already had, and it is not on their
board.* A false positive on a fuzzy comparison silently loses a real application.

So:

- The **exact-URL** collision (`23505` → `duplicate_job`) stays a hard reject. It is exact, and it is
  what makes [Spec 17 §4](17-capture-retry-queue.md)'s retry idempotent.
- A **fuzzy** match never rejects anything. The job is saved, and the *suspicion is recorded on the
  row* for the user to confirm or dismiss.

This is Phase 14's rule again — the silence timer suggests `ghosted_likely` and **never moves a
card**. Same reasoning, same shape: the machine is confident enough to raise it, never confident
enough to act on it.

Consequence worth stating so nobody looks for it: **no new `API_ERROR_CODES` entry.** A fuzzy match is
not an error, and `duplicate_job` keeps meaning exactly one thing — the same URL, already saved.

---

## 3. Matching

One pure module, `src/features/jobs/lib/duplicates.ts`, called from **both** writers: the route
handler and `createJob`. Two writers, one definition — the alternative is two definitions that
disagree, and the disagreement is invisible.

### 3.1 Normalization

Reuse [`normalizeForSearch`](../../src/features/jobs/lib/search.ts) — it already lowercases and folds
diacritics with the explicit `ł → l` pass before NFD (a stroked letter NFD cannot decompose; the
classic gap in a Polish-default product). Extend it, in `duplicates.ts` and **not** in `search.ts`,
with the things that differ between two postings of one job:

- **Legal-entity suffixes:** `sp. z o.o.`, `sp. z o. o.`, `S.A.`, `sp.k.`, `sp. j.`, `Ltd`, `Ltd.`,
  `Limited`, `GmbH`, `Inc`, `Inc.`, `LLC`, `S.R.L.` — "Acme Sp. z o.o." on pracuj.pl and "Acme" on
  LinkedIn are one company.
- **Gender / diversity tags in titles:** `(m/f/d)`, `(m/k)`, `(k/m)`, `(m/w/d)`, `f/m/x` — noise on
  one board, absent on another.
- **Punctuation and collapsed whitespace**, after the above (order matters: strip the suffix while its
  dots are still there).

Deliberately **not** normalized away:

- **Seniority.** "Senior React Developer" and "React Developer" are two different jobs at the same
  company, frequently posted the same week. Folding seniority merges two real applications into one.
- **Location.** Same role, two cities, is two roles.
- **Stack qualifiers** (`Java`, `Node`, `Frontend`). They are the job.

### 3.2 The comparison

A candidate is a duplicate when **both** hold:

1. **Company gate — hard.** Normalized companies are equal, or one contains the other (covers
   "Acme" vs "Acme Poland"). Not fuzzy: a fuzzy company match pairs "Netguru" with "Netcompany", and
   the company is the one field every board gets right.
2. **Title similarity — Dice coefficient over character bigrams ≥ `TITLE_SIMILARITY_THRESHOLD`
   (0.82 initially).**

**Character bigrams, not token sets**, because Polish inflects: "Programista Java" / "Programisty
Java", "Starszy Programista" / "Starszym Programistą". Token equality fails on every one of those;
character bigrams degrade gracefully. And a **hard company gate before a fuzzy title** is what keeps
the threshold safe to loosen — the worst case of a generous title match is two roles at *the same
employer*, which is a question worth asking the user anyway.

`TITLE_SIMILARITY_THRESHOLD` is **one exported constant with its own tests**, and the spec says
plainly that 0.82 is a starting point calibrated on synthetic pairs. It must be re-checked against
real captures once Phase 19's boards are live, and moved in one place when it is wrong.

### 3.3 Finding candidates

At write time, query the user's own jobs — `id, title, company, url, created_at, status` only, never
`select('*')` — and filter in TypeScript with the pure matcher.

> **Amendment 2026-07-23 (implementation): `alternate_urls` belongs in that column list.** The list
> above is what the *matcher* needs; it is not what the *repost rule* needs. §5 fires on
> `sameUrl === false`, and after a merge the winner's own `url` is no longer the only URL that names
> it — the URLs it absorbed live in `alternate_urls`. Omit the column and re-capturing a merged-away
> listing reads as a **different** URL at a **31-day-old** card, i.e. exactly the shape §5 scores as
> `reposted_frequently`: the user would be told that a job they personally merged last month is a
> ghost signal. The columns are now spelled once, in `DUPLICATE_CANDIDATE_COLUMNS`, so the two
> writers cannot drift apart on this.
>
> The lookup layer around the query (`duplicate-lookup.ts`) also fixes the failure behaviour in one
> place: **the scan never throws and never rejects.** A candidate query that fails must produce an
> *unflagged row*, not a lost capture — the check is advisory (§2) and it runs on a path where
> auto-capture fires unattended during a navigation. A matcher outage that turned into data loss
> would invert the whole point of §2. Narrow it in SQL by what SQL can do
cheaply: the user's rows, and the `created_at` window of §5 for the repost path.

This is a client-side scan and it is the right call at board scale today (`idx_jobs_user_created`
already serves it, and the dashboard already loads every job for exactly this reason). The trigger for
moving it into Postgres is the one [backlog 5.3](../backlog.md) already names — the moment the
dashboard stops doing one `select('*')` — and the tool is `pg_trgm` + `unaccent`, with `unaccent`
mirroring this module's folding. Not this phase; recorded so it is a decision and not an oversight.

---

## 4. What the row records, and what merging costs

`0010_duplicates.sql` adds three columns to `jobs`:

| Column | Type | Meaning |
| --- | --- | --- |
| `duplicate_of` | `uuid references public.jobs (id) on delete set null` | The earlier card this one looks like. `set null`, not `cascade` — deleting the original must never delete the job the user actually applied for. |
| `duplicate_status` | `duplicate_status` enum: `suspected` · `dismissed` · `merged` | The user's verdict. `null` = never flagged. |
| `alternate_urls` | `text[] not null default '{}'` | Where else this one job was seen. |

`duplicate_of` is set **only** by the writers, never by the user; `duplicate_status` moves only on a
user action. RLS is the existing per-user policy — these are columns on `jobs`, not a new table, so
there is nothing new to lock down beyond keeping them out of the client-writable `JobUpdate` shape
except through the dedicated actions.

**Merge keeps the earlier card.** It holds the [Phase 17](13-application-timeline.md) timeline — the
`created` event, the `applied` event, every `status_changed` — and `job_events.job_id` is
`on delete cascade`. Deleting the older card to keep the newer one destroys the application's history
and, with it, the Spec 14 metrics computed from it.

So merging: append the loser's `url` to the winner's `alternate_urls`, mark the winner's
`duplicate_status = 'merged'`, delete the loser.

And therefore: **Merge is offered only while the newer card has no events beyond its own creation.**
If the user has already moved it to `applied` or `interviewing`, both cards carry real history, the
merge is no longer lossless, and the only honest options are **Keep both** and **Dismiss**. The UI
says why rather than hiding the button.

---

## 5. Reposts feed the ghost score

Today the repost rule is a single line in [`heuristics.ts`](../../src/features/ghostbuster/heuristics.ts):

```ts
if (signals.repostHint === true) reasons.push(reasonFromCode('reposted_frequently'));
```

That trusts the page to admit it. The user's own board knows better: *you saved this exact role from
this exact company six weeks ago, and here it is again under a new URL.* That is what a repost **is**.

`runHeuristics` stays pure and `now`-injected. The route computes the match (it already has the
database open) and passes a new optional input:

```ts
priorPosting?: { firstSeenAt: string; sameUrl: boolean };
```

The rule fires `reposted_frequently` when `sameUrl === false` **and** `firstSeenAt` is at least
`REPOST_MIN_AGE_DAYS = 30` old.

Both conditions carry weight. `sameUrl` excludes the re-capture of a posting the user already has.
The 30-day floor is what stops the common, innocent case from being scored as a ghost signal: the
same job posted to four boards **on the same day** is a company running a normal recruitment campaign,
not a role that has been sitting unfilled and recycled. Without the floor, Phase 19's whole point —
covering more boards — would manufacture false ghost signals.

The existing `signals.repostHint` path stays. Either source fires the reason; the reason is not
counted twice.

---

## 6. What the user sees

- **On capture** (extension): nothing new. Auto-capture is silent by design and a toast about a
  possible duplicate, fired mid-navigation on a page being torn down, is noise the user cannot act on.
  The card is on the board and flagged when they next look.
- **On the board:** a suspected-duplicate card carries a small neutral marker and its detail dialog
  opens with a panel — *"This looks like a job you already saved"* — naming the other card, linking to
  it, and offering **Merge** (when §4 allows), **Keep both**, **Dismiss**.
- **On manual entry** (`createJob`): here a human *is* watching, so the check runs before the write and
  the form says so inline, with the same three choices. Interrupting a person who is typing is
  reasonable; interrupting a navigation is not.

  > **Amendment 2026-07-23 (implementation): the dialog saves first, then says what it noticed — and
  > offers no choices.** "Runs before the write" survives only in the literal sense that the query
  > precedes the `INSERT`; what it must **not** mean is a confirmation step, because a form that asks
  > *"save anyway?"* is a fuzzy match blocking a save, which is §2. So the job is written, the toast
  > confirms it, and the dialog body is **replaced** by a panel naming the earlier card. Replaced,
  > not merely annotated: leaving the filled-in form in front of someone who has just been told
  > "this looks like a duplicate" invites them to submit it a second time.
  >
  > The three choices are deliberately **not** offered here. Choosing between merge and keep-both
  > needs the other card's history in front of you (§4 withholds merge precisely on that basis), and
  > a creation dialog does not have it. The verdict is asked once, on the card, where the evidence
  > is — so there is one resolution surface rather than two that can disagree.
- **Colour:** the marker is **neutral**. Green/amber/red is ghost risk ([Spec 07](07-design-system.md))
  and a duplicate is not a risk band — it is bookkeeping. The one place duplicates *do* touch the trio
  is §5, through the ghost score itself, which is the correct channel.
- All copy in both catalogs; the "N other places" count needs ICU plurals (Polish has three forms).

---

## 7. Non-goals

- **No cross-user detection.** Duplicates are found within one user's rows. A global "this posting
  exists on four boards" index is a different product with different privacy properties.
- **No automatic merging, ever.** §2.
- **No dedupe inside the extension.** It cannot see the board, and giving it a read of the user's jobs
  would widen its surface for nothing (Spec 03 §2 — one network target).
- **No back-scan of existing rows.** The check runs on write. A one-off sweep of an existing board is
  a follow-up, and it must reuse this module rather than reimplement the comparison.

---

## 8. Testing (the 85% gate applies)

`duplicates.ts` is pure and fully covered.

- **Normalization:** `Sp. z o.o.` / `S.A.` / `sp.k.` / `GmbH` / `Ltd.` stripped; `(m/f/d)` and `(k/m)`
  stripped from titles; `Łódź`-style diacritics folded (the `ł` case explicitly); punctuation and
  double spaces collapsed.
- **Seniority is NOT folded:** "Senior React Developer" vs "React Developer" at the same company is
  **not** a duplicate. This is the regression test that keeps §3.1 honest.
- **Company gate:** equal after suffix strip → pass; containment ("Acme" / "Acme Poland") → pass;
  "Netguru" / "Netcompany" → **fail**, whatever the titles say.
- **Title similarity:** inflected Polish pairs score above the threshold; a shared-word-different-job
  pair ("Java Developer" / "Java Architect") scores below it; the threshold constant is asserted so
  moving it fails a test rather than shifting behaviour silently.
- **Empty / one-character titles** produce no bigrams — must return 0, not `NaN`, and must not match.
- **Repost rule:** different URL + 31 days → fires; different URL + 3 days → does **not**; same URL at
  any age → does not; `repostHint` alone still fires; both together produce **one** reason.
- **Merge eligibility:** newer card with only a `created` event → merge allowed; with an `applied`
  event → merge withheld, Keep both / Dismiss offered.
- **Route:** a fuzzy match still returns `201` and saves the row (§2); an exact URL collision still
  returns `duplicate_job`.

> **Amendment 2026-07-23 (implementation): that last bullet is not satisfied, and saying so is the
> honest close.** `/api/parse-job` has no test file and route handlers are outside the coverage
> denominator entirely ([Spec 05](05-testing-strategy.md)), so there is nowhere in this repo the two
> route assertions currently live. What *is* covered is everything the route delegates to: the
> matcher, the lookup layer's never-throw contract, the flag columns, and the repost rule — plus the
> `23505 → duplicate_job` mapping, which this phase did not touch and which predates it. The gap is
> therefore "the wiring between them is unasserted", not "the behaviour is unknown". Closing it
> properly means an integration test with a real request against a seeded user, which this phase did
> not build; it is recorded here rather than ticked.
>
> **Amendment 2026-08-04 (Phase 34, [Spec 32](32-ingress-under-test.md)): closed.** A colocated Vitest
> route-handler test — [`src/app/api/parse-job/route.test.ts`](../../src/app/api/parse-job/route.test.ts)
> — now exercises `POST` with an injected fake Supabase client (no real database, no fabricated
> session per [Spec 22](22-closing-the-gate.md)). Both assertions this section flagged now have a
> home: **"a fuzzy match still returns `201` (200) and saves the row"** is the
> `'lands a fuzzy-duplicate save — flagged, never blocked'` test,
> and **"an exact URL collision still returns `duplicate_job`"** is covered structurally by the test
> asserting `duplicate_job` is never recorded as an observability failure (§2's rule that it is a
> success, not a failure) — the `23505 → duplicate_job` mapping itself is `route.ts`'s own code, run by
> every test that persists. The route stayed thin; nothing moved out of it for this.

## 9. Definition of done

- [x] `0010_duplicates.sql` written, dry-run, applied (`npm run db:push`)
- [x] `duplicates.ts` pure + colocated tests; `TITLE_SIMILARITY_THRESHOLD` and `REPOST_MIN_AGE_DAYS`
      exported constants with tests that pin them
- [x] Both writers call it — `/api/parse-job` and `createJob` — with the same definition
- [x] `priorPosting` threaded into `runHeuristics` without breaking its purity or its `now` injection
- [x] Detail-dialog panel + board marker, neutral-coloured, localised with ICU plurals
- [x] Merge/dismiss Server Actions, with the events guard of §4
- [x] `npm run typecheck`, `npm run test:coverage` (≥85%), `npm run build` green
- [x] §8's two route-level assertions — closed in Phase 34 ([Spec 32](32-ingress-under-test.md)) by a
      colocated Vitest route-handler test with an injected fake Supabase client. See the §8 amendment.
