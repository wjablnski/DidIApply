# DidIApply — Architecture & Documentation Registry

> **This file is the single source of truth for the project's architecture.**
> It is the index that every human contributor and every future AI session should read first.
> When architecture changes, a change-log entry is added under [`docs/changes/`](docs/changes/) and linked in the [Architecture Log](#architecture-log) below.

---

## 1. Product Overview

**DidIApply** is a Job Application Tracker & **Ghosting Detector** SaaS. It helps job seekers:

- **Capture** job offers directly from the page they are browsing (via a Chrome Extension).
- **Parse** the raw job posting into clean structured data **deterministically** — schema.org `JobPosting` JSON-LD + per-site adapters (no LLM).
- **Detect ghost / fake postings** ("Ghostbuster") — old, reposted, data-harvesting, or inactive ads — and surface a risk score both in-page and in the dashboard.
- **Organize** every application on a **Kanban board** with statuses (Saved → Applied → Interviewing → Offer → Rejected → Ghosted).

The product has two clients that share one backend:

| Client | Purpose | Stack |
| --- | --- | --- |
| **Chrome Extension** (MV3) | Capture pages, inject ghost indicators, quick-save jobs | TypeScript, shadcn/ui popup, chrome.storage |
| **Web Dashboard** | Kanban tracker, analytics, job detail management | Next.js (App Router), shadcn/ui |
| **Backend** | Auth, DB, draft validation & ghost heuristics | Next.js Route Handlers, Supabase |

---

## 2. Tech Stack (authoritative)

- **Framework:** Next.js (App Router) + TypeScript (strict)
- **UI:** Tailwind CSS + **shadcn/ui** for **every** component (dashboard *and* extension popup). Dark/light mode mandatory.
- **Design system:** "Signal & Pipeline" token system in [`src/app/globals.css`](src/app/globals.css) (see [Spec 07](docs/specs/07-design-system.md)) — cobalt accent, semantic ghost + pipeline colours, depth from elevation (no gradients); the popup `@import`s it, so one token file skins **web + popup**.
- **i18n:** **`next-intl`** — Polish (`pl`, **default**) + English (`en`), cookie-based (no URL prefix), type-safe messages. All user-facing copy lives in catalogs (see [Spec 06](docs/specs/06-internationalization.md))
- **Database & Auth:** Supabase (Postgres + Row Level Security + Auth)
- **Extraction:** **deterministic** — schema.org `JobPosting` JSON-LD + per-site adapters, client-side in the extension (**no LLM**; Phase 3 used OpenAI, since removed — see [Spec 02](docs/specs/02-api-parse-job.md) + change log)
- **Validation:** **Zod** on every API ingress/egress and every DB boundary
- **Client state (Kanban DnD):** Zustand (or clean React Context), fully decoupled from the view layer
- **Extension:** Chrome Manifest V3 (content script + background service worker + popup)
- **Testing:** **Vitest** + @testing-library/react (unit) + **Playwright** (e2e) + **axe-core a11y gate** (WCAG 2.1 A/AA, both themes) + v8 coverage — **≥85% coverage gate is mandatory and enforced** (see [Spec 05](docs/specs/05-testing-strategy.md))
- **CI/CD:** **GitHub Actions** ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) — parallel `static` (typecheck+lint) · `test` (85% gate) · `build` (once) jobs, then `e2e` reuses the build artifact; runs on PRs to `main` and pushes to `main`

> ### ⚠️ Testing mandate (read this)
> The repo must stay at **≥85% test coverage**, and **every piece of business logic — existing and
> new — ships with colocated tests**. `npm run test:coverage` enforces the gate; do not merge code
> that drops below it or leaves new logic untested. Full policy: [Spec 05 — Testing Strategy](docs/specs/05-testing-strategy.md).

---

## 3. Architectural Principles

1. **Spec-Driven Design (SDD).** No production code is written before its specification in [`docs/specs/`](docs/specs/) exists and is approved.
2. **Domain-Modular structure.** Code is organized by business domain under `src/features/`, not by technical type.
3. **Thin pages, fat features.** `src/app/` only routes; logic lives in features, server actions, and `src/lib/`.
4. **Typed boundaries everywhere.** Discriminated-union message passing in the extension; Zod-validated payloads on the API.
5. **Security by decoupling.** The extension holds no secrets and talks to no third-party service. It extracts structured data locally (JSON-LD + adapters) and sends a **validated draft** to `/api/parse-job`; the server is the trust boundary for auth, RLS, and storage.
6. **Living documentation.** Every major change ships with a `docs/changes/` entry linked from this registry.
7. **Test-first quality gate.** Every unit of business logic ships with tests; the repo holds **≥85% coverage** (enforced). Logic that is hard to test belongs in a `features/**` module, not a component — "thin pages, fat features" keeps it testable.

### Next.js directory structure (live as of Phase 2)

