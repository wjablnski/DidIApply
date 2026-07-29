# Spec 20 — Observability (Parse Failures & Fail-open Events)

- **Status:** 🟢 Approved — implementation may begin
- **Phase:** 23 (Tier 4, item 4.2)
- **Backlog item:** [4.2](../backlog.md#tier-4--things-a-real-saas-cannot-skip)
- **Depends on:** [Spec 02](02-api-parse-job.md) (the ingress that fails), [Spec 09](09-abuse-protection.md) (the limiter that fails open), [Spec 01](01-database-schema.md) (the RLS-locked-table + security-definer idiom, from `rate_limit_hits`)
- **Related:** [Spec 21](21-extension-versioning.md) — the extension version is what lets a failure row tell *broken adapter* from *stale client*; [Spec 16 §7](16-site-adapters.md) — every adapter added raises this item's value

---

## 1. Goal

Two failures in this codebase are, by design, **correct and completely invisible.**

- The rate limiter **fails open**: [`rate-limit.ts`](../../src/features/security/rate-limit.ts)
  catches a store outage and returns `console.warn(...)` + "allow". That is the right call — a limiter
  that locks users out of their own board when *its own* store hiccups is worse than one that lets a
  burst through — but `console.warn` in a serverless function is a line in a log nobody reads. The
  limiter can be down for a day and the only symptom is a bill.
- A **parse failure** — `/api/parse-job` returning `unparseable_content` or `internal_error` — is the
  single best early signal that **a job board redesigned its markup and an adapter just broke.** Today
  it is returned to one extension, surfaced to one user as "couldn't read this page", and forgotten.
  Phase 19 shipped eight adapters; [Spec 16 §9](16-site-adapters.md) says every one of them will rot
  when its board changes, and [Spec 16 §7](16-site-adapters.md) flagged that **nothing reads
  `completeness`** even though it is sent on every request. Adapters rot silently and we find out from
  a user complaint weeks later, if at all.

This spec makes both **visible** — not with a vendor, but with one in-repo `parse_failures` table and
a small operator-only dashboard. It is the honest minimum: a durable, queryable record of *what is
breaking, on which board, how often, and starting when.*

---

## 2. What we record — and, more importantly, what we refuse to

A failure log is a liability if it becomes a second copy of the data. The governing rule: **record
diagnostics, never content, never identity beyond what a support conversation needs.**

Recorded per parse failure:

| Field | Example | Why it is safe / why it is here |
| --- | --- | --- |
| `at` | `2026-07-27T…` | when — the axis every "did it start breaking" question needs |
| `code` | `unparseable_content` | which failure class (the `API_ERROR_CODES` value) |
| `board_host` | `nofluffjobs.com` | **host only**, parsed from `sourceUrl` — tells you *which adapter*; a full URL would carry the posting identity |
| `extractor` | `adapter:nofluffjobs` \| `jsonld` \| `none` | which path produced (or failed to produce) the draft |
| `completeness` | `0.4` | the field the ingress already computes and nothing reads — a drop across a board is the adapter-broke fingerprint |
| `ext_version` | `1.2.0` \| `null` | from Spec 21's ingress field; `null` = a build too old to send it. This is the line between *broken adapter* and *stale client* |

**Refused, on purpose:**

- **No posting content** — not the title, not the description, not the salary. The failure is "we
  couldn't read this board", not "here is what was on the page".
- **No full URL** — the host is the diagnostic; the path is the posting the user was looking at.
  `sourceUrl` is reduced to its host **before** anything is stored, in the pure recorder, so a full
  URL cannot leak through a code path that forgot to trim it.
- **No `user_id`.** The table answers *"is a board broken?"*, which is not a per-user question, and
  omitting it means [Spec 19](19-data-rights.md)'s erasure has nothing to reach here (Spec 19 §4.4
  depends on this being true). If per-user support ever genuinely needs it, that is a deliberate
  amendment with an erasure consequence, not a field someone adds because it was easy.

The fail-open event records even less: `at`, `code: 'rate_limit_store_unavailable'`, and the limiter
`policy` name (`board_host` etc. are `null`). It is the same table with a distinct `code`, so "how
healthy is the platform" is one query, not two.

