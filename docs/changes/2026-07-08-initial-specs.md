# 2026-07-08 — Phase 1: Initial SDD Bootstrap

- **Type:** Documentation / Architecture
- **Phase:** 1 — Spec-Driven Design Bootstrap
- **Branch:** `spec/initial-architecture`
- **Breaking changes:** None (no code existed prior).

---

## What changed

Bootstrapped the project's documentation and specification system. **No application code** was
written — this establishes the specs that all subsequent implementation must follow.

### Added
- **`claude.md`** (root registry) — project overview, authoritative tech stack, architectural
  principles, planned directory structure (Next.js + extension), spec index, **Architecture Log**,
  roadmap, and contributing conventions.
- **`docs/specs/README.md`** — spec index, reading order, and status legend (Draft → Approved →
  Implemented → Superseded).
- **`docs/specs/01-database-schema.md`** — Supabase `users` + `jobs` tables, enums (`work_mode`,
  `contract_type`, `job_status`), `ghost_score` / `ghost_reasons` shape, RLS policies, indexes,
  triggers, reference migration SQL, and the shared Zod mapping.
- **`docs/specs/02-api-parse-job.md`** — `/api/parse-job` route handler: auth model, Zod request/
  response contracts, LLM structured-output extraction, the **canonical Ghostbuster reason codes /
  weights / bands**, processing pipeline, rate limiting, and error envelope.
- **`docs/specs/03-extension-architecture.md`** — MV3 popup / background / content-script split,
  typed discriminated-union message protocol, `chrome.storage.local` settings, the
  `showGhostIndicators` toggle behavior, Shadow-DOM ghost overlay, and the security model.
- **`docs/specs/04-dashboard-ui-ux.md`** — Kanban board with shadcn/ui (`card`, `dialog`, `badge`,
  `dropdown-menu`, `tabs`, `toast`), Zustand-decoupled DnD state, optimistic moves via Server
  Actions, job detail dialog, and analytics.
- **`docs/changes/2026-07-08-initial-specs.md`** — this entry.

### Modified
- None (repository previously contained only `README.md`).

---

## Why these architectural choices

- **Spec-Driven Design first.** Writing the four core specs before any code fixes the data model,
  API contract, extension protocol, and UI conventions up front, so implementation phases don't
  drift or produce spaghetti.
- **Single source of truth for contracts.** `ParseJobRequest` / `ParseJobResponse` and the `Job`
  schema are defined once (in `src/types/`, per the specs) and imported by the API, dashboard, and
  extension — preventing contract drift across the three clients.
- **Security by decoupling.** The extension holds no secrets and never calls OpenAI; all LLM/DB
  privilege lives behind `/api/parse-job` with RLS-scoped writes. This is captured as an explicit
  invariant in Specs 02 and 03.
- **Ghost scoring is auditable.** A hybrid heuristic + bounded-LLM model with a canonical,
  weighted reason-code table (Spec 02 §5.1) keeps `ghost_score` reproducible and explainable in the
  UI (Spec 04 §3.3 / §4).
- **State separated from view.** Kanban DnD lives in a Zustand store, decoupled from presentational
  components, per the modular architecture rules.

---

## Follow-ups / open questions

- Rate-limit backing store (Supabase table vs. Upstash) — decided in Phase 3.
- Possible `applied_at` / `notes` columns for post-apply employer-silence detection — deferred to
  Phase 6 (noted in Spec 01 §11).
- Multi-currency salary normalization for analytics — deferred.

---

## Next step

Move specs from 🟡 **Draft** → 🟢 **Approved** after review, then begin **Phase 2 — Foundation**
(Next.js + Supabase scaffold, migrations, base shadcn/ui setup).

---

*Linked from [`claude.md` → Architecture Log](../../claude.md#5-architecture-log).*
