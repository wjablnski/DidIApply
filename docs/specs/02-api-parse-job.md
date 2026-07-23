# Spec 02 — Parse-Job API (`/api/parse-job`)

- **Status:** 🟡 Revised draft — **deterministic** extraction (schema.org JSON-LD + per-site adapters), **no LLM**. Supersedes the Phase-3 LLM strategy; **implementation pending**. History: [Phase 3 (LLM) change log](../changes/2026-07-09-parse-job-api.md) · [this revision](../changes/2026-07-09-parse-strategy-deterministic.md)
- **Owner:** Backend + Extension
- **Depends on:** [01 — Database Schema](01-database-schema.md)
- **Consumed by:** [03 — Extension Architecture](03-extension-architecture.md)

---

## 1. Goal

Turn a captured job page into a **clean, structured, ghost-scored** `Job` record **without any LLM**.
Extraction is **deterministic and tiered**, and runs **client-side in the extension** (it has the live,
rendered DOM — the only place JSON-LD scripts and adapter selectors are available):

1. **Tier 1 — schema.org `JobPosting` JSON-LD.** Most major boards embed this structured-data block
   for Google Jobs indexing; it is a machine-readable, standardized object — effectively a free,
   exact "API" on the page.
2. **Tier 2 — per-site adapters.** A small registry of CSS-selector maps keyed by hostname, for
   boards that ship no (or incomplete) JSON-LD.
3. **No Tier 3.** An optional LLM fallback *may* return later (gated, off by default) — explicitly
   **out of scope** for this revision.

The extension sends the **already-extracted structured draft** to `/api/parse-job`. The route no
longer parses content; it **validates (Zod) → scores (deterministic heuristics) → persists (RLS)**
and returns the payload.

> **Why no LLM.** The LLM bought generality (parse *any* unknown page) at real cost: per-save money,
> latency, and a hard external dependency that fails **every** save during an OpenAI quota/outage
> event. For a finite, known set of target boards, deterministic extraction is cheaper, instant,
> private, offline-capable, reproducible, and fully unit-testable. Rationale + trade-offs:
> [change log](../changes/2026-07-09-parse-strategy-deterministic.md).

> **Security invariant.** **No third-party parsing service and no API keys are involved in parsing at
> all.** The server remains the trust boundary for auth / RLS / persistence; the extension holds no
> secrets and only the structured fields (never the raw page body) leave the browser.

---

## 2. Endpoint

```
POST /api/parse-job
Content-Type: application/json
Authorization: (via Supabase auth cookie/session — see §3)
```

### Behavior modes
- **`persist: true` (default):** validate → score → insert into `public.jobs` → return saved row.
- **`persist: false`:** validate → score → return payload **without** saving (used for the in-page
  ghost preview before the user decides to save).

---

## 3. Authentication

- The route uses the **Supabase server client** bound to the caller's session (auth cookie forwarded
  by the extension's fetch with `credentials: 'include'`, or the dashboard's SSR session).
- All DB writes go through this **user-scoped** client so **RLS applies** — the route does **not** use
  the service-role key for job inserts.
- Unauthenticated requests → `401`. The extension must prompt the user to sign in on the dashboard first.

---

## 4. Contracts (Zod)

All schemas live in `src/types/` and are imported by **both** the route and the extension (single
source of truth — the extension produces `ExtractedJobDraft`, the server consumes it).

### 4.1 `ExtractedJobDraft` — produced client-side by the extractor

```ts
export const ExtractedJobDraft = z.object({
  title: z.string().min(1),
  company: z.string().min(1),
  salary_min: z.number().nonnegative().nullable(),
  salary_max: z.number().nonnegative().nullable(),
  currency: z.string().length(3).nullable(),       // ISO 4217, e.g. PLN/EUR/USD
  work_mode: WorkMode.nullable(),
  contract_type: ContractType.nullable(),
  description: z.string().nullable(),
  url: z.string().url(),
  postedAt: z.string().datetime().nullable(),      // JSON-LD `datePosted` (real date!)
  validThrough: z.string().datetime().nullable(),  // JSON-LD `validThrough` (real expiry!)
});
```

- **`title` + `company` are mandatory.** If neither tier can fill both, the extension does **not**
  offer to save (and a request that slips through is rejected `422`).
- Everything else is `nullable` — a partial draft is still useful and honest (no invented salaries).

### 4.2 Request — `ParseJobRequest`