---

## 3. The table (migration `0011_parse_failures.sql`)

Same shape as [`rate_limit_hits`](../../supabase/migrations/0004_rate_limits.sql): **RLS-locked with
no policies**, written **only** through a `security definer` RPC. Operator reads go through the
service-role client (§6), never the anon/authenticated one — a user must not be able to read the
failure stream, their own or anyone's.

```sql
-- 0011: observability — parse failures + fail-open events (Spec 20).
-- RLS-locked with NO policies (like rate_limit_hits): neither anon nor
-- authenticated can read or write it. The only writer is the security-definer
-- RPC below; the only reader is the service-role client behind the operator gate.

create table if not exists public.parse_failures (
  id            uuid        primary key default gen_random_uuid(),
  at            timestamptz not null default now(),
  code          text        not null,
  board_host    text,          -- host only, never a full URL (Spec 20 §2)
  extractor     text,
  completeness  real,          -- CHECK 0..1
  ext_version   text,          -- Spec 21 ingress field; null = build too old to send it
  constraint parse_failures_completeness_range
    check (completeness is null or (completeness >= 0 and completeness <= 1))
);

create index if not exists parse_failures_at_idx        on public.parse_failures (at desc);
create index if not exists parse_failures_board_at_idx  on public.parse_failures (board_host, at desc);

alter table public.parse_failures enable row level security;
-- Intentionally no policies: RLS with none denies all direct access.

create or replace function public.record_parse_failure(
  p_code         text,
  p_board_host   text default null,
  p_extractor    text default null,
  p_completeness real default null,
  p_ext_version  text default null
) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.parse_failures (code, board_host, extractor, completeness, ext_version)
  values (p_code, p_board_host, p_extractor, p_completeness, p_ext_version);

  -- Opportunistic retention sweep (~1% of calls), same idiom as rate_limit_hit:
  -- 90 days is plenty to spot a board redesign; older rows answer nothing.
  if random() < 0.01 then
    delete from public.parse_failures where at < now() - interval '90 days';
  end if;
end;
$$;

grant execute on function public.record_parse_failure(text, text, text, real, text)
  to anon, authenticated;
```

The RPC is granted to both roles because the ingress may fail **before** `auth.getUser()` (an
`invalid_request` on a malformed body arrives unauthenticated), and a failure that happens pre-auth is
exactly one worth recording. The table stays unreadable regardless — the grant is on the writer, not
the table.

---

## 4. Recording is best-effort and must never change the response

This is the load-bearing rule, and it is the same one Phase 21's duplicate scan learned: **an
advisory record that can take down the write path is worse than no record.**

- The recorder is called **after** the route has decided its response, and its result is **ignored**.
  A failed `record_parse_failure` (store down, network blip) is swallowed — the user still gets their
  `422`/`400`/`500`, unchanged, at the same latency. Observability that adds a failure mode to the
  thing it observes is a net loss.
- The `sourceUrl → host` reduction and the field selection live in a **pure** recorder
  `src/features/observability/lib/record.ts` (build the RPC arguments from the request + the error;
  no I/O), so the trimming and the PII discipline of §2 are unit-tested. The thin wrapper that calls
  the RPC and swallows its error is glue, outside the gate.
- It records **failures only**, not successes. A success table would be a full analytics pipeline and
  a far larger data-retention question; the question here is "what is breaking", and a `201` is not
  breaking. (If capture *volume* is ever wanted, that is a separate, opt-in decision.)

The limiter's fail-open path in `rate-limit.ts` keeps its `console.warn` (a local dev still wants it)
**and** additionally fires the same best-effort recorder with `code: 'rate_limit_store_unavailable'`.
The `console.warn` was never the problem; its *invisibility in production* was.

---

## 5. Wiring it into the ingress

[`/api/parse-job/route.ts`](../../src/app/api/parse-job/route.ts) already has the three failure exits
this spec cares about — the Zod reject (`invalid_request`), the missing-title/company reject
(`unparseable_content`), and the catch-all (`internal_error`). Each gains **one line**: call the
best-effort recorder with the pure-built arguments, then return the response it was already going to
return. No exit changes its status, its body, or its order.

