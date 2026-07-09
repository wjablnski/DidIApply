# Spec 02 — Parse-Job API (`/api/parse-job`)

- **Status:** 🔵 Implemented (route + hybrid heuristics live — Phase 3; see [change log](../changes/2026-07-09-parse-job-api.md))
- **Owner:** Backend
- **Depends on:** [01 — Database Schema](01-database-schema.md)
- **Consumed by:** [03 — Extension Architecture](03-extension-architecture.md)

---

## 1. Goal

A single Next.js **Route Handler** that turns a raw captured job page into a **clean, structured,
ghost-scored** `Job` record. It is the *only* component allowed to call the LLM. It:

1. Accepts raw text/HTML + capture metadata from the extension (or dashboard).
2. Authenticates the request against the user's Supabase session (server-to-server).
3. Uses **LLM structured outputs** to extract normalized job fields as strict JSON.
4. Runs the **Ghostbuster** heuristic + LLM reasoning to compute `ghost_score` + `ghost_reasons`.
5. Persists the job (RLS-scoped) and returns the full structured payload.

> **Security invariant:** The extension never sees the OpenAI key and never calls OpenAI. All LLM
> traffic is server-side. See [Extension spec §Security](03-extension-architecture.md#8-security-model).

---

## 2. Endpoint

```
POST /api/parse-job
Content-Type: application/json
Authorization: (via Supabase auth cookie/session — see §3)
```

### Behavior modes
- **`persist: true` (default):** parse → score → insert into `public.jobs` → return saved row.
- **`persist: false`:** parse → score → return payload **without** saving (used for in-page ghost
  preview before the user decides to save).

---

## 3. Authentication

- The route uses the **Supabase server client** bound to the caller's session (auth cookie forwarded
  by the extension's fetch with `credentials: 'include'`, or the dashboard's SSR session).
- All DB writes go through this **user-scoped** client so **RLS applies** — the route does **not** use
  the service-role key for job inserts.
- Unauthenticated requests → `401`. The extension must prompt the user to sign in on the dashboard first.

---

## 4. Request & Response Contracts (Zod)

### 4.1 Request — `ParseJobRequest`

```ts
export const ParseJobRequest = z.object({
  // Raw captured content — at least one of rawText / rawHtml is required.
  rawText: z.string().min(1).max(50_000).optional(),
  rawHtml: z.string().max(500_000).optional(),
  // Capture context
  sourceUrl: z.string().url(),
  pageTitle: z.string().max(500).optional(),
  capturedAt: z.string().datetime(),
  // Optional signals the content script already extracted (help the heuristics).
  signals: z.object({
    postedDateText: z.string().optional(),   // e.g. "Posted 45 days ago"
    applicantCountText: z.string().optional(),// e.g. "Over 200 applicants"
    repostHint: z.boolean().optional(),
  }).partial().optional(),
  persist: z.boolean().default(true),
}).refine(v => v.rawText || v.rawHtml, { message: 'rawText or rawHtml is required' });
```

- **Payload cap:** `rawHtml` is size-limited; the content script should pre-strip scripts/styles
  (see Extension spec) to stay under the cap.

### 4.2 Response — `ParseJobResponse`

```ts
export const ParseJobResponse = z.object({
  job: Job.partial({ id: true, user_id: true }), // full Job when persisted; id/user_id omitted when persist:false
  parsing: z.object({
    model: z.string(),
    confidence: z.number().min(0).max(1), // LLM extraction confidence
    warnings: z.array(z.string()),        // e.g. "salary inferred from range text"
  }),
  ghost: z.object({
    score: z.number().int().min(0).max(100),
    band: z.enum(['clear', 'caution', 'high_risk']),
    reasons: z.array(GhostReason),
  }),
});
```

### 4.3 Error envelope

```ts
{ error: { code: string; message: string; details?: unknown } }
```

| HTTP | `code` | When |
| --- | --- | --- |
| 400 | `invalid_request` | Zod validation of request failed. |
| 401 | `unauthenticated` | No valid Supabase session. |
| 409 | `duplicate_job` | `(user_id, url)` already exists (persist mode). |
| 422 | `unparseable_content` | LLM could not extract a job with min confidence. |
| 429 | `rate_limited` | Per-user rate limit exceeded (see §7). |
| 502 | `llm_upstream_error` | OpenAI call failed after retries. |
| 500 | `internal_error` | Anything else. |

---

## 5. LLM Extraction (structured output)