```ts
export const ParseJobRequest = z.object({
  extracted: ExtractedJobDraft,
  extractor: z.enum(['json-ld', 'adapter']),   // which tier produced the draft (observability)
  completeness: z.number().min(0).max(1),      // deterministic field-coverage (replaces LLM confidence)
  sourceUrl: z.string().url(),
  pageTitle: z.string().max(500).optional(),
  capturedAt: z.string().datetime(),
  // Extra hints the content script scraped for the heuristics (not always in JSON-LD).
  signals: z.object({
    postedDateText: z.string().optional(),     // e.g. "Posted 45 days ago"
    applicantCountText: z.string().optional(), // e.g. "Over 200 applicants"
    repostHint: z.boolean().optional(),
  }).partial().optional(),
  persist: z.boolean().default(true),
});
```

- **Raw page text/HTML is no longer sent.** Only structured fields leave the page → smaller payload,
  meaningful privacy improvement, and no server-side HTML parsing dependency.

### 4.3 Response — `ParseJobResponse`

```ts
export const ParseJobResponse = z.object({
  job: Job.partial({ id: true, user_id: true }), // full Job when persisted; id/user_id omitted when persist:false
  parsing: z.object({
    extractor: z.enum(['json-ld', 'adapter']),
    completeness: z.number().min(0).max(1),
    warnings: z.array(z.string()),               // e.g. "salary omitted", "adapter fallback used"
  }),
  ghost: z.object({
    score: z.number().int().min(0).max(100),
    band: z.enum(['clear', 'caution', 'high_risk']),
    reasons: z.array(GhostReason),
  }),
});
```

> Change vs Phase 3: `parsing.model` + `parsing.confidence` (LLM concepts) are replaced by
> `parsing.extractor` + `parsing.completeness` (deterministic).

### 4.4 Error envelope

```ts
{ error: { code: string; message: string; details?: unknown } }
```

| HTTP | `code` | When |
| --- | --- | --- |
| 400 | `invalid_request` | Zod validation of `ParseJobRequest` failed. |
| 401 | `unauthenticated` | No valid Supabase session. |
| 409 | `duplicate_job` | `(user_id, url)` already exists (persist mode). |
| 422 | `unparseable_content` | Draft missing required fields (no `title`/`company` extractable). |
| 429 | `rate_limited` | Per-user rate limit exceeded (see §7). |
| 500 | `internal_error` | Anything else. |

> **Removed:** `502 llm_upstream_error` — there is no upstream model to fail.

---

## 5. Deterministic Extraction (client-side, in the extension)

### 5.1 Tier 1 — `JobPosting` JSON-LD
- Collect every `<script type="application/ld+json">`; `JSON.parse` each defensively (tolerate a
  single object, an array, and a top-level `@graph`).
- Select the node whose `@type` is (or includes) `"JobPosting"`.
- Map to `ExtractedJobDraft`:
  - `title` → `title`
  - `hiringOrganization.name` (or string) → `company`
  - `baseSalary` (`MonetaryAmount` → `value` / `minValue` / `maxValue`, `currency`) → `salary_min/max`, `currency`
  - `employmentType` → `contract_type` (normalized to our enum, else `null`)
  - `jobLocationType` (`TELECOMMUTE`) / `applicantLocationRequirements` → `work_mode` (else `null`)
  - `description` → HTML-stripped `description`
  - `datePosted` → `postedAt`; `validThrough` → `validThrough`; `url`/`sameAs` → `url`
- Missing fields are `null`; a node that yields `title` + `company` is a **Tier-1 success**.

**Amendment 2026-07-23 — Tier 1 declines a field it cannot represent, rather than picking a value.**
Two mappings above are silently lossy on boards that publish more than the draft can hold, so both
now yield `null` instead of a guess:

- **`baseSalary` on a stated non-monthly period.** `MonetaryAmount` may carry a `unitText`
  (`HOUR`, `Year`, `WEEK`); `ExtractedJobDraft` has **no period column**, so writing an hourly or
  yearly figure into `salary_min` renders a number the posting never showed. A block whose period is
  *stated* and is not a month yields no salary **and no currency** — the currency travels with the
  figure, or a `PLN` code lifted off a yearly block would outrank the currency an adapter actually
  read off the page. An **unstated** period is taken as monthly, which is what every sampled Polish
  board meant by it.
- **A multi-valued `employmentType` naming several types the enum can tell apart.** Aggregators
  publish `["FULL_TIME","CONTRACTOR"]` for a posting offering a choice of contract; `contract_type`
  holds one value, and taking the first that maps records a decision the employer did not make. A
  repeated type is one type, and an entry that maps to nothing is ignored — the guard fires only on
  **two or more distinct mapped values**.

