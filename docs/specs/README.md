# DidIApply — Specification Index

This directory holds the **authoritative technical specifications** for DidIApply. Per our
[Spec-Driven Design](../../claude.md#3-architectural-principles) rule, **no production code is
written before the relevant spec here exists and is approved.**

## Reading order

1. **[01 — Database Schema](01-database-schema.md)** — the data model everything else references.
2. **[02 — Parse-Job API](02-api-parse-job.md)** — how captured pages become structured, scored jobs (deterministic: JSON-LD + adapters).
3. **[03 — Extension Architecture](03-extension-architecture.md)** — how the browser client captures pages and renders ghost indicators.
4. **[04 — Dashboard UI/UX](04-dashboard-ui-ux.md)** — how users manage jobs on the Kanban board.
5. **[05 — Testing Strategy](05-testing-strategy.md)** — the mandatory ≥85% coverage gate and what it measures.
6. **[06 — Internationalization](06-internationalization.md)** — Polish-default / English i18n across the clients.
7. **[07 — Design System](07-design-system.md)** — the "Signal & Pipeline" token system + patterns shared by web and popup.
8. **[08 — Landing Page](08-landing-page.md)** — the public marketing `/` for logged-out visitors.
9. **[09 — Abuse Protection & Rate Limiting](09-abuse-protection.md)** — durable limits on the parse and auth surfaces, and where the edge has to take over.
10. **[10 — Ghosting Detection](10-ghosting-detection.md)** — the silence timer: detecting that *you* were ghosted, not just that a posting is fake.
11. **[11 — Manual Job Entry](11-manual-job-entry.md)** — adding and correcting a job without the extension.
12. **[12 — Account Recovery](12-account-recovery.md)** — password reset, without leaking which emails have accounts.

13. **[13 — Application Timeline & Notes](13-application-timeline.md)** — an append-only event log per application, plus real notes.
14. **[14 — Time-based Analytics](14-time-analytics.md)** — response rate, median time-to-reply, pace, slices.
15. **[15 — Follow-up Reminders](15-follow-up-reminders.md)** — the weekly digest. **Draft: blocked on a vendor/domain decision.**

16. **[16 — More Site Adapters](16-site-adapters.md)** — the boards we do not capture yet, and what an adapter must satisfy.
17. **[17 — Failed-capture Retry Queue](17-capture-retry-queue.md)** — a capture that fails offline is saved later, never dropped in silence.
18. **[18 — Duplicate & Repost Detection](18-duplicate-detection.md)** — one job on four boards is one job; a job that keeps reappearing is a ghost signal.

19. **[19 — Data Export, Account Deletion & Privacy Policy](19-data-rights.md)** — the door out: a copy of everything we hold, and erasure that actually erases.
20. **[20 — Observability](20-observability.md)** — make two invisible-by-design failures visible: the fail-open limiter, and an adapter that just broke.
21. **[21 — Extension Versioning & Release Discipline](21-extension-versioning.md)** — the extension gets a version of its own, so "which build?" has an answer.

22. **[22 — Closing the Quality Gate](22-closing-the-gate.md)** — three things that work today and are proven by nothing: keyboard drag, the extension end-to-end, `/preview` drift.
23. **[23 — The Board at Scale](23-board-at-scale.md)** — a complete, light, paged board fetch and virtualized columns; the silent 1 000-row truncation removed.
24. **[24 — Momentum & Engagement Analytics](24-momentum-analytics.md)** — the first metrics about the user rather than the market; a calendar day is a fact about the viewer, not the data.
25. **[25 — Traffic Analytics & Attack Visibility](25-traffic-analytics.md)** — who visits, what endpoints get called, and why no in-page script can ever see a DDoS.

26. **[26 — Dead Ends](26-dead-ends.md)** — two screens that state a situation and offer nothing that would change it: the empty board, and the popup signed in as the wrong person.

27. **[27 — The Mark](27-the-mark.md)** — icons, the shared card and crawler guidance: the product is invisible everywhere it is seen *before* it is used. **Unblocks backlog 4.4.**
28. **[28 — The Frame](28-the-frame.md)** — the two layers wrapped around every page that were never written: failure/waiting states, and security response headers.
29. **[29 — The Board on a Phone](29-board-on-a-phone.md)** — below `sm` the board is not a scaled-down board, it is one lane at a time.
30. **[30 — Dates the User Sets, and Getting Things Off the Board](30-dates-and-archive.md)** — a date something *will* happen is not an event that happened; archiving is a view, not a deletion.
31. **[31 — Sign-in Methods](31-sign-in-methods.md)** — Google, GitHub and Facebook beside email/password, and why identity linking is the only hard part.
32. **[32 — The Ingress Under Test](32-ingress-under-test.md)** — five specs' rules meet inside `/api/parse-job` and two of them are tested there.

33. **[33 — The Employer Response Signal](33-employer-response-signal.md)** — the score has never known anything about the employer; the answer is an aggregate, not a ranking.
34. **[34 — The Period View and Automatic Ghosting](34-period-and-auto-ghost.md)** — this month's applications by default, any month range or all; `applied` jobs move to `ghosted` after 30 days of silence, labelled as automatic.
35. **[35 — Reading Recruitment Email](35-inbound-email.md)** — a per-user forwarding address turns a recruiter's reply into a suggestion on the matching card; never a move, never a stored body.

Specs 10–12 are [Tier 1](../backlog.md) (shipped); 13–15 are Tier 2; 16–18 are Tier 3. Tier 4's **code**
items are specced (19–21); its 4.3/4.4 items are **not specs** by design (platform config and an
external store review — see the backlog). Specs 22–23 are **Tier 5** (Phase 25), Spec 24 is
**Tier 6** (Phase 26), and Spec 25 is **Tier 7** (§5 shipped as Phase 27a; §4 waits on the vendor row).
Specs **26–32 are [Tier 8](../backlog.md#tier-8--the-things-no-spec-was-ever-written-for)** — the tier
that came from asking what the product is missing rather than what the last tier implied, so it is the
surfaces no capability request ever names: the first screen, the failure screen, the toolbar icon, the
phone. Build order is **28 → 29 → 30 → 31 → 32 → 33**, with Phase 34 (Spec 32) order-independent; the
rule that produced this list still applies — a spec written months early is stale by the time it is
read, which is why Tier 8's specs were written when Tier 8 started and not before. Spec **33 is
[Tier 9](../backlog.md#tier-9--the-employer-response-signal)**, whose single item did not come from a
sweep of the repo at all: it came from a request for a *ranking* of the employers who ghost most, which
became something better the moment the numbers were pointed at the ghost score instead of at a page.

## Spec status legend

| Status | Meaning |
| --- | --- |
| 🟡 **Draft** | Written, awaiting review/approval. Implementation blocked. |
| 🟢 **Approved** | Reviewed. Implementation may begin. |
| 🔵 **Implemented** | Code merged and matches spec. |
| 🟠 **Superseded** | Replaced — see the linked change-log entry. |

| Spec | Status |
| --- | --- |
| 01 — Database Schema | 🔵 Implemented (migration `0001_init.sql` + shared Zod types) |
| 02 — Parse-Job API | 🔵 Implemented (deterministic JSON-LD + per-site adapters, no LLM) |
| 03 — Extension Architecture | 🔵 Implemented (MV3 popup + background + content + ghost overlay) |
| 04 — Dashboard UI/UX | 🔵 Implemented (Kanban board, DnD, detail dialog, analytics) |
| 05 — Testing Strategy | 🔵 Implemented (Vitest + 85% gate live) |
| 06 — Internationalization | 🔵 Implemented (web app; extension in Phase 5) |
| 07 — Design System | 🔵 Implemented ("Signal & Pipeline" tokens live; web + popup) |
| 08 — Landing Page | 🔵 Implemented (public `/`, pl/en, session-aware CTAs) |
| 09 — Abuse Protection & Rate Limiting | 🔵 Implemented (Postgres fixed-window limiter on parse + auth; migration `0004_rate_limits.sql`) |
| 10 — Ghosting Detection | 🔵 Implemented (silence timer; migrations `0006_status_changed_at.sql` + `0007_status_changed_at_trigger.sql`) |
| 11 — Manual Job Entry | 🔵 Implemented (`createJob` + `source` column; migration `0008_job_source.sql`) |
| 12 — Account Recovery | 🔵 Implemented (callback route, enumeration-safe reset, guard exemption) |
| 13 — Application Timeline & Notes | 🔵 Implemented (`job_events` + `job_notes`; migration `0009`) |
| 14 — Time-based Analytics | 🔵 Implemented (Phase 18 — pure `time-stats.ts` over the Phase 13 event log; no migration) |
| 15 — Follow-up Reminders | 🟡 Draft — blocked on a vendor/domain decision |
| 16 — More Site Adapters | 🔵 Implemented (Phase 19 — 5 boards shipped, Glassdoor dropped §6.3) |
| 17 — Failed-capture Retry Queue | 🔵 Implemented (Phase 20 — `chrome.storage.local` queue) |
| 18 — Duplicate & Repost Detection | 🔵 Implemented (Phase 21 — migration `0010_duplicates.sql`) |
| 19 — Data Export, Account Deletion & Privacy Policy | 🔵 Implemented (Phase 24 — export + Admin-API erasure + `/privacy`; no migration, the existing cascade does the work) |
| 20 — Observability | 🔵 Implemented (Phase 23 — `parse_failures` table + operator dashboard; migration `0011_parse_failures.sql`) |
| 21 — Extension Versioning & Release Discipline | 🔵 Implemented (Phase 22 — `version.ts` decoupled from `package.json`; first published `1.0.0`) |
| 22 — Closing the Quality Gate | 🔵 Implemented (Phase 25 — keyboard-drag e2e, MV3 `extension` Playwright project + popup a11y, `/preview` fixture guard; no migration) |
| 23 — The Board at Scale | 🔵 Implemented (Phase 25 — complete-but-light paged fetch + virtualized columns; migration `0013_board_indexes.sql`) |
| 24 — Momentum & Engagement Analytics | 🔵 Implemented (Phase 26 — viewer-timezone day buckets, `momentum.ts` + `outcomes.ts`; migration `0014_weekly_target.sql`) |
| 25 — Traffic Analytics & Attack Visibility | 🔵 §5 implemented (Phase 27a — Traffic panel over the limiter's own counters; no migration) · 🟡 §4 blocked on the vendor row (§4.5), the user's decision |
| 26 — Dead Ends | 🔵 Implemented — Phase 28 ([change log](../changes/2026-07-30-phase-28-dead-ends.md)) |
| 27 — The Mark: Icons, Sharing & Discovery | 🟢 Approved — implementation is Phase 29 (29a candidates → the user picks → 29b derived set); **blocks 4.4** |
| 28 — The Frame: Failure States & Response Headers | 🟢 Approved — implementation is Phase 30 |
| 29 — The Board on a Phone | 🟢 Approved — implementation is Phase 31 |
| 30 — Dates the User Sets, and Getting Things Off the Board | 🟢 Approved — implementation is Phase 32 (migration `0016`) |
| 31 — Sign-in Methods | 🟢 Approved — implementation is Phase 33; providers **decided** (email + Google + GitHub + Facebook), Facebook sequenced last |
| 32 — The Ingress Under Test | 🟢 Approved — implementation is Phase 34 (order-independent) |
| 33 — The Employer Response Signal | 🟢 Approved — implementation is Phase 35 (migration `0017`); nothing blocked |
| 35 — Reading Recruitment Email | 🟢 Approved — implementation is Phase 37 (migration `0019`); blocked outside the repo on a Cloudflare-hosted domain |

## How to change a spec

1. Branch: `spec/<topic>`.
2. Edit the spec + bump its status.
3. Add a change-log entry in [`../changes/`](../changes/) explaining **what** and **why**.
4. Link that entry in the [Architecture Log](../../claude.md#5-architecture-log).
5. Open a PR with the review checklist.
