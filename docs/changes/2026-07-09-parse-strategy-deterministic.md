# 2026-07-09 — Parse strategy: LLM → deterministic (JSON-LD + per-site adapters)

- **Type:** Architecture decision / spec revision (spec + docs only — **implementation pending**)
- **Spec:** [02 — Parse-Job API](../specs/02-api-parse-job.md) (revised)
- **Branch:** `spec/parse-strategy-deterministic`
- **Breaking changes:** Yes, when implemented — the `/api/parse-job` request/response contract changes
  and the OpenAI dependency is removed. This entry covers the **decision + spec**; no code changes yet.

---

## What changed

Spec 02's extraction step is revised from **LLM structured outputs (OpenAI)** to **deterministic,
tiered, client-side extraction**:

1. **Tier 1 — schema.org `JobPosting` JSON-LD.** Most major boards embed this structured-data block
   for Google Jobs; reading it is as reliable as an API and needs no per-site code.
2. **Tier 2 — per-site adapters.** A small registry of CSS-selector maps keyed by hostname, for boards
   with weak/no JSON-LD (initially `justjoin.it`, `pracuj.pl`).
3. **No LLM.** An optional LLM fallback may return later (gated, off by default) — out of scope now.

The extension extracts an `ExtractedJobDraft` client-side and POSTs it; the route becomes
**validate (Zod) → score (deterministic heuristics) → persist (RLS)** with no outbound network call
during parsing.

## Why

The LLM bought exactly one thing — the ability to parse an *arbitrary, unseen* page — and charged a
lot for it:

- **Reliability.** A single OpenAI quota/outage failure takes down **every** save (`llm_upstream_error`).
  This is precisely what blocked live testing.
- **Cost & latency.** A paid API round-trip on every capture, for a finite set of target boards.
- **Privacy.** The old design shipped raw page text to a third party; the new one sends only the
  structured fields, and to our own server.
- **Determinism & testability.** JSON-LD + adapters are pure functions, unit-testable against saved
  HTML fixtures under the 85% gate. Ghost scores become exactly reproducible.
- **Better ghost signals for free.** JSON-LD carries real `datePosted` / `validThrough` dates, so
  staleness is exact and a new `expired_posting` signal becomes possible — both strictly better than
  scraping "posted N days ago" prose.

The cost we accept: a page with **no** JSON-LD and **no** adapter yields a partial/empty draft instead
of the LLM's best-effort guess. For the five target boards that is a non-issue; if the product later
needs "capture literally any page," the gated LLM fallback (Tier 3) can return.

## Contract impact (when implemented)

- **Request:** `rawText`/`rawHtml` → `extracted: ExtractedJobDraft` + `extractor` + `completeness`.
- **Response:** `parsing.model`/`confidence` → `parsing.extractor`/`completeness`.
- **Errors:** `502 llm_upstream_error` removed; `422 unparseable_content` now = missing `title`/`company`.

## Implementation plan (next PR, once this spec is approved)

- **Remove:** `src/lib/openai.ts`; the LLM half of `src/features/jobs/extraction.ts`;
  `getOpenAIApiKey` + `OPENAI_MODEL` (`src/lib/env.ts`); the `openai` npm dependency; the
  `llm_upstream_error` code.
- **Add (extension):** `extension/src/content/extractors/` — `jsonLd.ts`, `adapters/{justjoinit,pracujpl,index}`,
  and an orchestrator that returns `{ draft, extractor, completeness }`.
- **Add (shared/server):** `ExtractedJobDraft` type; a `completeness` util; deterministic date/text
  heuristics replacing the former LLM reason codes.
- **Companion:** [Spec 03](../specs/03-extension-architecture.md) gains a short section (content script
  emits a structured draft, not raw text) — updated with the implementation, after the Phase-5
  extension PR merges to avoid a mid-flight clash.

## Verification

- Docs-only change; no code touched. `npm run typecheck` / `test:coverage` / `build` are unaffected
  (existing Phase-3 LLM code still compiles until the implementation PR removes it).

## Follow-ups

- Implementation PR per the plan above (behind this approved spec).
- Confirm JSON-LD coverage per target board; write the first adapters (`justjoin.it`, `pracuj.pl`) with
  HTML fixtures.

---

*Linked from [`claude.md` → Architecture Log](../../claude.md#5-architecture-log).*
