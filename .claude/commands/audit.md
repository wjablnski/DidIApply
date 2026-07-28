---
description: Fan the auditor subagents out in parallel over the current branch (or a named scope) and cross-check their findings into one go/no-go report.
argument-hint: "[scope — e.g. a file, a feature dir, or a PR number; default: branch diff vs main]"
allowed-tools: Bash, Read, Grep, Glob, Agent
---

Run a **cross-checked, multi-agent audit**. `$ARGUMENTS` may narrow the scope; if empty, audit the
current branch against `main`.

## 1. Establish the scope

```bash
git fetch origin main --quiet
git diff --stat origin/main...HEAD
```

Read the changed-file list. Decide **which auditors are relevant** — don't spawn all five if the change
is narrow (cost matters here; the user is cost-sensitive):

- touches auth / Server Actions / API routes / Supabase clients / migrations → **security-auditor**
- implements or changes a spec'd feature → **spec-auditor**
- adds or changes logic → **test-auditor**
- touches UI copy / catalogs → **i18n-auditor**
- adds or restyles any surface → **design-system-auditor**

When in doubt for a pre-merge audit, run all five.

## 2. Fan out — in parallel

Spawn the chosen auditors **in a single message** (multiple `Agent` calls at once, `subagent_type` =
the agent name), each given the same scope. Do **not** run them one at a time — the point is
independent, concurrent passes. Let them default to `sonnet`; if the user asked for a deep pre-release
pass, pass `model: "opus"`.

## 3. Cross-check and synthesize

When they return, **reconcile** rather than concatenate:

- **Corroboration** — where two agents flag the same file/line, merge into one finding and mark it
  higher-confidence.
- **Conflict** — where they disagree (one says safe, one says not), surface the disagreement explicitly
  and adjudicate by reading the code yourself; do not silently drop either view.
- **De-dupe and rank** — one list, most-severe first (CRITICAL → LOW), each with `file:line`, the
  concrete failure scenario, and the fix.
- **Verify before amplifying** — spot-check the most severe findings against the actual code so a
  confident-but-wrong agent claim doesn't reach the user as fact.

## 4. Report

Output **one** consolidated report: the ranked findings, then a single verdict — **SAFE TO MERGE** or
**CHANGES REQUIRED** — and, if the latter, the shortest path to green. Note which auditors ran and
which were skipped (and why). If everything is clean, say so plainly.

Do **not** fix anything in this command — an audit reports. Offer to apply the fixes as a follow-up.