```
src/
├── app/                # App Router pages + API route handlers ONLY (thin)
│   ├── (auth)/login/   # Sign in / sign up
│   ├── (dashboard)/    # Protected app (Kanban lands Phase 4)
│   └── api/parse-job/  # Extension ingress: validate draft + ghost score (thin handler)
├── proxy.ts            # Next "proxy" (ex-middleware): session refresh + route guard
├── i18n/               # next-intl request config + messages/{pl,en}.json (Spec 06)
├── i18n.d.ts           # AppConfig augmentation → type-safe t() keys (off en.json)
├── components/
│   ├── ui/             # Pristine shadcn/ui components (never hand-edited)
│   └── shared/         # theme-provider, mode-toggle, locale-toggle, layout/nav wrappers
├── features/           # Business domains (fat features, colocated *.test.ts)
│   ├── auth/           # schema, server actions, login form
│   ├── i18n/           # setLocale Server Action (cookie persistence)
│   ├── jobs/           # parse-job pipeline + Kanban board (store/, components/, actions, board helpers)
│   ├── ghostbuster/    # Ghost scoring rules + heuristics helpers
│   └── analytics/      # Charts / stats
├── lib/                # env.ts, i18n.ts (locale core), supabase/*, utils.ts
└── types/              # Centralized TS types & shared Zod schemas (job, parse-job)

supabase/migrations/    # SQL migrations (0001_init.sql = Spec 01)
e2e/                    # Playwright end-to-end tests  •  playwright.config.ts
vitest.config.ts        # unit tests + 85% coverage gate  •  vitest.setup.ts
.github/workflows/      # ci.yml — the automated quality gate
.claude/skills/         # project skills for Claude sessions (see below)
```

### Contributor / AI skills

Project-scoped Claude Code skills live in [`.claude/skills/`](.claude/skills/) and encode this repo's
conventions so any session applies them consistently: `add-feature`, `add-shadcn-component`,
`supabase-data-access`, `chrome-extension-mv3`, `design-system`, `write-tests`. Index: [`.claude/skills/README.md`](.claude/skills/README.md).

### Extension structure (live as of Phase 5)

Built with Vite + @crxjs (separate target). `npm run build:ext` → `extension/dist`; `npm run
typecheck` covers it too. Pure logic is unit-tested under the same 85% gate; chrome glue + popup
`.tsx` are excluded (see `vitest.config.ts`).

```
extension/
├── manifest.config.ts  # MV3 manifest (@crxjs) — CSP, scoped host_permissions
├── vite.config.ts · tsconfig.json
└── src/
    ├── popup/          # shadcn/ui popup (auth, quick-save, Switch settings) — use-intl shared catalogs
    ├── background/     # MV3 service worker: router.ts (pure) + api.ts (fetch) + service-worker.ts (glue)
    ├── content/        # decomposed: domScanner · overlayState · styles · badgeInjector · applyControl · toast · extractors/ (jsonLd + adapters: justjoin.it, pracuj.pl, linkedin) · content-script.ts
    └── shared/         # messages.ts (typed unions) · settings.ts · messaging/settings-store (glue)
```

---

## 4. Specification Documents

All specs live in [`docs/specs/`](docs/specs/). **Read these before implementing.**

| # | Spec | Scope |
| --- | --- | --- |
| — | [Spec Index](docs/specs/README.md) | Overview & reading order |
| 01 | [Database Schema](docs/specs/01-database-schema.md) | Supabase `users` + `jobs`, enums, RLS, indexes, Zod mapping |
| 02 | [Parse-Job API](docs/specs/02-api-parse-job.md) | `/api/parse-job` route handler, deterministic extraction (JSON-LD + adapters), ghost heuristics |
| 03 | [Extension Architecture](docs/specs/03-extension-architecture.md) | Popup ↔ background ↔ content script, typed messaging, storage toggle |
| 04 | [Dashboard UI/UX](docs/specs/04-dashboard-ui-ux.md) | Kanban board with shadcn/ui, DnD state, dialogs, analytics |
| 05 | [Testing Strategy](docs/specs/05-testing-strategy.md) | Vitest, coverage gate (**≥85%**), what's tested/excluded |
| 06 | [Internationalization](docs/specs/06-internationalization.md) | Polish-default / English i18n, `next-intl`, cookie locale, catalogs, switcher |
| 07 | [Design System](docs/specs/07-design-system.md) | "Signal & Pipeline" tokens (accent, semantic ghost, pipeline hues), patterns, shared web + popup |
| 08 | [Landing Page](docs/specs/08-landing-page.md) | Public marketing `/` (pl/en): hero + board mock, how-it-works, features, session-aware CTAs |
| 09 | [Abuse Protection & Rate Limiting](docs/specs/09-abuse-protection.md) | Durable Postgres limiter, IP-before-auth, auth-surface policies, `Retry-After`, edge boundary |
| 10 | [Ghosting Detection](docs/specs/10-ghosting-detection.md) | The silence timer — derived stage from `status_changed_at`, thresholds, never auto-moves a card |
| 11 | [Manual Job Entry](docs/specs/11-manual-job-entry.md) | `createJob` Server Action, `source` column, wider edits for user-authored jobs |
| 12 | [Account Recovery](docs/specs/12-account-recovery.md) | Password reset, auth callback route, enumeration safety, the recovery-session guard trap |
| 13 | [Application Timeline & Notes](docs/specs/13-application-timeline.md) | Append-only `job_events` + `job_notes`; trigger-written history |
| 14 | [Time-based Analytics](docs/specs/14-time-analytics.md) | Response rate, median time-to-reply, pace, slices — built on Spec 13 |
| 15 | [Follow-up Reminders](docs/specs/15-follow-up-reminders.md) | Weekly digest, consent, idempotency. **Draft — blocked on a vendor decision** |
| 16 | [More Site Adapters](docs/specs/16-site-adapters.md) | The adapter contract, board triage, and the boards in order (Phase 19) |
| 17 | [Failed-capture Retry Queue](docs/specs/17-capture-retry-queue.md) | A capture that fails offline is saved later, never dropped in silence (Phase 20) |
| 18 | [Duplicate & Repost Detection](docs/specs/18-duplicate-detection.md) | Fuzzy title+company matching that never blocks a save; reposts feed the ghost score (Phase 21) |

