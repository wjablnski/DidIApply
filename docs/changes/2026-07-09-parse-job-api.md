# 2026-07-09 — Phase 3: Parse-Job API (`/api/parse-job`)

- **Type:** Feature / API (spec-driven)
- **Spec:** [02 — Parse-Job API](../specs/02-api-parse-job.md)
- **Phase:** 3 — Parse-Job API
- **Branch:** `feat/parse-job-api`
- **Breaking changes:** None (new endpoint). Also re-encodes `README.md` UTF-16 → UTF-8.

---

## What changed

Implemented **`POST /api/parse-job`** (Spec 02): the single server-side endpoint that turns a raw
captured job page into a **clean, structured, ghost-scored** payload via **LLM structured extraction**
plus the **Ghostbuster hybrid heuristics**. The route is thin orchestration; every pipeline step is a
pure, unit-tested `features/**` module.

### Added — pipeline modules (pure, tested)
- `src/features/jobs/lib/content.ts` — `htmlToText` (strip script/style/tags, decode entities) +
  `resolveContent` (rawText → sanitized rawHtml → null).
- `src/features/ghostbuster/heuristics.ts` — deterministic rules: `parseDaysAgo`,
  `parseApplicantCount`, `mentionsSalary`, `runHeuristics` (stale / high-applicant / no-salary /
  repost), `dedupeReasons`, and the `LLM_GHOST_CODES` allow-list.
- `src/features/jobs/extraction.ts` — `LlmJobExtraction` Zod schema + hand-written strict JSON
  Schema, `buildExtractionMessages`, `parseExtraction`, and `runExtraction` (one-retry loop over an
  **injected** `ChatClient`, so it's tested without network).
- `src/features/jobs/assemble.ts` — `assembleParsedJob` (merge heuristic + LLM reasons → score/band →
  `ParsedJobPayload`) and `toJobInsert`.
- `src/features/jobs/lib/api-error.ts` — `ApiPipelineError`, `statusForCode`, `errorBody` (Spec 02 §4.3).
- `src/features/jobs/lib/rate-limit.ts` — per-user in-memory token bucket (10/min).

### Added — route + tests
- `src/app/api/parse-job/route.ts` — thin handler: validate → auth → rate-limit → sanitize →
  LLM extract (retry) → heuristics → assemble → persist (RLS) → Zod-validated response.
- **6 colocated unit suites** for the modules above; **`e2e/parse-job.spec.ts`** covers the
  pre-auth `400` and unauthenticated `401` contracts (CI-safe — no OpenAI/DB needed).

### Changed — docs
- Spec 02 status → 🔵 Implemented; §7 records the in-memory rate-limit decision + durable-store
  follow-up. Spec index + `claude.md` (log, roadmap, structure) updated.
- **`README.md` re-encoded from UTF-16 (mojibake: em-dashes, `≥`, emoji) to clean UTF-8**, and its
  status refreshed for i18n + Phase 3.

---

## Why these choices

- **Thin route, fat features.** The handler only wires session + OpenAI + DB around pure functions,
  so the extraction/scoring/merging logic is fully unit-tested and reproducible (Spec 02 §6, §9).
- **Injected `ChatClient`, hand-written JSON Schema.** `runExtraction` takes a structural client so
  the retry/validation loop is tested with a fake — no network. The JSON Schema is hand-written
  rather than derived via `openai/helpers/zod`, avoiding that helper's Zod-v3 coupling (the repo is
  on **Zod v4**). The LLM output is always **re-validated with Zod** before use; malformed → retry
  once → `422` (Spec 02 §5).
- **Hybrid, auditable ghost score.** Deterministic heuristics own the reproducible signals (staleness,
  applicant count, missing salary, reposts); the LLM contributes prose-only codes from a fixed
  allow-list, merged and de-duped by `code`. Score = `clamp(Σ weights)` with the canonical registry
  weights, so identical input yields an identical score (Spec 02 §9).
- **`url` falls back to `sourceUrl`** so the `(user_id, url)` unique index actually catches duplicate
  saves → `409`, per Spec 02 §4.3.
- **Server-only boundary preserved.** The route imports `@/lib/openai` (`server-only`); the extraction
  module stays client-agnostic so it remains testable while the key never reaches a client bundle.

## Verification

- `npm run typecheck` ✅ · `npm run test:coverage` ✅ (**156 tests, 100%** on the gated set —
  statements/branches/functions/lines) · `npm run build` ✅ (`/api/parse-job` registered) ·
  `npx eslint .` ✅.
- `npm run test:e2e` (parse-job): `400 invalid_request` + `401 unauthenticated` pass against `next
  start` with no secrets.

## Follow-ups

- Apply `0001_init.sql` + set `OPENAI_API_KEY` in the deployed tiers to exercise the full
  persist path end-to-end (needs project creds).
- Durable, multi-instance rate-limit store (Spec 02 §7) and brief `(user_id, sourceUrl)` result cache.
- **Phase 4:** Kanban dashboard consuming these saved jobs (Spec 04).

---

*Linked from [`claude.md` → Architecture Log](../../claude.md#5-architecture-log).*
