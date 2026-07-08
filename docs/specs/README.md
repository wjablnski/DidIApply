# DidIApply — Specification Index

This directory holds the **authoritative technical specifications** for DidIApply. Per our
[Spec-Driven Design](../../claude.md#3-architectural-principles) rule, **no production code is
written before the relevant spec here exists and is approved.**

## Reading order

1. **[01 — Database Schema](01-database-schema.md)** — the data model everything else references.
2. **[02 — Parse-Job API](02-api-parse-job.md)** — how raw pages become structured, scored jobs.
3. **[03 — Extension Architecture](03-extension-architecture.md)** — how the browser client captures pages and renders ghost indicators.
4. **[04 — Dashboard UI/UX](04-dashboard-ui-ux.md)** — how users manage jobs on the Kanban board.

## Spec status legend

| Status | Meaning |
| --- | --- |
| 🟡 **Draft** | Written, awaiting review/approval. Implementation blocked. |
| 🟢 **Approved** | Reviewed. Implementation may begin. |
| 🔵 **Implemented** | Code merged and matches spec. |
| 🟠 **Superseded** | Replaced — see the linked change-log entry. |

| Spec | Status |
| --- | --- |
| 01 — Database Schema | 🟡 Draft |
| 02 — Parse-Job API | 🟡 Draft |
| 03 — Extension Architecture | 🟡 Draft |
| 04 — Dashboard UI/UX | 🟡 Draft |

## How to change a spec

1. Branch: `spec/<topic>`.
2. Edit the spec + bump its status.
3. Add a change-log entry in [`../changes/`](../changes/) explaining **what** and **why**.
4. Link that entry in the [Architecture Log](../../claude.md#5-architecture-log).
5. Open a PR with the review checklist.
