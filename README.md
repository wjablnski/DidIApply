# DidIApply

**Job Application Tracker & Ghosting Detector.** Capture job offers straight from the posting page
via a Chrome extension, extract them into structured data **deterministically** (no LLM), detect
**ghost / fake postings** ("Ghostbuster"), and organize every application on a Kanban board.

> **Architecture & docs:** start at [`claude.md`](claude.md) — the single source of truth for the
> project (specs, change log, conventions). Specifications live in [`docs/specs/`](docs/specs/).

## What it does

- **Auto-capture on Apply.** Click "Apply" on a job page and the extension saves the posting to your
  board as *applied* (with a timestamp) — no popup step, no copy-pasting.
- **Deterministic extraction.** schema.org `JobPosting` JSON-LD first, then per-site adapters
  (justjoin.it · pracuj.pl · LinkedIn · NoFluffJobs · theprotocol.it · Bulldogjob · RocketJobs ·
  Indeed) for title, company, salary, description, contract type,
  seniority and work mode. Runs locally in the browser; only structured fields ever leave the page.
- **Ghostbuster.** Bilingual (pl/en) heuristics score every posting — age (escalating past 90 days),
  expiry, reposts, applicant count, missing salary, evergreen phrasing, data-harvesting signals —
  surfaced both in-page and on the board.
- **Kanban + analytics.** Saved → Applied → Interviewing → Offer → Rejected → Ghosted, with a
  pipeline summary, ghost distribution and actionable insights.

## Stack

Next.js 16 (App Router) · React 19 · TypeScript (strict) · Tailwind v4 · shadcn/ui (Base UI) ·
next-intl (English default, Polish) · Supabase (Postgres + Auth + RLS) · Zod · Zustand · Chrome MV3 (Vite +
@crxjs) · Vitest + Playwright.

> **No LLM.** Extraction was moved from OpenAI to deterministic JSON-LD + adapters — cheaper,
> instant, private, offline-capable and unit-testable. See
> [Spec 02](docs/specs/02-api-parse-job.md) and its
> [change log](docs/changes/2026-07-09-parse-strategy-deterministic.md).

## Getting started

```bash
npm install
cp .env.example .env.local   # fill in your Supabase project values
npm run dev                  # http://localhost:3000
```

Apply the database schema with the Supabase CLI (`npm run db:push`, which prefers a linked project)
or by running [`supabase/migrations/`](supabase/migrations/) in the SQL editor, in order.

### Chrome extension

```bash
npm run build:ext            # → extension/dist
```

Load it via `chrome://extensions` → *Developer mode* → **Load unpacked** → `extension/dist`. Sign in
from the popup; auto-scan and auto-capture are on by default and can be toggled there. After
rebuilding, hit **Reload** on the extension card.

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm run build` | Production build |
| `npm run build:ext` | Build the Chrome extension into `extension/dist` |
| `npm run typecheck` | `tsc --noEmit` (app **and** extension) |
| `npm test` | Run the test suite once |
| `npm run test:coverage` | Run tests + enforce the **≥85% coverage gate** |
| `npm run test:e2e` | Playwright end-to-end tests |
| `npm run db:push` | Apply Supabase migrations |

## Quality gate

Every PR must pass `typecheck`, `eslint .`, `test:coverage` (**≥85%**), and `build`, and new business logic must
ship with tests. The same checks run in CI on every push/PR
([`.github/workflows/ci.yml`](.github/workflows/ci.yml)). See
[Spec 05 — Testing Strategy](docs/specs/05-testing-strategy.md).

## Project status

**Phases 1–28 and 30–36 are shipped; Phase 29 (the mark: icons, OG image, sitemap) is specced and
not started.** Full roadmap in [`claude.md`](claude.md#6-roadmap-phases), prioritized work in
[`docs/backlog.md`](docs/backlog.md).

| Phases | What landed |
| --- | --- |
| 1–5 | Specs, foundation (Next.js + Supabase + shadcn/ui), deterministic parse-job API, Kanban dashboard, MV3 extension |
| 6–9 | Ghost insights + a11y CI gate, auto-capture on Apply, "Signal & Pipeline" design system, public landing page |
| 10–13 | Durable rate limiting, motion system, dnd-kit drag & drop, board search |
| 14–18 | Silence timer (ghosting detection), manual job entry, password reset, application timeline & notes, time-based analytics |
| 19–21 | Five more site adapters, failed-capture retry queue, duplicate & repost detection |
| 22–24 | Extension versioning, observability dashboard, GDPR export / deletion / privacy policy |
| 25–27a | Paged + virtualized board, keyboard drag and extension e2e, momentum analytics, traffic panel |
| 28, 30–34 | Empty-board and popup dead ends, error/404 pages + security headers, phone layout, next-action dates + archive, Google & GitHub sign-in, ingress route tests |
| 35–36 | Employer response signal in the ghost score, monthly period view + automatic ghosting after 30 days |

**Open items outside the code:** Phase 29 (needs a mark picked), follow-up reminder emails
([Spec 15](docs/specs/15-follow-up-reminders.md), blocked on an email vendor), page-view analytics
([Spec 25 §4](docs/specs/25-traffic-analytics.md), blocked on a vendor), edge WAF config, the Chrome
Web Store listing, and Facebook sign-in.
