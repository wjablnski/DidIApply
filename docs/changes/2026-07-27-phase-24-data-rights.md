# Phase 24 — Data export, account deletion & privacy policy (GDPR)

**Date:** 2026-07-28
**Spec:** [19 — Data Export, Deletion & Privacy Policy](../specs/19-data-rights.md)
**Backlog:** [4.1](../backlog.md#tier-4--things-a-real-saas-cannot-skip) — **closes the code half of Tier 4**
**Branch:** `feat/phase-24-data-rights`

---

## What was broken

DidIApply is a **Polish-default product for EU job seekers** that stores personal data — an email, an
optional display name, and a record of every job a person applied to — and had **no door for the right
to erasure and no way to get a copy of that data out**. A user could create an account and fill a board;
they could not leave with a copy, and they could not leave at all. That is a GDPR gap (Arts. 15, 17, 20)
and, more plainly, a product that traps its users. There was also **no privacy policy** — no public page
saying what is collected, why, on what basis, and who processes it — which Art. 13 requires and the
Chrome Web Store submission ([4.4](../backlog.md#tier-4--things-a-real-saas-cannot-skip)) will demand a
URL for.

## The one decision this phase hangs off

The `auth.users → public.users → public.jobs → job_events + job_notes` cascade has been
`on delete cascade` since [`0001_init.sql`](../../supabase/migrations/0001_init.sql), so **erasure is
not a data-plumbing problem — it is a privilege problem**. A user's own session client cannot delete its
own `auth.users` row; that needs the Supabase **Admin API** and the service-role key. This is the *one*
sanctioned service-role **write** in the codebase, and it is bounded by a single rule that everything
else follows from: **the id it deletes is always `auth.getUser().id` from the verified session, never a
value from the request body.** A deletion action that accepted an id as input would be an
account-deletion oracle for the entire user table. There is **no migration** in this phase — the cascade
was already correct; the work is the privilege, the confirmation, and the copy-out.

## What ships

### Export (Arts. 15 & 20) — the judgement is pure and gated

- **[`src/features/account/lib/export.ts`](../../src/features/account/lib/export.ts)** (pure,
  fully unit-tested) shapes rows into one **JSON document** (`exported_at`, `format_version: 1`,
  `profile`, `jobs`, `events`, `notes`) and the `jobs` table **also as CSV**, because "portable" for a
  job seeker realistically means "open it in a spreadsheet". The CSV is where the real bugs live, so it
  is where the tests live: a title containing a comma, a `"`, or a newline each round-trips through a
  spreadsheet parser without corrupting columns (RFC-4180 quoting); a `null` renders **empty**, not the
  string `"null"`; arrays are space-joined; an empty account still exports a valid document with
  `jobs: []`.
- **[`actions.ts`](../../src/features/account/actions.ts) `exportUserData()`** (untestable glue, outside
  the gate) fetches with **four RLS-scoped selects through the user's own session client** — `user_id =
  auth.uid()` is enforced by the database, never a `user_id` we pass. Nothing is persisted to produce an
  export, so an export leaves no trace to itself become data we hold.
- **[`export-panel.tsx`](../../src/features/account/components/export-panel.tsx)** turns the returned
  strings into a browser download (a Server Action cannot stream a file; building the blob client-side
  keeps the data out of any intermediate URL or log). The CSV is prefixed with a **UTF-8 BOM (U+FEFF)**
  so a Polish-locale Excel opens `Łódź` / `Café` correctly instead of mojibake — the single most common
  real-world export complaint, invisible until someone with diacritics in their data opens the file.

### Deletion (Art. 17) — the one sanctioned service-role write

- **[`actions.ts`](../../src/features/account/actions.ts) `deleteAccount()`**: rate-limited by the
  Phase 10 limiter (IP + user — it is an authenticated destructive endpoint), then a **typed-email
  confirmation** re-checked server-side via the pure
  [`delete-confirm.ts`](../../src/features/account/lib/delete-confirm.ts) (trim + lowercase both, empty
  never matches), then **exactly one** operation — `admin.auth.admin.deleteUser(user.id)` with the id
  **from the session**. The cascade deletes the children; the action does **not** hand-delete them first
  (a second fallible write path that could orphan rows on a half-completion). On success the session is
  destroyed and the user lands on the public landing page with a one-line confirmation
  (`/?account=deleted`).
- **[`delete-account-panel.tsx`](../../src/features/account/components/delete-account-panel.tsx)** is the
  "Danger zone": the user must **type their own email** before the destructive button enables (a
  GitHub-style typed confirmation, not a checkbox a mis-click can trip), copy that says the deletion is
  irreversible **before** the click. It uses the `destructive` token — the one legitimate use of the red
  band outside ghost risk, because this action genuinely is destructive (Spec 07 §4 reserves the
  green/amber/red *trio* for ghost risk; a real destructive control is the exception the token exists
  for).

### The pages and the guard

- **`/settings`** — new authenticated page ([`src/app/(dashboard)/settings/page.tsx`](../../src/app/\(dashboard\)/settings/page.tsx))
  hosting the export panel and the danger zone. `'/settings'` was added to `PROTECTED_PREFIXES` in
  [`routes.ts`](../../src/features/auth/routes.ts) (a signed-out visitor is bounced to `/login`, exactly
  like `/dashboard`), and the route-classifier test gained the case. The dashboard header gained a link
  to it so the page is reachable.
- **`/privacy`** — new **public** page ([`src/app/privacy/page.tsx`](../../src/app/privacy/page.tsx)):
  **no** guard change, reachable signed-out (which the store submission requires). pl/en through a new
  `privacy` `next-intl` namespace, covering all of Art. 13: controller, what we collect, the extension's
  local-only extraction, how we use it, **processors** (Supabase + hosting), retention, the user's
  rights, security, **cookies**, and changes. It is a **flagged template, not fabricated legal advice**:
  a dashed review banner and `[BRACKETED]` placeholders (controller identity, contact email, hosting
  provider) make plain that a qualified adviser must complete and check it before public launch. The
  policy's revision date is a fixed module-scope constant, never `new Date()` during render (the
  `react-hooks/purity` rule applies to Server Components too).
- **Footer `/privacy` link** on the landing page (and the deletion-confirmation `role="status"` banner
  when `?account=deleted` is present).

## Rules held (security invariants)

- The deleted id is **always** the session id, never the request body — no deletion oracle.
- The service-role client is constructed **server-side only**, does exactly one operation, and is the
  **one** sanctioned write use (the other sanctioned service-role use is the Phase 23 observability
  read); it is **never** used for DDL or job inserts. `SUPABASE_SERVICE_ROLE_KEY` has no
  `NEXT_PUBLIC_` prefix and must never gain one.
- **RLS is the export boundary** — the assembler never sees another user's row because the query never
  returns one.
- The password-reset response stays byte-identical across outcomes; `/reset-password/confirm` stays
  exempt from the signed-in redirect — untouched, verified by the existing classifier tests.

## What deletion deliberately does not reach (and why that is still correct)

- **`rate_limit_hits`** — its `subject` is `email:<sha256>` or `ip:<addr>`, a hash and an address, not a
  profile; the table self-prunes within a day. Chasing a one-way hash to delete a row that expires on
  its own would be erasure theatre. Recorded in the §2 inventory so its absence reads as a decision, not
  an oversight.
- **`parse_failures`** (Phase 23) — stores a board **host** and an error code, **no `user_id`**, no
  content. Spec 20 §2 pinned it to non-personal diagnostics *precisely so this question does not arise*;
  erasure has nothing to reach there.
- **The extension's retry queue** (Phase 20) lives in the user's own browser `chrome.storage.local`, not
  on our servers — not ours to delete, and already safe (a post-deletion drain gets `401` and holds).

## What this phase does not do

No consent-management platform / cookie banner (one functional session cookie + one locale cookie, no
trackers — nothing to gate). No soft-delete / grace period (deletion is immediate and irreversible;
inventing a recycle bin would mean *retaining* data a user asked us to erase). No admin-initiated
deletion of another user. No export of `auth.users` internal fields (password hash, provider tokens —
not the user's usable data and not ours to disclose).

## Verification

- `npm run typecheck` ✅ (app + extension)
- `npm run lint` (`eslint .`) ✅
- `npm run test:coverage` ✅ — **98.95%** statements, gate is 85%; new pure logic (`export.ts`,
  `delete-confirm.ts`) and the updated route classifier are covered.
- `npm run build` ✅ — `/settings` and `/privacy` routes registered.
- **No migration** applied or needed.

## Operator actions (outside the repo)

- Fill the `[CONTROLLER]` / `[CONTACT EMAIL]` / `[HOSTING PROVIDER]` placeholders in the `privacy`
  catalog (both `en.json` and `pl.json`).
- Have the privacy policy **reviewed by someone qualified** before public launch.
- Confirm `SUPABASE_SERVICE_ROLE_KEY` is present in the server environment (already required for
  Phase 23).
