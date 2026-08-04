# Spec 32 — The Ingress Under Test

- **Status:** 🟢 Approved — implementation is Phase 34 (order-independent within Tier 8)
- **Phase:** 34 (Tier 8, item 8.10)
- **Backlog items:** [8.10](../backlog.md#tier-8--the-things-no-spec-was-ever-written-for)
- **Depends on:** [Spec 02](02-api-parse-job.md) (the route), [Spec 05](05-testing-strategy.md) (what is tested and what is excluded)
- **Related:** [Spec 09](09-abuse-protection.md), [Spec 17](17-capture-retry-queue.md), [Spec 18 §8](18-duplicate-detection.md) (**the two assertions left open in writing — this closes them**), [Spec 20](20-observability.md), [Spec 21](21-extension-versioning.md), [Spec 22](22-closing-the-gate.md) (the harness rules this must obey)

---

## 1. Goal

`/api/parse-job` is the product's only public write ingress, and five specs' rules meet inside it. Two
of them are tested there.

> [`e2e/parse-job.spec.ts`](../../e2e/parse-job.spec.ts) is 44 lines and two tests: a malformed body
> gets `400 invalid_request`, and a well-formed unauthenticated request gets `401 unauthenticated`. Both
> exits are **before** `auth.getUser()`. **Nothing exercises the authenticated pipeline** — not the
> per-user limit, not the duplicate scan, not the failure recorder, not the insert.

Every module the route calls is unit-tested and at ~99% coverage. The gap is not the modules; it is the
**wiring and the ordering between them**, and [Spec 18 §8](18-duplicate-detection.md) already recorded
two assertions as *ticked-open* because "they have nowhere to live until `/api/parse-job` gets an
integration test".

| Item | Deliverable |
| --- | --- |
| 8.10 | `e2e/parse-job.spec.ts` **extended** with authenticated route-level assertions, closing Spec 18 §8 |

---

## 2. The one decision this spec hangs off: **test the route, not the modules again**

The temptation with a new integration test file is to re-assert what the pure modules already prove —
that `dice` scores this pair at 0.80, that a host is reduced from a URL. That produces a slow, brittle
copy of a fast test suite and covers nothing new.

The assertions worth writing are the ones a unit test **structurally cannot see**, because they are
about order, side effects and what does *not* happen:

| Assertion | The spec it protects | Why a unit test cannot see it |
| --- | --- | --- |
| The **IP** limit is consumed **before** `auth.getUser()` | [Spec 09](09-abuse-protection.md) | Ordering between two collaborators inside the handler |
| A recorded failure carries **host, not the full URL**, and **no `user_id`** | [Spec 20 §2](20-observability.md) | The recorder is pure and tested; that the *route* passes it the right thing is wiring |
| Recording a failure **does not change the status code** | [Spec 20](20-observability.md) | A side effect's non-effect on the response |
| **`duplicate_job` is not recorded as a failure** | [Spec 17 §4](17-capture-retry-queue.md) + [Spec 20](20-observability.md) | An exclusion inside a `catch`, invisible from either module |
| A **fuzzy duplicate does not block the insert** — the row lands, flagged | [Spec 18 §2](18-duplicate-detection.md) | The whole rule is about the interaction of two collaborators |
| A **failing duplicate scan does not fail the save** | [Spec 18](18-duplicate-detection.md) | Same |
| `ext_version` is **recorded and never trusted** — absent, present, and over-long | [Spec 21](21-extension-versioning.md) | Back-compatibility across the boundary |

That table is the spec. It is deliberately short: seven assertions about seams, not a second test suite.

---

## 3. The load-bearing problem: the suite has no session

This is written down first because it determines whether the phase is a day or a week.

The Playwright suite has **no authenticated session**, and [Spec 22](22-closing-the-gate.md) made that a
rule rather than a limitation: the extension project's Apply-click test asserts a **`401`** and the spec
says the save *"is expected to fail and no test may make it succeed"* — the harness never fabricates a
session. Fabricating one for this phase would break that rule everywhere it is currently load-bearing.

So an authenticated ingress test needs a **real account**, and the options are:

1. **A seeded test account in a Supabase project the suite can reach**, signed in through the real login
   form in a `beforeAll`, reusing the storage state. Honest — it exercises the real auth path, the real
   RLS, the real trigger — and it makes the suite require credentials, which means CI secrets and a
   database whose rows the suite creates and must clean up.
2. **A local Supabase instance** (`supabase start`) for the e2e job. No shared state, no secrets, full
   control of the data — at the cost of a container in CI and a migration run per job.
3. **A Vitest route-handler test** that imports the handler and injects fakes for the Supabase client,
   the limiter store and the recorder. No credentials, runs in the existing gate, and still sees the
   ordering and the side effects — because ordering is observable from the fakes' call sequence.

**Option 3 is the recommendation, and options 1–2 are recorded rather than dismissed.** The assertions
in §2 are all about *how the handler calls its collaborators*, and a fake collaborator is a better
observer of a call order than a live one. The route's real database behaviour — RLS scoping, the unique
constraint, the trigger — is already exercised by the application in production and by the pure modules
in unit tests; buying a live database in CI to re-observe `uniq_jobs_user_url` is a large amount of
infrastructure for one assertion.

Consequences, stated plainly so this does not read as free:

- The test lives under `src/app/api/parse-job/` as a colocated Vitest file, not in `e2e/` — which means
  **the file this phase extends is `e2e/parse-job.spec.ts` for the two pre-auth cases only**, and the
  authenticated cases arrive beside the handler. The item's title says "the ingress under test", not "a
  new e2e file".
- `route.ts` is currently thin by design (Spec 02) and must **stay** thin: if making it testable
  requires moving logic out of it, that logic belongs in `features/**` anyway (§8.3's "thin pages, fat
  features" is what keeps it testable) — and that refactor is in scope.
- A fake Supabase client is a maintenance surface. It is confined to one test helper, shaped by the
  handler's actual usage (a `from().select()`/`insert()` chain), and it must not grow into a
  re-implementation of PostgREST. If an assertion needs more than that helper honestly provides, it goes
  in the §5 list of what is not covered rather than being faked into existence.

---

## 4. What the tests must not do

- **Not re-test the pure modules.** Duplicate scoring, host reduction, ghost heuristics and windowing all
  have their own tests, and Spec 05's exclusion list stands.
- **Not assert an exact ghost score.** The score is a heuristic that Phases 6, 19 and 21 all changed; an
  ingress test that pins its value fails on every legitimate tuning and teaches the next person to
  re-baseline instead of read.
- **Not fabricate a session** anywhere the harness rule applies (§3).
- **Not lower the coverage bar** to accommodate a fake. The gate is ≥85% and the repo is at ~99%.

---

## 5. What remains uncovered, on purpose

- The **real** `uniq_jobs_user_url` rejection and the RLS scope: exercised by the database, not by this
  test. Named here so the next reader knows it is a decision and knows which option (§3.1/§3.2) buys it.
- A **live rate-limit window** rolling over in Postgres: the RPC is atomic and unit-covered; the
  ordering assertion is what this phase needs.
- The extension → app round trip **with a session**, which Spec 22 rules out by design.

---

## 6. Definition of done

- [x] Every assertion in §2's table exists and passes.
- [x] [Spec 18 §8](18-duplicate-detection.md)'s two open assertions are **ticked shut**, and §9 of that
      spec is updated from "ticked-open" to done.
- [x] `e2e/parse-job.spec.ts` keeps its two pre-auth tests; the authenticated cases are colocated Vitest
      beside the handler.
- [x] Any logic moved out of `route.ts` to make it testable lands in `features/**`, with the handler
      still thin. Nothing needed to move — the fake collaborators made the existing orchestration
      testable in place.
- [x] The fake Supabase helper lives in **one** place and is shaped by real usage, not by PostgREST.
- [x] §5's uncovered list is accurate.
- [x] Gate green: typecheck · lint · `test:coverage` ≥85% · build.
