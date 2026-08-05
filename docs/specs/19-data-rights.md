# Spec 19 — Data Export, Account Deletion & Privacy Policy (GDPR)

- **Status:** 🟢 Approved — implementation may begin
- **Phase:** 24 (Tier 4, item 4.1)
- **Backlog item:** [4.1](../backlog.md#tier-4--things-a-real-saas-cannot-skip)
- **Depends on:** [Spec 01](01-database-schema.md) (the tables and their cascade), [Spec 12](12-account-recovery.md) (enumeration-safe auth patterns), [Spec 08](08-landing-page.md) (the `/privacy` link the store submission will need)
- **Related:** [Spec 09](09-abuse-protection.md) (`rate_limit_hits` — the one table deletion does **not** reach, and why that is correct)

---

## 1. Goal

DidIApply is a **Polish-default product for EU job seekers** that stores personal data — an email, a
display name, and a record of every job a person applied to — and today there is **no door for the
right to erasure and no way to get your data out.** A user can create an account and fill a board;
they cannot leave with a copy, and they cannot leave at all. That is a GDPR gap (Arts. 15, 17, 20)
and, more plainly, it is a product that traps its users.

This spec adds three things:

1. **Export** — a machine-readable copy of everything we hold about a user (Arts. 15 & 20).
2. **Deletion** — irreversible removal of the account and every row that belongs to it (Art. 17).
3. **A privacy policy** — a public `/privacy` page, pl/en, that says what we collect, why, on what
   legal basis, who processes it, and how to exercise these rights.

The first two live behind a new **`/settings`** page inside the authenticated shell. The third is
public — and is the URL the Chrome Web Store submission ([4.4](../backlog.md#tier-4--things-a-real-saas-cannot-skip))
will be required to point at, so shipping it here unblocks part of that item too.

---

## 2. What personal data exists (the inventory the export and the delete both work from)

You cannot export or erase what you have not enumerated. Every place a user's data lives, and what
happens to it on account deletion:

| Location | Contains | On `auth.users` delete |
| --- | --- | --- |
| `auth.users` (Supabase-managed) | email, hashed password, session/identity metadata | **root of the cascade** — deleted via the Admin API (§4) |
| `public.users` | `id`, `email`, `display_name`, `created_at` | `on delete cascade` (FK → `auth.users`) |
| `public.jobs` | every tracked job: title, company, salary, URL, ghost data, `source_url`, `alternate_urls` | `on delete cascade` (FK → `public.users`) |
| `public.job_events` | the append-only status timeline (Spec 13) | `on delete cascade` (FK → `public.jobs`) |
| `public.job_notes` | the user's own notes (Spec 13) | `on delete cascade` (FK → `public.jobs`) |
| `public.rate_limit_hits` | `subject` is `ip:<addr>` or `email:<sha256>` — **never plaintext** (Spec 09) | **not reached, by design — see §4.4** |
| Employer response aggregate (Spec 33) | no storage — `company_response_stats(company_key)` computes live over other users' `jobs`/`job_events` rows on each call | **N/A — nothing is retained; a deleted user's applications drop out of the live query through the existing cascade** |

The cascade chain is **already wired** in [`0001_init.sql`](../../supabase/migrations/0001_init.sql)
and the Phase 17 migration — every FK down from `auth.users` is `on delete cascade`. So deletion is
**not** a data-plumbing problem; it is a *privilege* problem (§4) and a *confirmation* problem (§4.3).

> **This inventory is part of the definition of done.** Any future migration that adds a table
> holding user data must appear in this table *and* in the export assembler (§3), or it is a silent
> gap in both rights. The spec's job is to make that omission fail a review, not ship quietly.

---

## 3. Export (Arts. 15 & 20)

### 3.1 What it produces

One **JSON document** — the complete, machine-readable copy (Art. 20 portability) — plus the jobs
table **also as CSV**, because "portable" for a job seeker realistically means "open it in a
spreadsheet". The JSON is the source of truth; the CSV is a convenience view of `jobs` only.

```jsonc
{
  "exported_at": "2026-07-27T10:00:00.000Z",
  "format_version": 1,
  "profile":  { "id": "...", "email": "...", "display_name": null, "created_at": "..." },
  "jobs":     [ /* every column of every job, incl. ghost_reasons, alternate_urls, duplicate_* */ ],
  "events":   [ /* every job_events row for those jobs */ ],
  "notes":    [ /* every job_notes row */ ]
}
```

`format_version` is stamped so a future shape change is legible to anyone re-importing an old export.

### 3.2 Where the logic lives (so it is under the coverage gate)

The **fetch** (four RLS-scoped `select`s against the user's own session) is a Server Action —
untestable glue, outside the gate. The **shaping** — rows → the export document, and `jobs` → CSV
with correct escaping — is a pure module `src/features/account/lib/export.ts`, fully unit-tested,
because that is where the judgement is: which columns are included, how a `null` renders, how a
comma or a newline inside a job title is escaped so the CSV does not corrupt. "Thin actions, fat
features" is not a style preference here — a hand-rolled CSV writer with an unescaped `"` is a real
bug, and it must be gated.

### 3.3 Rules

- **RLS is the boundary, not a filter we write.** The export fetches through the user's authenticated
  Supabase client, so `user_id = auth.uid()` is enforced by the database. The assembler never sees
  another user's row because the query never returns one. We do **not** pass a `user_id` from the
  request — the session is the identity, exactly as everywhere else.
- **No secrets, no derived internal state.** Hashed passwords live in `auth.users` and are Supabase's;
  they are neither exported (they are not the user's data in any usable sense) nor ours to hand out.
  `rate_limit_hits` is a security counter keyed on a hash, not a record of the user's activity — it
  is excluded (§4.4 explains the same call for deletion).
- **The download is a one-shot Server Action response**, not a stored file — nothing new is persisted
  to produce an export, so an export leaves no trace to itself become data we hold.

---

## 4. Deletion (Art. 17)

### 4.1 The privilege problem, stated honestly

A user's own anon/session client **cannot delete its own `auth.users` row** — RLS on `auth.*` does
not grant it, and there is no user-scoped path that does. Deleting the auth user requires the
**Supabase Admin API** (`supabase.auth.admin.deleteUser(id)`), which needs the
`SUPABASE_SERVICE_ROLE_KEY`.

This is the one place in the codebase the service-role key is legitimately used, and it is a narrow,
bounded exception to the standing rule that **the service-role key is never used for DDL or for job
inserts** (those go through the user client so RLS applies). It is allowed here because:

- there is **no user-scoped equivalent** — it is structurally impossible without elevation;
- it does exactly **one** operation, `auth.admin.deleteUser`;
- the id it deletes is **always** `auth.getUser().id` from the verified session — **never** a value
  from the request body. A deletion action that accepted an id as input would be an account-deletion
  oracle for the whole user table. The session is the only source of the id, full stop.

The admin client is constructed **server-side only**, in the Server Action, and is never imported by
anything that reaches the browser bundle. (`SUPABASE_SERVICE_ROLE_KEY` has no `NEXT_PUBLIC_` prefix
and must never gain one — same class of rule as `ENABLE_PREVIEW`.)

### 4.2 What deleting the auth user does

Deleting `auth.users(id)` cascades — `public.users` → `public.jobs` → `job_events` + `job_notes` —
in one transaction, because the FKs are already `on delete cascade` (§2). The Server Action does
**not** hand-delete the child rows first; that would be a second, fallible write path that could
leave orphans if it half-completed. The cascade is the single source of truth for "what belongs to
this user", and it is already correct.

### 4.3 Confirmation — this is irreversible and must feel it

Deletion is offered in a **"Danger zone"** block on `/settings`, visually separated, using the
`risk` semantic token for the destructive control — the one legitimate use of the red band outside
ghost risk, because this is genuinely destructive (the design system reserves the trio for ghost
risk *as decoration*; a real destructive action is the exception the token exists for).

- The user must **type their own email address** into a confirm field before the delete button
  enables. A typed confirmation (GitHub-style), not just a checkbox — a mis-click cannot destroy an
  account.
- The action is **rate-limited** by the same Phase 10 limiter (IP + user), because it is an
  authenticated destructive endpoint.
- On success the session is destroyed and the user lands on the public landing page with a
  one-line confirmation. There is no undo and the copy says so *before* the click, not after.

### 4.4 What deletion deliberately does **not** reach, and why it is still correct

- **`rate_limit_hits`** is **not** deleted. Its `subject` is `email:<sha256>` or `ip:<addr>` — a
  hash and an address, not a profile — and the table **self-prunes** (the opportunistic sweep in
  `rate_limit_hit()` drops windows older than a day). It holds no plaintext identity, references no
  `user_id`, and is gone within a day regardless. Chasing a one-way hash across a security-counter
  table to delete a row that expires on its own would be erasure theatre. Recorded here so a reviewer
  does not read its absence from the cascade as an oversight.
- **The extension's retry queue** (Spec 17) lives in the user's *own browser* `chrome.storage.local`,
  not on our servers. We cannot reach it and it is not ours to delete. It is already safe: every
  entry is stamped with the account, and after deletion a drain gets `401` and **holds** (Spec 17 §7)
  rather than writing to anyone. The data the user chose to keep in their browser stays theirs.
- **`parse_failures`** (Spec 20, if it has shipped) stores a board **host** and an error code, not a
  posting and not an identity; §2 of that spec pins it to non-personal diagnostics precisely so this
  question does not arise. If it ever carried `user_id`, deletion would have to reach it — Spec 20 §2
  is what keeps that true.
- **The employer response aggregate** (Spec 33, if it has shipped) needs no deletion step because
  there is nothing stored to delete — `company_response_stats(company_key)` is computed **live**,
  on every call, over the current `jobs`/`job_events` rows. The moment a user's account is erased,
  the cascade in §1 removes their `jobs` and `job_events` rows, and the next call to the function
  simply sees one fewer contributor — there is no cached count, snapshot, or materialized view that
  could go on citing a deleted user's applications after the fact.

---

## 5. Privacy policy

A public **`/privacy`** route (not guarded, not an auth route — reachable signed-out, which the store
submission requires), pl/en through the normal `next-intl` catalogs under a new `privacy` namespace.

Content sections (the structure is specced; the exact legal wording is drafted but flagged — see
below):

1. **Who the controller is** and how to contact them — **placeholder**, filled by the operator.
2. **What we collect** — account (email, optional display name) and job data the user captures or
   enters; and, technically, IP and a hashed email transiently for rate limiting.
3. **Why / legal basis** — performance of the service (the board is the product); legitimate interest
   (abuse protection). No advertising, no profiling, no sale of data — stated plainly because it is
   true and it is the reassuring part.
4. **Processors** — Supabase (database, auth, hosting region); the hosting platform (Vercel or
   equivalent). Named because Art. 13 requires it.
5. **Retention** — data lives until the user deletes it; rate-limit counters self-expire within a day.
6. **The user's rights and how to use them** — export and delete are **in the app** at `/settings`;
   this is the page that closes the loop, so it links there.
7. **Cookies** — the auth/session cookie and the locale cookie; no third-party trackers.

> **Legal-review flag.** A privacy policy is a legal document. This spec provides a faithful,
> good-faith **template** grounded in what the code actually does — it does not invent claims the
> product cannot honour. Two fields are **placeholders the operator must complete** (controller
> identity, contact address), and the whole page **should be reviewed by someone qualified** before
> the product is offered publicly. The implementation ships the structure and honest defaults; it does
> not pretend to be legal advice, and the change-log must say so.

The footer (landing + app) gains a `/privacy` link. The Spec 08 landing footer already exists; this
adds one entry.

---

## 6. Routing & guard changes

- **`/settings`** — new page in the `(dashboard)` route group (shares the authenticated shell/nav).
  `PROTECTED_PREFIXES` in [`features/auth/routes.ts`](../../src/features/auth/routes.ts) gains
  `'/settings'`, and the route classifier's test gains the case. A signed-out visitor to `/settings`
  is redirected to `/login`, exactly like `/dashboard`.
- **`/privacy`** — new public page. No guard change: it is neither protected nor an auth route, so it
  is reachable in both states (which is the point).

### 6.1 Amendment (2026-07-29) — the page is **tabbed**, and the danger zone is a place you go

`/settings` shipped as one column: weekly target, then export, then permanent account deletion. That
ordering is the defect. Those are not three steps of one task — they are a preference, a data right and
an irreversible act — and stacking them puts a control that destroys an account **one scroll below a
number input**, on a page a user opens to change a goal. Spec 24 §5.3 predicted the page would grow,
and every panel added to a single column makes the same problem worse.

So the page is split into three tabs, along the line the user is actually on:

| Tab | Holds | Why it is its own tab |
| --- | --- | --- |
| **Job search** | Spec 24's weekly target | Preferences that change what the board shows. Where the next preference goes. |
| **Your data** | Export (Arts. 15 & 20) | A data right, exercised occasionally, unrelated to how the board behaves. |
| **Account** | Danger zone (Art. 17) | Reached deliberately. Deletion is no longer something you scroll past. |

Rules this amendment fixes in place:

- **Order is `preferences → data → account`, and the fallback is the first tab.** `account` is last so
  that a stale link, a typo or a hostile URL can never *open* the delete panel.
- **The tab is in the URL** (`/settings?tab=data`), so it is linkable, bookmarkable and survives a
  reload. It is therefore **untrusted input**: `resolveSettingsTab` (pure, colocated tests) narrows an
  unknown / missing / repeated / non-string value to the default and **never throws** — the same posture
  `resolveTimeZone` takes toward its cookie (Spec 24 §2.1).
- **`history.replaceState`, not `router.replace` and not `push`.** The server render does not depend on
  the tab beyond its initial value, so a soft navigation per click would re-run the page's Supabase read
  to produce identical markup; and three tabs on one page are not three history entries — pushing them
  would make Back mean "previous tab" and trap the user on the settings page.
- **Every panel is server-rendered and passed to the tab strip as a prop.** The client component owns
  which tab is active and nothing else: no fetch moves to the browser, no data crosses the boundary that
  did not before, and the a11y gate still sees all three panels in the SSR output.
- Deletion's own guards are **unchanged** — the typed-email confirmation, the rate limit, and the id
  taken from `auth.getUser()` (§4.1). A tab is navigation, never a substitute for confirmation.

---

## 7. What this spec does not do

- **No data-processing agreement automation, no consent-management platform, no cookie banner.** The
  product uses one functional session cookie and one locale cookie, no trackers — so there is nothing
  a banner would gate. If third-party analytics are ever added, that decision reopens this.
- **No soft-delete / grace period.** Deletion is immediate and irreversible; a 30-day "recycle bin"
  is a product feature, not a right, and inventing one would mean *retaining* data a user asked us to
  erase. If it is ever wanted it is a separate spec with its own retention disclosure.
- **No admin-initiated deletion** of another user. The only deletion path is the user deleting their
  own account, id-bound to their session (§4.1).
- **No export of `auth.users` internal fields** (password hash, provider tokens) — not the user's
  usable data, and not ours to disclose.

---

## 8. Testing (the 85% gate applies)

The pure module `export.ts` carries the load:

- Full document shape: profile + jobs + events + notes assembled from fixture rows, `format_version`
  and `exported_at` stamped.
- CSV escaping: a job title containing a comma, a double-quote, and a newline each round-trips
  through a spreadsheet parser without corrupting columns; a `null` renders empty, not the string
  `"null"`.
- An empty account (no jobs) exports a valid document with `jobs: []`, not a malformed one.
- The route classifier gains `/settings` (protected) and confirms `/privacy` is neither protected nor
  an auth route.
- The deletion **confirmation logic** (does the typed value match the session email?) is pure and
  tested — the Server Action wiring is not, but the "does this string authorise the delete" decision
  is.

The Server Actions (fetch, admin delete) sit outside the gate like every `*actions.ts`; the judgement
they call into does not.

---

## 9. Definition of done

- [ ] `export.ts` (pure) + colocated tests; JSON document + CSV of `jobs`, correct escaping
- [ ] Export Server Action — four RLS-scoped selects through the user client, streamed as a download
- [ ] Deletion Server Action — Admin API, id bound to `auth.getUser()`, rate-limited, session-only
- [ ] `/settings` page: export button + "Danger zone" typed-email-confirm delete, both themes, a11y
- [ ] `/settings` added to `PROTECTED_PREFIXES` (+ classifier test)
- [ ] `/privacy` page, pl/en `privacy` catalog namespace, controller/contact **placeholders** flagged
- [ ] Footer `/privacy` link (landing + app)
- [ ] The §2 data inventory matches the tables that actually exist at ship time
- [ ] `npm run typecheck`, `npm run test:coverage` (≥85%), `npm run build` all green

**Operator actions (outside the repo):**

- [ ] Fill the controller identity + contact address placeholders in the `privacy` catalog
- [ ] Have the privacy policy reviewed by someone qualified before public launch
- [ ] Confirm `SUPABASE_SERVICE_ROLE_KEY` is present in the server environment (already required)