- Model: an OpenAI model that supports **structured outputs / JSON schema** (server-configurable via
  `src/lib/openai.ts`). Default is set in env, not hard-coded in the route.
- The request forces a **JSON schema** that mirrors the extractable subset of `Job`
  (`title`, `company`, `salary_min/max`, `currency`, `work_mode`, `contract_type`, `description`, `url`).
- **Prompt contract:** system prompt instructs the model to (a) extract only what is present,
  (b) return `null` for unknown fields (never hallucinate salaries), (c) normalize enums to our
  vocabulary, (d) output a `confidence` and `warnings[]`.
- The route **re-validates** the LLM JSON with Zod before use. On schema mismatch → one retry, then `422`.

### 5.1 Ghostbuster heuristics

Ghost scoring is a **hybrid**: deterministic heuristics produce most of the score (auditable,
cheap), and the LLM adds a bounded "reasoning" component for signals only prose reveals. Final
`ghost_score = clamp(sum(reason.weight), 0, 100)`.

**Canonical reason codes** (the authoritative source of truth for `ghost_reasons.code` in
[Spec 01 §5](01-database-schema.md#5-ghost_reasons-json-shape)):

| `code` | Signal | Source | Default weight | Severity |
| --- | --- | --- | --- | --- |
| `stale_posting` | Posted > 30 days ago | heuristic (`signals.postedDateText`) | 20 | medium |
| `reposted_frequently` | Same title+company seen reposted repeatedly | heuristic + LLM | 25 | high |
| `high_applicant_count` | "Over N applicants" with N large | heuristic | 10 | low |
| `no_salary_disclosed` | No salary anywhere in posting | heuristic | 8 | low |
| `vague_description` | Generic boilerplate, no concrete duties | LLM | 15 | medium |
| `evergreen_language` | "Always hiring", "building a pipeline" | LLM | 20 | high |
| `data_harvest_signals` | Excessive PII asks / off-platform redirect | LLM | 22 | high |
| `mismatched_company` | Title/company/domain inconsistency | heuristic + LLM | 12 | medium |

- Weights and thresholds live in a single config module (`src/features/ghostbuster/rules.ts`) so
  they are tunable without touching the route. This table is the spec of record.
- **Bands:** `clear` = 0–29, `caution` = 30–59, `high_risk` = 60–100. The extension injects the
  in-page ghost overlay only for `high_risk` (see [Extension spec §7](03-extension-architecture.md#7-ghostbuster-overlay)).

---

## 6. Processing Pipeline

```
request
  → Zod validate (ParseJobRequest)                 [400 on fail]
  → resolve Supabase user session                  [401 on fail]
  → rate-limit check (per user)                    [429 on fail]
  → sanitize rawHtml → text (strip script/style)
  → LLM structured extraction → Zod validate       [422 on low confidence / mismatch]
  → run heuristic rules (signals + extracted text)
  → merge heuristic + LLM ghost reasons → score/band
  → if persist: insert job (RLS) → [409 on dup]
  → return ParseJobResponse
```

- All steps are pure/testable functions under `src/features/ghostbuster/` and
  `src/features/jobs/` so the route handler stays thin.

---

## 7. Rate Limiting & Cost Control

- **Per-user** token-bucket keyed by `auth.uid()`. **Phase 3 decision:** shipped as an **in-memory**
  token bucket (`src/features/jobs/lib/rate-limit.ts`, 10 parses/min) — a per-instance baseline. A
  **durable backing store** (Supabase table or Upstash) is the tracked follow-up for multi-instance
  correctness; the `consume` contract is stable across that swap.
- Hard cap on `rawText`/`rawHtml` size (§4.1) to bound token usage.
- Cache identical `(user_id, sourceUrl)` parse results briefly to avoid duplicate LLM calls on
  re-scan.

---

## 8. Observability

- Log (server-side, no PII beyond user id): model used, latency, token counts, confidence,
  final ghost band, error codes. Never log full posting bodies at info level.

---

## 9. Acceptance Criteria

- [ ] `ParseJobRequest` / `ParseJobResponse` Zod schemas live in `src/types/` and are imported by
      both the route and (request type only) the extension.
- [ ] Unauthenticated call → `401`; job insert respects RLS.
- [ ] LLM output is Zod-validated; malformed output retries once then `422`.
- [ ] Ghost score is reproducible for identical input given fixed rules + deterministic heuristics.
- [ ] `persist: false` returns a payload without writing to the DB.
- [ ] Duplicate save returns `409`, not a second row.
- [ ] No OpenAI key or service-role key is reachable from any client bundle.
