# Spec 09 — Abuse Protection & Rate Limiting

**Status:** 🔵 Implemented
**Phase:** 10
**Supersedes:** [Spec 02 §7](02-api-parse-job.md#7-rate-limiting) (per-user in-memory bucket only)

---

## 1. Goal & honest scope boundary

Protect the app against **abuse, credential stuffing and runaway cost**. Three things are in scope:

1. A **durable, shared** limiter — one that survives a cold start and is shared by every serverless
   instance.
2. Limiting **by IP, before authentication**, so an unauthenticated flood is rejected without paying
   for a Supabase Auth round trip.
3. Covering the **auth surface** (sign-in / sign-up), which is the one actually worth attacking:
   credential stuffing, and burning Supabase's email-send quota via repeated sign-ups.

**Not in scope: DDoS mitigation.** A volumetric attack has to be absorbed at the edge before it ever
reaches app code — see §8. Anything that runs inside a Next.js handler has already cost you the
request. This spec buys protection against *abuse and cost*, not against *traffic*.

---

## 2. Where the current implementation falls short

`src/features/jobs/lib/rate-limit.ts` (Phase 3) is a per-user token bucket wired into
`/api/parse-job`. It is a real limiter, and it is not enough:

| Gap | Consequence |
| --- | --- |
| **In-memory** | Bounds one instance. Concurrent lambdas and every cold start get a fresh full bucket. |
| **Runs after `auth.getUser()`** | An unauthenticated flood still costs a Supabase Auth round trip per request. |
| **Keyed by user only** | Nothing to key on before sign-in, so the auth surface is unprotected. |
| **`/login` + sign-up unlimited** | Credential stuffing, and Supabase's email quota, are wide open. |
| **No `Retry-After`** | A well-behaved client cannot learn when to come back. |

---

## 3. Store: Postgres, not a new vendor

**Decision: a Supabase table + an atomic `security definer` RPC.** Rejected alternatives:

- **Upstash / Redis** — the better limiter on paper (sub-ms, TTL eviction, no vacuum pressure), but it
  adds a vendor, a secret to hold, and a second failure mode. At this app's write volume the cost of
  Postgres is one indexed upsert.
- **Keep it in memory** — the gap this phase exists to close.

The counter table is **RLS-locked with no policies**, so no client — anon or authenticated — can read
or write it directly. The only door is `public.rate_limit_hit(...)`, which is `security definer` and
does the read-modify-write in a single statement, so concurrent requests cannot interleave.

### 3.1 Schema (migration `0004_rate_limits.sql`)

```sql
create table public.rate_limit_hits (
  bucket       text        not null,   -- policy name, e.g. 'parse_job_ip'
  subject      text        not null,   -- 'ip:1.2.3.4' | 'user:<uuid>' | 'email:<sha256>'
  window_start timestamptz not null,
  hits         integer     not null default 0,
  primary key (bucket, subject, window_start)
);
```

**Fixed window**, not a token bucket: a window is one row and one upsert, whereas a bucket needs the
stored timestamp *and* the fractional token count, and the refill arithmetic then has to happen inside
the transaction. The cost of a fixed window is the classic boundary burst (up to 2× the limit across
a window edge). At these limits that is irrelevant — a burst of 20 sign-in attempts instead of 10 is
still not a credential-stuffing run.

### 3.2 The RPC contract

```sql
public.rate_limit_hit(p_bucket text, p_subject text, p_limit int, p_window_seconds int)
  returns table (allowed boolean, remaining int, retry_after int)
```

- Derives `window_start` by flooring `now()` to the window size, so all instances agree on the window
  without coordinating.
- Increments first, decides after: `allowed = hits <= p_limit`.
- `retry_after` = whole seconds until the current window ends (≥ 1), `0` when allowed.
- Opportunistically deletes rows from finished windows (~1% of calls) so the table stays bounded
  without a cron job.

### 3.3 Failure policy: **fail open**

If the RPC errors or times out, the request is **allowed**. A limiter that cannot reach its store must
not become an outage that locks every user out of their own board. The trade is explicit: a Postgres
outage is also a window in which the limits do not apply. Errors are logged (`console.warn`) so the
condition is visible rather than silent.

---

## 4. Identifying the caller

`clientIpFrom(headers)` reads, in order: `x-forwarded-for` (first entry — the client; the rest are
proxies), then `x-real-ip`, then `cf-connecting-ip`. Returns `null` when none is present or the value
is not a plausible IP.

**A null IP does not skip the limit.** It falls back to the shared subject `ip:unknown`, so a caller
who strips the header is pooled with every other anonymous caller rather than exempted — the failure
mode of "no header ⇒ no limit" is exactly what an attacker would arrange.

`x-forwarded-for` is trivially spoofable in general; on Vercel and Cloudflare the edge **overwrites**
it, so the leftmost entry is trustworthy in the deployed environment. Locally it is not, and that is
acceptable.

Emails are keyed as `email:<sha256(lowercased)>` — never in plaintext. The counter table would
otherwise become a list of every address that ever tried to sign in.

---

## 5. Policies

| Policy | Subject | Limit | Window | Guards |
| --- | --- | --- | --- | --- |
| `parse_job_ip` | IP | 60 | 60 s | Unauthenticated flood, **before** `auth.getUser()`. |
| `parse_job_user` | user id | 30 | 60 s | DB writes / duplicate scans per account. |
| `auth_ip` | IP | 20 | 300 s | Credential stuffing from one source. |
| `auth_email` | sha256(email) | 5 | 900 s | Password spraying at one account; distributed sources. |
| `signup_ip` | IP | 5 | 3600 s | Supabase's email-send quota. |

Rationale for the two-key auth pattern: an IP limit alone is defeated by a botnet, and an email limit
alone is defeated by iterating addresses. Together they cover both shapes.

`parse_job_user` (30/min) is deliberately looser than the old 10/min: the extension auto-captures on
Apply, and a user with several tabs open was hitting the old ceiling during normal use. The IP limit
is the one carrying the abuse case.

---

## 6. Responses

**`/api/parse-job`** keeps the existing envelope and adds the standard header:

```http
HTTP/1.1 429 Too Many Requests
Retry-After: 43

{ "error": { "code": "rate_limited", "message": "Too many requests. Try again in 43 s." } }
```

**Auth server action** returns the ordinary `AuthActionState.error`, translated through the existing
`auth.errorRateLimited` catalog key (already present — Supabase's own
`over_request_rate_limit` mapped to it). No new UI: the form already renders `state.error`.

The message never distinguishes "this email is throttled" from "this IP is throttled" — that
difference is an account-existence oracle.

---

## 7. Module layout

Per "thin pages, fat features", everything testable lives in `src/features/security/`:

```
src/features/security/
├── client-ip.ts       # pure: header → IP | null            (tested)
├── policies.ts        # pure: the table in §5, subject keys  (tested)
├── rate-limit.ts      # enforce(policy, subject, store)      (tested with a fake store)
└── store.ts           # the Supabase RPC adapter             (thin glue)
```

`rate-limit.ts` takes the store as a parameter, so the decision logic — including fail-open — is
tested without a database. `store.ts` is the only file that touches Supabase.

The Phase 3 `features/jobs/lib/rate-limit.ts` token bucket is **deleted**: keeping a second,
weaker limiter around is how the wrong one gets wired up later.

---

## 8. The edge (required, and outside this repo)

App-level limits cannot absorb volume. Configure, in the hosting platform:

1. **Vercel Firewall** — enable Attack Challenge Mode; add a rate-limit rule on `/api/*` and `/login`
   (suggested: 100 req/min per IP) so the flood is dropped before a function is invoked.
2. **Cloudflare** (if fronting the domain) — a WAF rate-limiting rule on the same paths, plus Bot
   Fight Mode.
3. **Supabase Auth** — keep the built-in email/SMS rate limits at their defaults; they are the last
   line for the email quota.

Without step 1, a volumetric attack costs function invocations no matter what this spec implements.

---

## 9. Testing

- `client-ip.test.ts` — header precedence, proxy chains, junk values, IPv6, missing headers.
- `policies.test.ts` — limits/windows, subject key shapes, email hashing (never plaintext).
- `rate-limit.test.ts` — allow, deny, `retryAfter` propagation, **fail open on store error**, and that
  a denied result never reaches the guarded work.

Route and server-action wiring is thin glue over these (Spec 05 §3).
