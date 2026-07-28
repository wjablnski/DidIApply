---
description: Answer a codebase/architecture question with cross-checked, multi-agent research — fan several Explore agents out on independent angles, then reconcile into one grounded answer.
argument-hint: "<question to research>"
allowed-tools: Bash, Read, Grep, Glob, Agent
---

Research this question thoroughly and **cross-check** the result: **$ARGUMENTS**

The goal is a single, grounded answer with `file:line` citations — arrived at by independent passes
that corroborate each other, not one linear skim that can miss or misread.

## 1. Decompose

Break the question into **2–4 independent angles** — different areas, layers, or naming conventions
where the answer could live (e.g. "the API route + its Zod schema", "the DB migration + RLS policy",
"the extension side", "the tests that pin the behavior"). Angles should overlap a little on purpose, so
their findings can confirm one another.

## 2. Fan out — in parallel

Spawn one **`Explore`** agent per angle **in a single message** (multiple `Agent` calls at once). Give
each a precise brief and tell it to return **conclusions with `file:line` citations**, not file dumps.
Use `Explore` for read-only search fan-out; reach for `general-purpose` only if an angle needs to run
commands or trace multi-step logic.

## 3. Reconcile

When they return:

- **Corroborate** — where two agents independently land on the same code, that's high-confidence; state
  it as settled.
- **Contradict** — where they disagree, do **not** average them. Open the cited files yourself and
  determine which is right; report what the disagreement was and how you resolved it.
- **Gap** — where only one agent found something load-bearing, verify it directly before relying on it.

## 4. Answer

Give **one** synthesized answer: the direct response first, then the evidence (`file:line`), then any
caveats or open questions the passes surfaced. Distinguish what you **verified in the code** from what
is inference. If the passes couldn't settle it, say so and name the one file a human should open.

This command is read-only — it explains, it does not change code.
