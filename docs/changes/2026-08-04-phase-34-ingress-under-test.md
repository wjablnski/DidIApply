# Phase 34 — The Ingress Under Test

**Spec:** [32 — The Ingress Under Test](../specs/32-ingress-under-test.md)
**Migration:** none · **Dependency:** none, order-independent

## Why

`/api/parse-job` is the product's only public write ingress, and five specs' rules meet inside it —
the IP-before-auth limiter (Spec 09), the observability recorder (Spec 20), the duplicate scanner
(Spec 18), the extension-version field (Spec 21), and the ghost heuristics themselves (Spec 02). Yet
[`e2e/parse-job.spec.ts`](../../e2e/parse-job.spec.ts) is 44 lines and two tests, and **both exits are
before `auth.getUser()`** — the entire authenticated pipeline was exercised by nothing. Spec 18 §8
had already recorded two assertions as "ticked-open" for exactly this reason: no test file existed
for the route, and it sat outside the coverage denominator.

## What

A colocated Vitest route-handler test —
[`src/app/api/parse-job/route.test.ts`](../../src/app/api/parse-job/route.test.ts) — exercises `POST`
directly with **injected fakes** for the Supabase client, never a real database and never a
fabricated session (Spec 22 forbids the latter). This was Option 3 of Spec 32 §3, chosen because
every assertion this phase needs is about call **order** — the IP limit before `auth.getUser()`, the
duplicate scan before the insert, the failure recorder never touching the response — and a fake
collaborator observes order better than a live database would, without buying a Postgres instance in
CI to prove it.

Eight tests cover the seven assertions in Spec 32 §2 (ext_version splits into an absent/present case
and a schema-rejection case):

1. The IP limit is consumed **before** `auth.getUser()` — a denied IP never reaches auth.
2. On an allowed request, `auth.getUser()` is reached only after the IP-limit RPC.
3. A recorded failure carries the **host only** (never the full URL) and **no `user_id`**, and leaves
   the response status code untouched.
4. `duplicate_job` (the exact-URL unique-constraint conflict) is **never** recorded as an
   observability failure — Spec 17 §4 counts it as a success.
5. A fuzzy-duplicate match lands the save — **flagged, never blocked** (Spec 18 §2).
6. A failing duplicate scan does not fail the save (the scanner is advisory, per Spec 18).
7. `ext_version` is recorded on a failure — `null` when absent, echoed when present — and is never
   trusted for anything beyond that.
8. An over-long `ext_version` is rejected at the Zod schema boundary before it is ever recorded.

`createFakeSupabaseClient` is the single fake helper, shaped by what the route actually calls
(`auth.getUser()`, `rpc()` for the two `security definer` functions, and
`from().select().eq()` / `from().insert().select().single()`) rather than by PostgREST's own surface.

`route.ts` itself needed no refactor — no logic moved out to make it testable, since the fakes made
the existing orchestration exercisable in place. The one production change is the removal of a
temporary `console.error` left over from debugging a UUID-format mismatch between the fake insert
response and `ParseJobResponse`'s `z.uuid()` validation during development of this test.

Spec 18 §8 gained a dated amendment naming exactly which new test closes each of its two previously
open assertions, and its §9 Definition of Done was updated from "ticked-open" to done. Spec 32's own
§6 Definition of Done is now fully checked.

## What remains uncovered, on purpose

Per Spec 32 §5: the real `uniq_jobs_user_url` unique-constraint rejection and RLS scope (exercised by
the database itself, not this test); a live rate-limit window rolling over in Postgres (the RPC is
atomic and already unit-covered; this phase needed the ordering assertion, not the window math); and
the extension → app round trip with a real session, which Spec 22 rules out by design.

## Verification

- typecheck ✅ (web + extension)
- lint ✅ (0 errors; 5 warnings, all intentional `@typescript-eslint/no-unused-vars` on
  underscore-prefixed fake-client parameters)
- test:coverage ✅ (89 files, 1329 tests, 98.95% statements / 95.13% branches / 98.88% functions /
  99.49% lines)
- build ✅
- no migration, nothing to do outside the repo
