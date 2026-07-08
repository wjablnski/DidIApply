# DidIApply — Architecture & Documentation Registry

> **This file is the single source of truth for the project's architecture.**
> It is the index that every human contributor and every future AI session should read first.
> When architecture changes, a change-log entry is added under [`docs/changes/`](docs/changes/) and linked in the [Architecture Log](#architecture-log) below.

---

## 1. Product Overview

**DidIApply** is a Job Application Tracker & **Ghosting Detector** SaaS. It helps job seekers:

- **Capture** job offers directly from the page they are browsing (via a Chrome Extension).
- **Parse** the raw job posting into clean structured data using an LLM (server-side only).
- **Detect ghost / fake postings** ("Ghostbuster") — old, reposted, data-harvesting, or inactive ads — and surface a risk score both in-page and in the dashboard.
- **Organize** every application on a **Kanban board** with statuses (Saved → Applied → Interviewing → Offer → Rejected → Ghosted).

The product has two clients that share one backend:

| Client | Purpose | Stack |
| --- | --- | --- |
| **Chrome Extension** (MV3) | Capture pages, inject ghost indicators, quick-save jobs | TypeScript, shadcn/ui popup, chrome.storage |
| **Web Dashboard** | Kanban tracker, analytics, job detail management | Next.js (App Router), shadcn/ui |
| **Backend** | Auth, DB, LLM parsing, ghost heuristics | Next.js Route Handlers, Supabase, OpenAI |

---

## 2. Tech Stack (authoritative)

- **Framework:** Next.js (App Router) + TypeScript (strict)
- **UI:** Tailwind CSS + **shadcn/ui** for **every** component (dashboard *and* extension popup). Dark/light mode mandatory.
- **Database & Auth:** Supabase (Postgres + Row Level Security + Auth)
- **LLM:** OpenAI structured outputs (server-side only — never called from the extension)
- **Validation:** **Zod** on every API ingress/egress and every DB boundary
- **Client state (Kanban DnD):** Zustand (or clean React Context), fully decoupled from the view layer
- **Extension:** Chrome Manifest V3 (content script + background service worker + popup)

---

## 3. Architectural Principles

1. **Spec-Driven Design (SDD).** No production code is written before its specification in [`docs/specs/`](docs/specs/) exists and is approved.
2. **Domain-Modular structure.** Code is organized by business domain under `src/features/`, not by technical type.
3. **Thin pages, fat features.** `src/app/` only routes; logic lives in features, server actions, and `src/lib/`.
4. **Typed boundaries everywhere.** Discriminated-union message passing in the extension; Zod-validated payloads on the API.
5. **Security by decoupling.** The extension never holds API keys and never talks to OpenAI directly — it pipes page content to `/api/parse-job`.
6. **Living documentation.** Every major change ships with a `docs/changes/` entry linked from this registry.

### Planned Next.js directory structure

```
src/
├── app/                # App Router pages + API route handlers ONLY (thin)
│   └── api/parse-job/  # Extension ingress endpoint
├── components/
│   ├── ui/             # Pristine shadcn/ui components (never hand-edited)
│   └── shared/         # Domain-agnostic layout/nav wrappers
├── features/           # Business domains
│   ├── jobs/           # Kanban, job CRUD, job detail
│   ├── ghostbuster/    # Ghost scoring UI + heuristics helpers
│   └── analytics/      # Charts / stats
├── lib/                # supabaseClient.ts, openai.ts, third-party init
└── types/              # Centralized TS types & shared Zod schemas
```

### Planned extension structure

```
extension/
├── manifest.json
├── src/
│   ├── popup/          # shadcn/ui popup (Switch toggle, quick-save)
│   ├── background/     # MV3 service worker (message router, API calls)
│   ├── content/        # Decomposed content script
│   │   ├── domScanner.ts
│   │   ├── badgeInjector.ts
│   │   └── index.ts
│   └── shared/         # Typed message protocol (discriminated unions)
```

---

## 4. Specification Documents

All specs live in [`docs/specs/`](docs/specs/). **Read these before implementing.**

| # | Spec | Scope |
| --- | --- | --- |
| — | [Spec Index](docs/specs/README.md) | Overview & reading order |
| 01 | [Database Schema](docs/specs/01-database-schema.md) | Supabase `users` + `jobs`, enums, RLS, indexes, Zod mapping |
| 02 | [Parse-Job API](docs/specs/02-api-parse-job.md) | `/api/parse-job` route handler, LLM structured output, ghost heuristics |
| 03 | [Extension Architecture](docs/specs/03-extension-architecture.md) | Popup ↔ background ↔ content script, typed messaging, storage toggle |
| 04 | [Dashboard UI/UX](docs/specs/04-dashboard-ui-ux.md) | Kanban board with shadcn/ui, DnD state, dialogs, analytics |

---

## 5. Architecture Log

> Newest first. Every entry links to a full write-up in [`docs/changes/`](docs/changes/).

| Date | Change | Document |
| --- | --- | --- |
| 2026-07-08 | Phase 1 — Initial SDD bootstrap: registry + 4 core specs | [2026-07-08-initial-specs.md](docs/changes/2026-07-08-initial-specs.md) |

---

## 6. Roadmap (phases)

- **Phase 1 — SDD Bootstrap** *(current)*: Registry + specifications. **No app code.**
- **Phase 2 — Foundation**: Next.js + Supabase scaffold, auth, DB migrations, base shadcn/ui setup.
- **Phase 3 — Parse-Job API**: `/api/parse-job` with LLM structured output + ghost heuristics.
- **Phase 4 — Dashboard**: Kanban board, job CRUD, detail dialog.
- **Phase 5 — Extension**: MV3 popup/background/content + ghost overlay + settings toggle.
- **Phase 6 — Analytics & polish**: Ghost analytics, dark/light QA, hardening.

---

## 7. Contributing Conventions

- **Branches:** `feat/…`, `fix/…`, `spec/…`, `docs/…` (short-lived, from `main`).
- **Commits:** [Conventional Commits](https://www.conventionalcommits.org/) — `feat:`, `fix:`, `docs:`, `style:` (+ scope).
- **PRs:** Detailed description + link to the relevant `docs/changes/` entry + review checklist. No blind merges to `main`.