`duplicate_job` is **not** recorded — it is not a failure ([Spec 17 §4](17-capture-retry-queue.md)
treats it as success), and a healthy board produces it constantly.

---

## 6. The operator dashboard

A single operator-only route, **`/admin/observability`**, that answers the three questions the raw
table exists for:

1. **Which boards are failing, and how much** — failure count by `board_host` over a window, so a
   spike on one host jumps out. This is the adapter-broke alarm.
2. **The failure timeline** — counts per day by `code`, so "it started on the 3rd" is one glance.
3. **Platform health** — the `rate_limit_store_unavailable` count, so the fail-open is no longer a
   silent line in a log.

**Gating — stricter than auth, and it must be.** The middleware only knows *signed in vs not*; "is
this the operator" is a second gate that lives in the route.

> **Amendment (Phase 23, implemented).** The gate is **role-based access control**, not the
> `ADMIN_EMAILS` env allowlist this section originally specified. The allowlist was safe as written
> (the email came from the server-verified `getUser()`, the var was server-only, it failed closed, and
> non-operators got a 404), but it coupled authorization to a **mutable identity** (email) and to
> **deploy-time config** (a var change + redeploy to grant access). RBAC makes a role a piece of
> **data**, checked in the database against the verified JWT. The rest of the gate — 404 not 403,
> service-role read, neutral dashboard — is unchanged.

- `/admin` is added to `PROTECTED_PREFIXES` (must be signed in — the cheap gate the middleware can do).
- Migration `0012_user_roles.sql` adds an `app_role` enum (`'operator'`), a **`user_roles`** table
  (`user_id` → `auth.users`, `role`, `granted_at`, PK `(user_id, role)`), and a `has_role(app_role)`
  `security definer` function. The table is **RLS-locked with a read-your-own policy and no write
  policy** (the `rate_limit_hits` posture): a user can see their own roles but **cannot grant one** —
  a role is assigned out-of-band (a SQL `insert`), never self-serve.