> **What's next is tracked in [`docs/backlog.md`](docs/backlog.md)** — the prioritized tiers of work
> beyond Phase 13. Specs 10–12 are Tier 1, 13–15 Tier 2, 16–18 Tier 3; Tiers 4–5 stay unspecced until
> their phase begins.

---

## 5. Architecture Log

> Newest first. Every entry links to a full write-up in [`docs/changes/`](docs/changes/).

| Date | Change | Document |
| --- | --- | --- |
| 2026-07-22 | **Phase 19 — Bulldogjob adapter** (board 3 of 6): Spec 16 called this board "smaller but well-structured", which held for its **data** and not for its **DOM** — it ships no `data-test` vocabulary and every class is a Tailwind utility or build-hashed styled-jsx, so exactly two anchors survive (`h1`, and the first company-profile link **that has text** — the logo link comes first and is empty) and everything else is read from `#__NEXT_DATA__` under the §3.2 identity guard. The headline finding is in Tier 1: the board renders B2B at *135 – 165 / hour* and employment at *13 000 – 22 000 / month*, then publishes a `baseSalary` of **13 000 – 26 400 / month** — the minimum of one block with the other's maximum converted at 160 h, i.e. precisely the blend [§6.1](docs/specs/16-site-adapters.md) forbids adapters from making, committed by the board itself. Rather than a third exception to Tier-1 primacy, it became a **second trigger inside `preferRenderedRange`**, whose rule is now stated once — *the salary we save has to be a range the posting actually shows* — firing when Tier 1 is **collapsed** to a point (board 1) **or shares exactly one endpoint** with the rendered range (the fingerprint of a blend); full agreement needs no help and a *total* disagreement proves nothing, so Tier 1 keeps the field there. That forced a refinement: "the first block the page presents" now means the first block **the schema can represent**, because here the first rendered block is hourly — strict first-block-or-nothing would omit the salary and leave the blended figure standing. Also: **one board on two domains** (`.pl` Polish, `.com` English, identical paths, `@id` always `.com`) mapped to one module, and a URL grammar no `matches` wildcard can express (`/companies/jobs/*` inevitably claims `/companies/jobs/s/*` listings), so the **adapter** enforces it. §4: this board publishes **no signals at all** — verified, and recorded as a fact rather than left as a gap | [2026-07-22-phase-19-bulldogjob-adapter.md](docs/changes/2026-07-22-phase-19-bulldogjob-adapter.md) |
| 2026-07-22 | **Phase 19 — theprotocol.it adapter** (board 2 of 6): Spec 16 expected this one "likely thin — reuse pracuj helpers"; it was neither, and both reasons generalise. **The board publishes no `JobPosting` JSON-LD at all** (the only `ld+json` is a `BreadcrumbList`), so Tier 1 yields nothing and the adapter is the **entire draft** — mandatory fields included, not as a guard but because `toDraft` rejects the capture without them. The orchestrator needed no change (`extract()` already falls back to the adapter path), but §3.1's rendered-title veto **has nothing to veto**, which moves the stale-data question to what the framework caches: `#__NEXT_DATA__` carries the posting's dates as ISO instants (the repo's **first Tier-2 `postedAt`**, feeding the Ghostbuster age heuristic instead of phrase-matching) and Next.js does **not** refresh it on a client-side route change — so it is read only when `offer.id` appears in the page URL, an exact identity check, and mined for nothing the DOM renders ([Spec 16 §3 amendment + new §3.2](docs/specs/16-site-adapters.md)). Board 1's §6.1 two-contract case is finally **observed** here (3/6 postings, the board's own `data-is-single="false"`), and it sharpened the rule: anchor on the *block*, not the widget wrapping every block, or a `querySelector` silently falls through to the second contract's name. Two fields are **omitted rather than narrowed** — a salary quoted on any period but a month (no period column exists, so an hourly figure would render a number the posting never showed), and a `work_mode`/`seniority` row listing several values ("hybrydowa • stacjonarna"). The board's own **"Podsumowanie wygenerowane przez AI"** is never captured: deterministic pipeline (Spec 02), employer's words (Spec 11) | [2026-07-22-phase-19-theprotocol-adapter.md](docs/changes/2026-07-22-phase-19-theprotocol-adapter.md) |
| 2026-07-22 | **Phase 19 — NoFluffJobs adapter** (board 1 of 6; Tier 3 implementation opens, one PR per board): the largest uncovered Polish IT board, whose mandatory salary is exactly the field its own JSON-LD gets wrong — `baseSalary` is a **point value on an arbitrary period** (`340000 / Year`, `150 / Hour`) for postings the page headlines as a real monthly range. Since `mergeDrafts` gives Tier 1 priority *field by field*, an adapter alone could not fix it, so `preferRenderedRange` in `extract.ts` is the **first of two exceptions to Tier-1 primacy** — a collapsed JSON-LD figure loses to a genuine rendered range, taken **whole** so the sources are never interleaved ([Spec 16 §6.1 amendment](docs/specs/16-site-adapters.md)). **The same mistake in a second field, reported by the user against this branch:** the board renders a posting as *several* sections and publishes exactly **one** of them as `JobPosting.description`, so requirements and daily tasks were silently dropped — on ten sampled postings the saved text ran 391–3826 chars against 1344–5231 on the page, one posting publishing its **job title** as the description. The adapter now reads every section the board marks as posting content (outermost-wins for nesting; not anchored on `nfj-read-more`, which the tasks list sits outside of; chrome stripped from a **clone**), and `preferRenderedDescription` ([Spec 16 §6.4](docs/specs/16-site-adapters.md)) replaces Tier 1's only when it **adds nothing** — a verbatim subset, or the title restated — so where the two texts genuinely differ Tier 1 still keeps the field. The block carries **no `url`**, so the §3.1 rendered-title veto is the only stale-block guard; a `common-posting-original-salaries` popover restating the same job **per hour** is excluded by containment, not document order. The §6.1 two-contract-block case **was not observed** (9/9 sampled postings render one block) — so the fixture stays a faithful trim and the first-block rule is pinned by a separately labelled synthetic case | [2026-07-22-phase-19-nofluffjobs-adapter.md](docs/changes/2026-07-22-phase-19-nofluffjobs-adapter.md) |
| 2026-07-22 | **Tier 3 specced — capture reach and reliability** (specs only, no production code): [16 — More Site Adapters](docs/specs/16-site-adapters.md) (Phase 19, **one PR per board**; refuses to enumerate selectors — they live in the adapter header with a verification date; every board needs a DOM adapter **even where JSON-LD is perfect**, because `renderedTitle` is the veto against a stale JSON-LD node after an SPA navigation; `host_permissions` never grows), [17 — Failed-capture Retry Queue](docs/specs/17-capture-retry-queue.md) (Phase 20; `chrome.storage.local` queue drained on the next SW wake — `4xx` is not retried, **`duplicate_job` counts as success** because `uniq_jobs_user_url` is the idempotency net, entries are stamped with the account and a mismatch is discarded **silently**), [18 — Duplicate & Repost Detection](docs/specs/18-duplicate-detection.md) (Phase 21, migration `0010_duplicates.sql`; **a fuzzy match never blocks a save** — the exact-URL reject stays hard, the suspicion is recorded on the row, so **no new error code** — a hard company gate around bigram Dice ≥ 0.82, merge keeps the **earlier** card because it holds the Phase 17 timeline, and a repost ≥ 30 days older feeds the ghost score) | [2026-07-22-tier-3-specs.md](docs/changes/2026-07-22-tier-3-specs.md) |
| 2026-07-22 | **Phase 18 — Time-based analytics** (closes the buildable half of Tier 2): response rate, pending, **median + p75** time-to-first-response, weekly pace, and rate **slices** by work mode / seniority / source — all derived from Phase 17's event log, **no new column and no migration**. A rejection counts as a response; `→ ghosted` resolves without one; `→ saved` is a correction, not an event; pending never enters the denominator. Below the `MIN_SAMPLE` bars a figure renders **"—" with a reason**, never a number, and **nothing in the block is coloured** — the semantic trio is ghost risk, and a low response rate is the market, not a defect in the user ([Spec 14](docs/specs/14-time-analytics.md)) | [2026-07-22-phase-18-time-analytics.md](docs/changes/2026-07-22-phase-18-time-analytics.md) |
| 2026-07-21 | **Phase 17 — Application timeline & notes** (Tier 2 opens): append-only `job_events` + editable `job_notes`, history written by a **trigger** (more than one writer), no backfill because inventing past events would poison Spec 14's metrics. Ordered **ahead of** time-based analytics after re-reading the backlog: `status_changed_at` holds only the current lane, so time-to-first-response computed from it is wrong for jobs that moved on ([Spec 13](docs/specs/13-application-timeline.md)) | [2026-07-21-phase-17-timeline-notes.md](docs/changes/2026-07-21-phase-17-timeline-notes.md) |
| 2026-07-21 | **Phase 16 — Account recovery** (closes Tier 1): the missing `/auth/callback` code exchange (sign-up confirmation needed it too), an **identical response for every outcome** so neither the form nor the limiter is an account-existence oracle, an allow-listed `next` against open redirects, and the guard exemption without which a recovery session bounces the user off its own confirm page. **Still needs Supabase dashboard config** ([Spec 12](docs/specs/12-account-recovery.md)) | [2026-07-21-phase-16-account-recovery.md](docs/changes/2026-07-21-phase-16-account-recovery.md) |
| 2026-07-21 | **Phase 15 — Manual job entry**: `createJob` Server Action (not the extension's parse ingress) + a `source` column that fixes two things at once — the badge now says **"not assessed"** instead of falsely calling a hand-typed job "clear", and user-authored rows get a wider editable set chosen **from the DB row**, not the payload. Also pins the URL scheme: `z.url()` accepts `javascript:` ([Spec 11](docs/specs/11-manual-job-entry.md)) | [2026-07-21-phase-15-manual-job-entry.md](docs/changes/2026-07-21-phase-15-manual-job-entry.md) |
| 2026-07-21 | **Phase 14 — Ghosting detection**: the silence timer — a **derived** stage (never stored, never cron'd) over a new `status_changed_at`, whose invariant is enforced by a DB **trigger** so a same-column reorder cannot reset the clock; asymmetric thresholds (`interviewing` is stricter); **never auto-moves a card**; `now` comes from a `React.cache()`d server reading, since `Date.now()` in render is both impure and a hydration mismatch ([Spec 10](docs/specs/10-ghosting-detection.md)) | [2026-07-21-phase-14-ghosting-detection.md](docs/changes/2026-07-21-phase-14-ghosting-detection.md) |
| 2026-07-21 | **Phase 13 — Board search**: filter columns by title/company as you type — diacritic-folded for Polish (incl. the `ł` NFD gap), animated exits (`popLayout`), dashed no-results fallback with one-click clear; drops still append against the full store ([Spec 04 §3.5](docs/specs/04-dashboard-ui-ux.md)) | [2026-07-21-phase-13-board-search.md](docs/changes/2026-07-21-phase-13-board-search.md) |
| 2026-07-21 | **Phase 12 — Real drag & drop**: HTML5 DnD → **dnd-kit** (`core` only); **drops always land at the column's end** with a skeleton-slot affordance (mid-column insertion built, shipped broken twice, removed); append-only `jobs.position` (migration 0005) so drops survive refreshes; keyboard + touch ([Spec 04 §3.4](docs/specs/04-dashboard-ui-ux.md)) | [2026-07-21-phase-12-dnd-kit-ordering.md](docs/changes/2026-07-21-phase-12-dnd-kit-ordering.md) |
| 2026-07-21 | **Phase 11 — Motion & colour**: `framer-motion` motion system (shared tokens + primitives, `transform`/`opacity` only, reduced-motion handled in CSS), landing hero runs a **drag demo** with a pointer, pipeline-hue colour on steps + feature icons, ghost tooltip off the drag handle, ghost reasons localized ([Spec 08 §5a](docs/specs/08-landing-page.md), [Spec 07 §2.7](docs/specs/07-design-system.md)) | [2026-07-21-phase-11-motion-and-colour.md](docs/changes/2026-07-21-phase-11-motion-and-colour.md) |
| 2026-07-21 | **Phase 10 — Abuse protection**: durable Postgres fixed-window limiter (RLS-locked table + `security definer` RPC, migration 0004), **IP limit before auth** on `/api/parse-job`, sign-in/sign-up covered by IP + hashed-email policies, `Retry-After` on 429; in-memory bucket deleted ([Spec 09](docs/specs/09-abuse-protection.md)) | [2026-07-21-phase-10-abuse-protection.md](docs/changes/2026-07-21-phase-10-abuse-protection.md) |
| 2026-07-21 | **A11y CI gate** (axe-core, WCAG A/AA, landing+login+board in **both themes**) — found & fixed 4 light-theme contrast failures, an unlabelled notes field and nested interactive controls; **login hero** polish; closes Phases 6 & 8 | [2026-07-21-a11y-gate-and-login-polish.md](docs/changes/2026-07-21-a11y-gate-and-login-polish.md) |
| 2026-07-21 | Extraction enrichment — salary parsing fixed (decimal commas, "B2B" digit leak), pracuj.pl **description from live sections**, and **contract type / seniority (new enum + migration 0003) / work mode** extracted on justjoin.it, LinkedIn and pracuj.pl (`contract` ≡ B2B) | [2026-07-21-salary-parsing-fix.md](docs/changes/2026-07-21-salary-parsing-fix.md) |
| 2026-07-21 | Phase 9 — **Public landing page** at `/` (was a blind redirect): hero + decorative pipeline-board mock, how-it-works, feature cards, session-aware CTAs; new `landing` i18n namespace ([Spec 08](docs/specs/08-landing-page.md)) | [2026-07-21-phase-9-landing-page.md](docs/changes/2026-07-21-phase-9-landing-page.md) |
| 2026-07-21 | Ghostbuster — **bilingual (pl/en) signal scanning** (dates incl. "2 tyg. temu", applicants, repost marker), list-page date disambiguation, **>90-day escalation** (45/high), applicant threshold 100→50 | [2026-07-21-ghostbuster-bilingual-signals.md](docs/changes/2026-07-21-ghostbuster-bilingual-signals.md) |
| 2026-07-21 | Fix — auto-capture never armed (wiring sat behind `await runScan()`) → **event delegation**; **LinkedIn** adapter + apply selectors + SPA re-scan; dashboard **auto-refresh** + board layout (all columns, taller, ⋮ no longer clipped) | [2026-07-21-auto-capture-fix-linkedin-dashboard.md](docs/changes/2026-07-21-auto-capture-fix-linkedin-dashboard.md) |
| 2026-07-20 | Phase 7 — Auto-capture: save on **Apply**-click (per-site + pl/en detection, fire-and-forget SW save, toast); `autoScan`/`autoCapture` default on; settings apply **live** (Spec 03 §12) | [2026-07-20-phase-7-auto-capture.md](docs/changes/2026-07-20-phase-7-auto-capture.md) |
| 2026-07-20 | Phase 8 — Design system: "Signal & Pipeline" token re-skin (cobalt accent, semantic ghost + pipeline colours, no gradients) + `design-system` skill (Spec 07) | [2026-07-20-design-system.md](docs/changes/2026-07-20-design-system.md) |
| 2026-07-09 | Phase 6 — Ghost analytics: actionable **Insights** card (at-risk-pursued, expired, salary coverage) (Spec 04 §5) | [2026-07-09-ghost-analytics-insights.md](docs/changes/2026-07-09-ghost-analytics-insights.md) |
| 2026-07-09 | Parse strategy — Spec 02 revised **and implemented**: LLM → **deterministic** extraction (JSON-LD + per-site adapters), OpenAI removed | [2026-07-09-parse-strategy-deterministic.md](docs/changes/2026-07-09-parse-strategy-deterministic.md) |
| 2026-07-09 | Phase 5 — Chrome Extension (MV3): popup + background router + content scan + Shadow-DOM overlay (Spec 03) | [2026-07-09-extension-mv3.md](docs/changes/2026-07-09-extension-mv3.md) |
| 2026-07-09 | Phase 4 — Dashboard: Kanban board, drag-and-drop, job detail dialog, analytics (Spec 04) | [2026-07-09-dashboard-kanban.md](docs/changes/2026-07-09-dashboard-kanban.md) |
| 2026-07-09 | Phase 3 — Parse-Job API: `/api/parse-job` LLM extraction + Ghostbuster hybrid heuristics (Spec 02) | [2026-07-09-parse-job-api.md](docs/changes/2026-07-09-parse-job-api.md) |
| 2026-07-09 | Internationalization — `next-intl`, Polish-default / English, cookie locale + switcher (Spec 06) | [2026-07-09-internationalization.md](docs/changes/2026-07-09-internationalization.md) |
| 2026-07-08 | Tooling — GitHub Actions CI, Playwright e2e, and project skills (`.claude/skills/`) | [2026-07-08-ci-and-skills.md](docs/changes/2026-07-08-ci-and-skills.md) |
| 2026-07-08 | Phase 2 — Foundation: Next.js + Supabase + shadcn/ui scaffold, auth, DB migration, Vitest 85% gate | [2026-07-08-phase-2-foundation.md](docs/changes/2026-07-08-phase-2-foundation.md) |
| 2026-07-08 | Phase 1 — Initial SDD bootstrap: registry + 4 core specs | [2026-07-08-initial-specs.md](docs/changes/2026-07-08-initial-specs.md) |

---

## 6. Roadmap (phases)

- **Phase 1 — SDD Bootstrap** ✅: Registry + specifications.
- **Phase 2 — Foundation** ✅: Next.js + Supabase + shadcn/ui scaffold, auth, DB migration, Vitest 85% gate.
- **Phase 3 — Parse-Job API** ✅: `/api/parse-job` + Ghostbuster heuristics. *(Extraction revised & shipped — LLM → deterministic JSON-LD + per-site adapters, OpenAI removed; [Spec 02](docs/specs/02-api-parse-job.md) + change log.)*
- **Phase 4 — Dashboard** ✅: Kanban board, drag-and-drop, job detail dialog, analytics.
- **Phase 5 — Extension** ✅: MV3 popup/background/content + Shadow-DOM ghost overlay + settings toggle.
- **Phase 6 — Analytics & polish** ✅: ghost-analytics **Insights** card (at-risk-pursued, expired, salary coverage); **extraction hardening** (stale-JSON-LD rejection, live-markup adapters for justjoin.it / pracuj.pl / LinkedIn, salary + employment-fact parsing); **a11y + dark/light QA turned into a CI gate** — `e2e/a11y.spec.ts` runs axe-core (WCAG 2.1 A/AA) over landing, login and board in **both themes** ([Spec 05 §6](docs/specs/05-testing-strategy.md#6-accessibility-gate-e2ea11yspects)), which found and fixed four light-theme contrast failures plus an unlabelled notes field and nested interactive controls on job cards.
- **Phase 7 — One-click / auto-capture** ✅: the extension **automatically saves the posting when the user clicks "Apply"** on the job page — no popup step. `applyControl.ts` detects the apply/submit control (per-site selectors + pl/en text heuristic); on click the content script fires `SAVE_JOB` **fire-and-forget** through the background SW (survives the navigation), saves at most once, and shows a Shadow-DOM confirmation toast. Auto-capture + passive `autoScan` now default **on** (both opt-outable); settings also apply **live** to open tabs. ([Spec 03 §12](docs/specs/03-extension-architecture.md#12-auto-capture-on-apply-phase-7) + change log.)
- **Phase 8 — Visual design refresh (design system)** ✅: ✅ **"Signal & Pipeline"** token system live ([Spec 07](docs/specs/07-design-system.md)) — cobalt accent, semantic ghost + pipeline colours, elevation-not-gradients, shared web + popup; ✅ `design-system` skill. ✅ page-level polish (login hero landed; the contrast audit moved into the Phase 6 a11y CI gate, so it is no longer tracked twice). *(Original brief:* the current UI felt flat and under-coloured.) Give the product a **modern, polished, colourful** identity with **one consistent design language across every surface** — login, dashboard, analytics, job detail, future pages, **and the extension popup** (same feeling + styles). Constraint: **no "AI" gradient / mesh backgrounds** — restrained, tasteful colour, strong typography and spacing, depth from elevation not gradients; dark/light both first-class. Deliverable includes a **design-system skill** in [`.claude/skills/`](.claude/skills/) (adopt an existing one or author it) that encodes the tokens, component patterns and page layouts so any session can generate on-brand pages (web **and** popup) that share the look. Per SDD, land a **Design System spec** (tokens + patterns; new spec or a Spec 04 extension) + the skill **before** re-skinning pages.
- **Phase 9 — Public landing page** ✅: marketing `/` visible to logged-out visitors — what the app does, how to use it (extension → auto-capture → Kanban), features incl. analytics + extension, pl/en, design-system tokens, session-aware CTAs ([Spec 08](docs/specs/08-landing-page.md) + change log).
- **Phase 10 — Abuse protection & rate limiting** ✅: the Phase 3 in-memory token bucket is gone, replaced by a **durable Postgres fixed-window limiter** — `rate_limit_hits` is RLS-locked with **no policies**, and the only door is a `security definer` RPC that counts a hit atomically, so every serverless instance shares one counter (migration `0004_rate_limits.sql`, applied). `/api/parse-job` now limits **by IP before `auth.getUser()`** (60/min) as well as per user (30/min); **sign-in and sign-up** are limited by IP *and* by **sha256-hashed email** (never plaintext), because an IP limit alone is defeated by a botnet and an email limit alone by iterating addresses. `429` carries `Retry-After`; the limiter **fails open** so a store outage cannot lock users out of their own board. **Honest scope boundary:** this is abuse and cost protection, **not** DDoS mitigation — volumetric traffic has to be absorbed at the edge, so [Spec 09 §8](docs/specs/09-abuse-protection.md) records the Vercel/Cloudflare configuration that still has to be applied **in the platform**, not in this repo.
- **Phase 11 — Motion & colour** ✅: the landing page was correct and grey, so it gained a **motion system** (`framer-motion`; tokens in [`src/lib/motion.ts`](src/lib/motion.ts), primitives in [`src/components/shared/motion.tsx`](src/components/shared/motion.tsx)) shared by landing, login and dashboard. The hero board mock now runs the **product demo**: a pointer picks a card up and drags it Saved → Applied and back — the cursor renders *inside* the card so the FLIP transform carries it along and they cannot drift apart. Rule: **animate to explain or acknowledge, never to decorate**; `transform`/`opacity` only, so the compositor holds 60 fps and reaches 120 Hz panels; **reduced motion is handled in CSS** (`data-motion` + media query) because branching on `useReducedMotion()` desynchronises SSR from the client. Colour was added **only where it means something** — the three how-it-works steps carry the three pipeline hues they *are* — and never on body text, so AA contrast is unaffected. The ghost badge's **tooltip was removed from job cards** — on a drag handle it fired mid-drag and covered the target columns; the reasons and the score's explanation now live in the detail dialog. `/preview` was deleted and then **restored**: it is the a11y gate's only route into the board, so [Spec 05 §6](docs/specs/05-testing-strategy.md) now makes keeping it in step with the UI part of the board's definition of done.
- **Phase 12 — Drag & drop, properly** ✅: HTML5 DnD (no drop index, no touch, no keyboard) → **dnd-kit**, `@dnd-kit/core` only. **A dropped card always lands at the end of the column** — mid-column insertion was built in full (sortable contexts, live reorder preview, fractional midpoints) and **removed** after shipping broken twice: the preview reordered the list under the pointer, which changed what the pointer was over, which reordered again — cards oscillated to the top; and a silent edit failure left positions unpersisted anyway. Slot-picking is not a decision this board needs. Final shape: columns are the only droppables, cards plain draggables; the card in the air leaves its source column (gap closes with a framer `layout` slide) and the hovered column shows a **card-sized dashed skeleton slot after its last card** — the literal landing spot. `jobs.position` (migration 0005, applied) is **append-only** — `max(effective)+1`, computed once in the shell's `move()`, so the ⋮ menu (the accessible path) and a drop produce the same board; untouched rows still sort newest-first via `-created_at` on the same scale. Keyboard dragging via a labelled grip handle; a `DndContext` stable id avoids an SSR hydration mismatch. *Still open:* no automated test drives a keyboard drag; Spec 04 §8's gap reads "untested", not "absent".
- **Phase 13 — Board search** ✅: a search field above the board filters columns to cards whose **title or company** match, client-side per keystroke. Matching is case-insensitive and **diacritic-folded** — `lodz` finds `Łódź`, with `ł` folded explicitly because it is a stroked letter NFD cannot decompose (the classic gap for a Polish-default product). Columns stay visible (still drop targets) with visible-count badges; filtered-out cards exit via `AnimatePresence popLayout` so survivors slide up immediately; no matches → a dashed fallback panel echoing the query with one-click clear. Drops keep appending against the **full store**, hidden cards included, so filtering never reorders what the user is not looking at. Logic is pure and fully tested in [`lib/search.ts`](src/features/jobs/lib/search.ts) ([Spec 04 §3.5](docs/specs/04-dashboard-ui-ux.md)).
- **Phase 14 — Ghosting detection** ✅ ([Spec 10](docs/specs/10-ghosting-detection.md)): the product is a *Ghosting Detector* that only detects **fake postings** — it says nothing about the experience every job seeker actually has, where you apply and nobody replies. A **silence timer** derived from a new `status_changed_at` (never stored, never cron'd) surfaces `quiet` / `stale` / `ghosted_likely` on cards, in the detail dialog, in the board summary and in analytics. It **never moves a card by itself** — it suggests, the user decides.
- **Phase 15 — Manual job entry** ✅ ([Spec 11](docs/specs/11-manual-job-entry.md)): the only `INSERT` in the codebase is the extension's ingress, so a referral, an email application or an unsupported site is untrackable and the dashboard is inert until a Chrome extension is installed. Adds a `createJob` Server Action and a new `source` column, which also lets the ghost badge say **"not assessed"** instead of falsely claiming a hand-typed job is "clear", and lets user-authored jobs be fully edited without loosening the rule that *extracted* fields are a record of what was published.
- **Phase 16 — Account recovery** ✅ ([Spec 12](docs/specs/12-account-recovery.md)): there is no password-reset path at all, so a forgotten password is a permanent lockout. Adds the missing `/auth/callback` route, the reset flow, IP + hashed-email limits reusing Phase 10, a response that is identical for known/unknown/rate-limited addresses, and an exemption from the signed-in redirect for the confirm page — without which the recovery session bounces the user to the dashboard and the reset silently does nothing.
- **Phase 17 — Application timeline & notes** ✅ ([Spec 13](docs/specs/13-application-timeline.md)): every status move is now an **append-only event** written by a DB trigger, plus real notes that are the user's own (so `description` goes back to meaning what the posting said). Ordered ahead of the analytics it was queued behind, because `status_changed_at` holds only the current lane and time-to-first-response computed from it is wrong for any job that moved past its first reply. **No backfill** — the timeline starts today rather than fabricating history the metrics would then measure.
- **Phase 18 — Time-based analytics** ✅ ([Spec 14](docs/specs/14-time-analytics.md)): the dashboard could describe the *postings* (ghost score, bands, reasons) and where cards *currently sit*, but not the question a job seeker actually has — *is anybody replying, how long do they take, am I applying enough?* The Insights card now carries a timing block (**response rate, pending, median + p75 days to first reply, applications per week**) and a **slices** block (rate by work mode / seniority / source), computed by a pure, `now`-injected [`time-stats.ts`](src/features/analytics/time-stats.ts) over the Phase 17 event log — **no new column, no migration**. The definitions are drawn where honesty requires: a **rejection is a response** (a fast "no" is information), `→ ghosted` is resolution *without* one, `→ saved` is a correction the scan skips, **pending is excluded from the rate** (otherwise applying more makes the number fall), and a job with no `applied` event is not an application at all. **Median, not mean** — one four-month reply would drag a mean off every real application. Below `MIN_SAMPLE` a metric shows **"—" plus the reason**, because three applications and one reply is not a 33% response rate. And **nothing here is coloured**: green/amber/red is ghost risk (Spec 07), and a low response rate is the market, not a defect in the user.
- **Phase 19 — More site adapters** 🟡 ([Spec 16](docs/specs/16-site-adapters.md)): three adapters covered justjoin.it, pracuj.pl and LinkedIn, which misses most of the Polish market. Shipping **one PR per board** in Spec 16 §6's order. **NoFluffJobs ✅** (2026-07-22) — and it justified the ordering: the board makes salary mandatory and its JSON-LD publishes that salary as a **point value on a period of its own choosing** (`340000 / Year` for a 20 000 – 28 333 PLN/month job), which no adapter could correct under field-by-field Tier-1 priority. Hence `preferRenderedRange`, the first documented exception: a *collapsed* JSON-LD figure loses to a genuine rendered range, moved **whole** so a min and a max never come from different sources. A user then found the same defect in `description` — the board publishes one of a posting's several sections as `JobPosting.description`, so requirements and responsibilities never reached the card — giving the second and last exception, `preferRenderedDescription`, which fires only where the rendered text is provably a superset (§6.4). **theprotocol.it ✅** (2026-07-22) then broke the other assumption in the spec: some boards publish **no `JobPosting` block at all**, so the adapter is the whole draft and §3.1's stale-block veto has nothing to veto — the stale-data risk moves to the framework's own SSR payload (`#__NEXT_DATA__`, which Next.js does not refresh on a client-side navigation), read only against an exact `offer.id`-in-URL identity check and giving the repo its **first Tier-2 `postedAt`**. **Bulldogjob ✅** (2026-07-22) closed the loop on the salary rule: this board's *own* JSON-LD blends two contract blocks (13 000 from the employment range, 26 400 from the B2B hourly rate × 160) into a range the posting shows nowhere — the mix §6.1 forbids adapters from making — so `preferRenderedRange` gained a **second trigger** rather than the codebase gaining a third exception, and "the first contract block" became "the first block the schema can **represent**", since the hourly block that has to be skipped was the first one rendered. It is also the first board with **no anchorable markup** (no `data-test`, only Tailwind and hashed styled-jsx), the first served on **two domains** by one adapter, and the first whose posting-URL grammar the manifest cannot express — so the adapter enforces it. Remaining: RocketJobs, Indeed, and Glassdoor **last and timeboxed** (§6.3 — if its obfuscated markup yields nothing stable, the match pattern is removed rather than an adapter shipped that silently degrades).

---

## 7. Contributing Conventions

- **Branches:** `feat/…`, `fix/…`, `spec/…`, `docs/…` (short-lived, from `main`).
- **Commits:** [Conventional Commits](https://www.conventionalcommits.org/) — `feat:`, `fix:`, `docs:`, `style:`, `test:` (+ scope).
- **PRs:** Detailed description + link to the relevant `docs/changes/` entry + review checklist. No blind merges to `main`.
- **Quality gate (every PR):** `npm run typecheck`, `npm run test:coverage` (**≥85%**), and `npm run build` must pass; new logic must include tests.

### Local commands

```bash
npm run dev            # start Next.js dev server
npm run build          # production build
npm run typecheck      # tsc --noEmit
npm test               # unit tests once
npm run test:coverage  # unit tests + enforce the 85% coverage gate
npm run test:e2e       # Playwright e2e (auto-builds + starts the app)
```

The same checks run in CI on every push/PR — see [`.github/workflows/ci.yml`](.github/workflows/ci.yml).
