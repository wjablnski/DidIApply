# 2026-07-21 — Phase 10: Abuse protection & rate limiting

**Spec:** [09 — Abuse Protection & Rate Limiting](../specs/09-abuse-protection.md) (new)
**Also touched:** [02 — Parse-Job API §7](../specs/02-api-parse-job.md#7-rate-limiting) (superseded)
**Migration:** `supabase/migrations/0004_rate_limits.sql` — **applied to remote**

---

## Why

Phase 3 shipped a per-user in-memory token bucket on `/api/parse-job`. It was a real limiter and it
was not enough:

- **In-memory** ⇒ it bounded one serverless instance. Concurrent lambdas and every cold start got a
  fresh, full bucket.
- **It ran after `auth.getUser()`** ⇒ an unauthenticated flood still cost a Supabase Auth round trip
  per request.
- **`/login` and sign-up were unlimited** — which is the surface actually worth attacking:
  credential stuffing, and burning Supabase's email-send quota with repeated sign-ups.

## What shipped

**A durable, shared limiter backed by Postgres.** `rate_limit_hits` is a fixed-window counter table,
RLS-locked with **no policies**, so no client can read or write it directly. The only door is
`public.rate_limit_hit(bucket, subject, limit, window_seconds)` — a `security definer` function that
does the read-modify-write in one statement, so concurrent requests cannot interleave. Every instance
derives the same window by flooring `now()` to the window size, so they agree without coordinating.

Fixed window rather than a token bucket: one row, one upsert, no refill arithmetic inside the
transaction. The cost is the classic boundary burst (up to 2× across a window edge), which at these
limits is irrelevant — 20 sign-in attempts instead of 10 is still not a credential-stuffing run.

**Five policies** (Spec 09 §5):

| Policy | Subject | Limit | Window |
| --- | --- | --- | --- |
| `parse_job_ip` | IP | 60 | 60 s |
| `parse_job_user` | user id | 30 | 60 s |
| `auth_ip` | IP | 20 | 300 s |
| `auth_email` | sha256(email) | 5 | 900 s |
| `signup_ip` | IP | 5 | 3600 s |

The auth surface uses **two keys**, because an IP limit alone is defeated by a botnet and an email
limit alone by iterating addresses. Emails are keyed by `sha256`, never plaintext — the counter table
would otherwise become a list of every address that ever tried to sign in.

**The IP check on `/api/parse-job` now runs first**, before `auth.getUser()`. A missing
`x-forwarded-for` does **not** exempt a caller: it pools them under `ip:unknown`, because "no header ⇒
no limit" is exactly the hole an attacker would arrange.

**`429` now carries `Retry-After`** alongside the existing `rate_limited` envelope. The auth action
returns the already-translated `auth.errorRateLimited` — one message for every policy, since saying
*which* limit was hit would be an account-existence oracle.

**Fail open.** If the store is unreachable the request is allowed, and the failure is logged. A
limiter that cannot reach its store must not become an outage that locks every user out of their own
board. The trade is explicit: while Postgres is down, the limits do not apply.

## Files

- `supabase/migrations/0004_rate_limits.sql` — table, index, RLS lock, `security definer` RPC, grants.
- `src/features/security/client-ip.ts` + test — header precedence, proxy chains, IPv6, ports, junk.
- `src/features/security/policies.ts` + test — the policy table and subject keys.
- `src/features/security/rate-limit.ts` + test — `enforce` / `enforceAll`, short-circuit, fail-open.
- `src/features/security/store.ts` — the Supabase RPC adapter (the only file that touches Supabase;
  excluded from coverage as thin glue, like `lib/supabase/**`).
- `src/app/api/parse-job/route.ts` — IP check pre-auth, user check post-auth, `Retry-After`.
- `src/features/auth/actions.ts` — IP + email (+ signup IP) checks before Supabase Auth is called.
- **Deleted:** `src/features/jobs/lib/rate-limit.ts` and its test. Keeping a second, weaker limiter
  around is how the wrong one gets wired up later.

## Verified

- `npm run typecheck`, `npm run lint`, `npm run build` — clean.
- `npm run test:coverage` — 98.94% statements / 94.62% branches, above the 85% gate; the new module
  is fully covered.
- The RPC was exercised against the **remote** database: with `limit=3`, calls 1–3 returned
  `allowed: true` with a decreasing `remaining`, call 4 returned `allowed: false, retry_after: 20`.
  A direct `select` on `rate_limit_hits` with the anon key returned nothing, confirming the RLS lock.

## Not done (deliberately)

**This is abuse and cost protection, not DDoS mitigation.** A volumetric attack has to be absorbed at
the edge before it ever reaches a function — nothing running inside a Next.js handler can help, since
the request has already been paid for. Spec 09 §8 records what has to be configured in the hosting
platform (Vercel Firewall rate rules + Attack Challenge Mode on `/api/*` and `/login`; Cloudflare WAF
if it fronts the domain). That configuration lives in the platform, not in this repo.