Both make the field an ordinary gap, which `mergeDrafts` then lets a Tier-2 adapter fill from what the
page renders. Neither is an exception to Tier-1 priority — see
[Spec 16 §6.1](16-site-adapters.md) for why the distinction matters and
[§6.4](16-site-adapters.md) for the only two real exceptions.

### 5.2 Tier 2 — per-site adapters
- Registry keyed by hostname → `(doc: Document) => Partial<ExtractedJobDraft>`. Runs **only** when
  Tier 1 is absent or fails the `title`+`company` gate.
- **Initial adapters:** `justjoin.it`, `pracuj.pl` (target boards with weak/no JSON-LD).
  LinkedIn / Indeed / Glassdoor generally satisfy Tier 1. *(Superseded by
  [Spec 16](16-site-adapters.md): **every** board gets an adapter, including ones whose JSON-LD is
  good — the rendered title is the only veto against a stale block after an SPA navigation. Indeed's
  landed 2026-07-23 and is a gap-filler by design.)*
- Each adapter is a **pure function** unit-tested against **saved HTML fixtures** (Spec 05, 85% gate).
  Adapters are the only site-coupled code; when a board changes its markup, only its adapter (and its
  fixture) changes — the pipeline and contract stay put.
- **Adapters extract employment facts, not just identity.** Each adapter also maps **contract type**
  (`contract` ≡ B2B), **seniority** (Spec 01, migration 0003) and **work mode** via the shared pl/en
  text mappers in `extractors/dom.ts` — justjoin.it from its top-card chips (leaf elements matched by
  whole text; its JSON-LD `employmentType` is unreliable — a B2B posting shipped `FULL_TIME`),
  LinkedIn from the open card's own text + explicit level pills (never from sibling result cards;
  seniority may also come from the posting's own title), pracuj.pl from the benefit list
  (`sections-benefit-*`).

### 5.3 Completeness score
- Deterministic: a weighted fraction of the core field set that got filled (`title`/`company`
  required; `salary`, `work_mode`, `contract_type`, `description`, `postedAt` optional-weighted).
- Replaces the LLM `confidence`. It is **informational** (surfaced in the dashboard / warnings), not a
  gate beyond the hard `title`+`company` requirement.

### 5.4 Ghostbuster heuristics (now fully deterministic)

Real `postedAt` / `validThrough` from JSON-LD make staleness and expiry **exact** rather than parsed
from fuzzy "posted N days ago" text. Every reason code is now a heuristic — the former LLM-only codes
become simple keyword/length checks over the extracted `description`.