- The route reads the operator flag with `supabase.rpc('has_role', { p_role: 'operator' })` on the
  **user-scoped** client, so the JWT the function sees is the caller's own and `has_role` can only
  ever report on `auth.uid()`. A signed-in **non**-operator (missing grant, `null`, or an RPC error —
  all treated as "not an operator", so it **fails closed**) gets `notFound()` — a **404, not a
  403** — so the route does not even confirm it exists (the same enumeration-safety posture as Spec
  12's auth flows).
- **Amendment — how an operator reaches it.** A URL nobody can find is a dashboard nobody reads, so
  the dashboard header shows a link to the route **only when the same `has_role` RPC returns `true`**
  for the signed-in user. The link is **convenience, never the gate**: the route re-runs the identical
  check server-side and still answers `notFound()` to anyone else, so hiding the link cannot be the
  thing that protects the page — and showing it to nobody else is what keeps the route unenumerable.
  Non-operators see no extra control at all, which is the same 404-shaped answer told in the UI.
- The membership judgement now lives **in the database** (`has_role`), not a pure TS function — it is
  a one-line `exists` against `user_roles` and is exercised by the migration; the RPC call and the
  `notFound()` around it are glue.

The data query uses the **service-role client** (the only reader that can see an RLS-locked table),
constructed server-side in the route, never imported anywhere that reaches the browser. It reads;
it never writes with those privileges.

The dashboard is **neutral in colour** — counts, a small bar/line per board and per day, mono
numerals per the design system. A red bar here would collide with ghost risk; a failing board is an
operational fact, not a ghost band. The one place a value earns emphasis is a spike, and emphasis is
weight/size, not the semantic trio.

---

## 7. Attribution by extension version (why Spec 21 comes first)

`ext_version` is the field that turns "this board is failing" into an **actionable** signal. Without
it, a wave of `unparseable_content` from `pracuj.pl` is ambiguous: did the board redesign (fix the
adapter, ship it) or are a cohort of users on an old build whose adapter predates a fix we already
shipped (do nothing but wait for updates)? With it, the two are a `group by ext_version` apart.

So [Spec 21](21-extension-versioning.md) — the extension version, carried on the ingress — is
sequenced **before** this phase. If Spec 20 ships first, `ext_version` is simply `null` on every row
until Spec 21 lands, and the column is already there to receive it. The dependency is one-directional
and graceful: Spec 20 does not break without Spec 21, it is merely blunter.

Because the version travels **with the queued payload** (Spec 21 §4), a capture drained by a *newer*
build than the one that captured it still attributes the failure to the build whose **adapter
extracted** the draft — which is the build the fix has to reach. That is the correct attribution, and
it falls out for free.

---

## 8. Sentry, and why it is not this spec

The backlog names the choice as "Sentry, or a `parse_failures` table plus a dashboard." This spec
picks the table, deliberately:

- **No vendor decision, no new data processor.** [Spec 15](15-follow-up-reminders.md) is *blocked* on
  exactly this kind of decision (an email vendor). Observability should not join it in the blocked
  column when the in-repo version is a table and a `select`.
- **It is the data we specifically need**, shaped the way we need it (by board, by version), not
  generic exception telemetry.
- **It adds nothing to the [Spec 19](19-data-rights.md) privacy surface** — no third party receives
  user data, because the table receives no user data (§2).

Sentry is **complementary, not excluded**: it catches the *unhandled* exception — the crash we did
not anticipate and therefore did not write a `record_parse_failure` call for — which is a different
question from "which adapter is degrading". If it is ever added, it sits alongside this table, and its
data-processor disclosure joins the privacy policy at that point. This spec makes the anticipated
failures visible; it does not claim to catch the unanticipated ones.

---

## 9. Testing (the 85% gate applies)

- `record.ts`: `sourceUrl` reduces to host (`https://x.nofluffjobs.com/job/…` → `nofluffjobs.com`);
  a malformed/absent `sourceUrl` yields `null`, never a throw; the full path never appears in the
  built arguments; `completeness`/`extractor`/`ext_version` pass through; a missing `ext_version`
  becomes `null`.
- The operator check is now a database function (`has_role`), not a pure TS module: a granted user is
  an operator, a user without the grant is not, and a `null`/error is not (fail closed). Its behaviour
  is fixed by the migration; the route's `has_role` call and the `notFound()` around it are glue.
- The recorder is best-effort by construction: a rejecting RPC does not propagate (asserted at the
  wrapper's tested seam or via the pure recorder returning arguments the wrapper is documented to
  swallow).
- Route classifier gains `/admin` (protected).

Route handler and the service-role query are glue, outside the gate — the PII trimming (`record.ts`),
which is the judgement, is not.

---

## 10. Definition of done

- [x] `0011_parse_failures.sql` — RLS-locked table + `record_parse_failure` RPC; **dry-run, then applied**
- [x] `0012_user_roles.sql` — `app_role` enum + RLS-locked `user_roles` (read-own, no-write) + `has_role` RPC; **dry-run, then applied**
- [x] `record.ts` (pure: host reduction + argument build) + colocated tests
- [x] Operator gate is the `has_role('operator')` RPC (fails closed on missing grant / null / error)
- [x] Ingress: the three failure exits each fire the best-effort recorder; response unchanged
- [x] `rate-limit.ts` fail-open additionally records `rate_limit_store_unavailable`
- [x] `/admin/observability` route, RBAC-gated (404 for non-operators), service-role read
- [x] `/admin` added to `PROTECTED_PREFIXES` (+ classifier test)
- [x] Dashboard: by-board, by-day-and-code, fail-open count; neutral colour, mono numerals, both themes
- [x] `npm run typecheck`, `npm run test:coverage` (≥85%), `npm run build` all green

**Operator actions (outside the repo):**

- [ ] Grant the operator role — a SQL `insert into public.user_roles (user_id, role) values ('<id>', 'operator')`, run against the database (SQL console / service-role), never self-serve. No redeploy.
