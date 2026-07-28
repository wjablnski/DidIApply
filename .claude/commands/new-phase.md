---
description: Start the next backlog phase end-to-end under Spec-Driven Design — re-read the backlog, spec if needed, implement with tests, run the gate, write the change-log, and open the PR.
argument-hint: "[optional: a specific tier/item, e.g. 6.1 — otherwise the next unstarted item]"
allowed-tools: Bash, Read, Grep, Glob, Edit, Write, Agent
---

Take the next phase from backlog to open PR, following this repo's Spec-Driven Design and Git flow. If
`$ARGUMENTS` names an item, do that one; otherwise pick the next unstarted item in the active tier.

## 1. Re-read the backlog first (its own rule)

Read [`docs/backlog.md`](../../docs/backlog.md) now — shipping the previous phase changes what the next
one should be, and the file says to re-read before starting a tier. Identify the item, its tier, and
whether that tier is specced.

## 2. Spec before code (SDD — non-negotiable)

- If a spec exists in [`docs/specs/`](../../docs/specs/), read it in full.
- If the tier is **unspecced by design** (Tiers 5–6 are), **write the spec first** as a new
  `docs/specs/NN-<slug>.md`, in the house style, hanging the phase off its one governing decision. If
  the item hides a real product/vendor/direction choice that's the user's to make (e.g. Tier 2.3's
  email vendor), **stop and ask** rather than guessing — that is a genuine decision seam.
- No production code before the spec is written.

## 3. Implement (thin pages, fat features)

Apply the project skills (`add-feature`, `add-shadcn-component`, `supabase-data-access`,
`chrome-extension-mv3`, `design-system`, `write-tests`). Logic goes in `features/**` with **colocated
tests**; pages stay thin; boundaries are Zod-validated; UI is shadcn on the design tokens; copy lands in
**both** catalogs. Honor every security invariant in [CLAUDE.md §8](../../CLAUDE.md).

## 4. Gate — must be green before the PR

Run `/preflight` (typecheck · lint · coverage ≥85% · build; lockfile check if deps changed). Consider
`/audit` for anything touching auth, migrations, or a spec'd invariant.

## 5. Paper trail

Write `docs/changes/<date>-<slug>.md`, link it in the CLAUDE.md Architecture Log, add the roadmap
bullet, and flip the backlog status to ✅ (record any deliberately-left-open item, as the repo does).

## 6. Branch → commits → PR (don't ask — just run it)

Branch from `main` (`feat/…`), atomic Conventional Commits (trailer:
`Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>`), push, open a PR with a detailed body, a
review checklist, and the change-log link. **The user squash-merges and deletes the branch** — do not
blind-merge to `main` unless they've said to this session. Then `git checkout main && git pull` before
the next phase.

Keep momentum across clearly-queued, specced items — don't stop between them for confirmation. Pause
only at a genuine decision seam (a user choice, an unspecced fork, anything hard to reverse).