**Canonical reason codes** (authoritative source for `ghost_reasons.code` in
[Spec 01 §5](01-database-schema.md#5-ghost_reasons-json-shape)):

| `code` | Signal | Source | Default weight | Severity |
| --- | --- | --- | --- | --- |
| `stale_posting` | `postedAt` > 30 days ago (fallback: `signals.postedDateText`); **escalates past 90 days** to weight 45 / high severity — a 4-month-old opening still collecting applicants is a much stronger ghost signal than a 5-week-old one | date/heuristic | 20 / 45 | medium / high |
| `expired_posting` | `validThrough` is in the past | date (JSON-LD) | 25 | high |
| `reposted_frequently` | `repostHint`, or repeated title+company in the user's history | heuristic | 25 | high |
| `high_applicant_count` | applicant count ≥ 50 — LinkedIn shows exact counts only below 100 ("98 kandydatów") and caps at "Ponad 100"/"100+" above, so a threshold of 100 was nearly unreachable | heuristic | 10 | low |
| `no_salary_disclosed` | No salary in the draft | heuristic | 8 | low |
| `vague_description` | Description very short / generic boilerplate, no concrete duties | text heuristic | 15 | medium |
| `evergreen_language` | "Always hiring", "building a pipeline" phrases | text heuristic | 20 | high |
| `data_harvest_signals` | Off-platform redirect / excessive PII asks in the description | text heuristic | 22 | high |
| `mismatched_company` | `company` vs `sourceUrl` domain inconsistency | heuristic | 12 | medium |

- `expired_posting` is **new** — only affordable now that we have real `validThrough` dates.
- Weights/thresholds stay in one config module (`src/features/ghostbuster/rules.ts`), tunable without
  touching the route. **Final** `ghost_score = clamp(sum(reason.weight), 0, 100)`.
- **Signal scanning and date parsing are bilingual (en + pl).** The content script's
  `detectSignals()` and the server's `parseDaysAgo()` understand Polish boards and the Polish
  LinkedIn UI — full and abbreviated units ("4 miesiące temu", "2 tyg. temu", "23 godz. temu",
  "wczoraj", "98 kandydatów", "Ponad 100 kandydatów") alongside the English forms. On list+detail
  SPAs (LinkedIn search) the scanner anchors on the applicant-count phrase — which appears only in
  the opened job's top card — and picks the posted-date phrase nearest before it, so a list card's
  date can't masquerade as the open posting's. A "Reposted"/"Ponownie opublikowano" marker sets
  `repostHint` only when it ends immediately before that chosen date phrase.
- **Bands:** `clear` = 0–29, `caution` = 30–59, `high_risk` = 60–100. The extension injects the in-page
  overlay only for `high_risk` (see [Extension spec §7](03-extension-architecture.md#7-ghostbuster-overlay)).

---

## 6. Processing Pipeline

```
[extension content script]
  scan DOM
    → Tier 1: JSON-LD JobPosting
    → (fallback) Tier 2: per-site adapter
    → ExtractedJobDraft + completeness   [no title/company ⇒ don't offer save]
  → POST /api/parse-job

[route handler — thin]
  → rate-limit check (per IP, pre-auth)   [429 + Retry-After]
  → Zod validate (ParseJobRequest)        [400 on fail]
  → resolve Supabase user session         [401 on fail]
  → rate-limit check (per user)           [429 + Retry-After]
  → require title + company               [422 unparseable_content]
  → run deterministic ghost heuristics → score/band
  → if persist: insert job (RLS)          [409 on dup]
  → return ParseJobResponse
```

- **No network call leaves the server during parsing.** All steps are pure/testable functions under
  `src/features/ghostbuster/` and `src/features/jobs/`; the route handler stays thin.

---

## 7. Rate Limiting

> **Superseded by [Spec 09 — Abuse Protection & Rate Limiting](09-abuse-protection.md)** (Phase 10).
> The in-memory token bucket described here has been **deleted**; keeping a second, weaker limiter
> around is how the wrong one gets wired up later.

The route now enforces two durable, Postgres-backed fixed-window policies — `parse_job_ip` (60/min,
**before** `auth.getUser()`) and `parse_job_user` (30/min) — and answers `429` with `Retry-After`.
See Spec 09 §5–6 for the limits and the response shape.

- Payload caps are trivial now (the structured draft is tiny; no raw body).
- Optional short-TTL dedup cache on `(user_id, sourceUrl)` to collapse re-scans.

---

## 8. Observability

- Log (server-side, no PII beyond user id): `extractor` tier, `completeness`, final ghost band, error
  codes, latency. No posting bodies at info level. (No token/model metrics — there is no model.)

---

## 9. Acceptance Criteria

- [ ] `ExtractedJobDraft`, `ParseJobRequest`, `ParseJobResponse` Zod schemas live in `src/types/` and
      are shared by the route and the extension.
- [ ] The extension extracts **client-side**: Tier 1 JSON-LD, then Tier 2 adapter; `title`+`company`
      required before "Save" is offered.
- [ ] **No OpenAI dependency remains anywhere** — npm package, `src/lib/openai.ts`, `extraction.ts`,
      `getOpenAIApiKey`/`OPENAI_MODEL`, and the `llm_upstream_error` code are all gone.
- [ ] Unauthenticated call → `401`; job insert respects RLS.
- [ ] Ghost score is reproducible for identical input given fixed rules + deterministic heuristics.
- [ ] `persist: false` returns a payload without writing to the DB.
- [ ] Duplicate save returns `409`, not a second row.
- [ ] The JSON-LD mapper and every adapter are **pure and unit-tested against HTML fixtures** under the
      ≥85% gate.

---

## 10. Implementation Plan (when this revision is approved)

> Documented here so the code change is a straight execution of an approved spec (SDD).

**Remove:** `src/lib/openai.ts`; the LLM half of `src/features/jobs/extraction.ts`; `getOpenAIApiKey`
+ `OPENAI_MODEL` from `src/lib/env.ts`; the `openai` npm dependency; the `llm_upstream_error` code.

**Add (extension):** `extension/src/content/extractors/` — `jsonLd.ts`, `adapters/{justjoinit.ts,
pracujpl.ts,index.ts}`, and an `index.ts` orchestrator (`extract(doc) → { draft, extractor,
completeness }`). Content script sends the draft instead of `rawText`.

**Add (shared/server):** `ExtractedJobDraft` type; a `completeness` util; heuristics gain the date
checks (`stale_posting` via `postedAt`, `expired_posting` via `validThrough`) and the text checks that
replace the former LLM codes.

**Companion:** [Spec 03](03-extension-architecture.md) gains a short section — the content script now
emits a structured `ExtractedJobDraft`, not raw page text — updated alongside the implementation (and
after the Phase-5 extension PR merges, to avoid a mid-flight clash).
