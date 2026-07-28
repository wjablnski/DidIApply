# DidIApply workflows (slash commands)

Project-scoped Claude Code **slash commands** (auto-discovered from `.claude/commands/`). This is the
repo's "workflows" folder: each file is a repeatable, multi-step routine — some orchestrate the
[subagents](../agents/README.md) in parallel — so a standing task runs the same way every time without
being re-typed into chat. Invoke with `/<name>`.

| Command | What it does |
| --- | --- |
| [`/audit`](audit.md) | Fans the relevant auditor subagents out **in parallel** over the current branch, then **cross-checks** their findings into one ranked go/no-go report |
| [`/research`](research.md) | Answers a codebase question with **cross-checked** multi-agent research — several `Explore` passes on independent angles, reconciled into one cited answer |
| [`/preflight`](preflight.md) | Runs the full local gate (typecheck · lint · coverage ≥85% · build, + lockfile) exactly as CI does — the pre-PR check |
| [`/worktree`](worktree.md) | Creates an isolated git **worktree + branch** so a parallel session works without colliding, and prints how to open a session in it |
| [`/new-phase`](new-phase.md) | Runs the next backlog item end-to-end under SDD — re-read backlog → spec → implement with tests → gate → change-log → PR |

## Notes

- **`/audit` and `/research` spawn subagents**, which is the expensive path — they scope to the branch
  diff and pick only the relevant agents to keep a parallel fan-out affordable. `/preflight` and
  `/worktree` spawn nothing.
- These encode the same contract as [CLAUDE.md §8](../../CLAUDE.md) (the always-loaded operating rules)
  and the [skills](../skills/README.md) (the how-to for a given kind of change) — commands are the
  *routines*, skills are the *conventions*, agents are the *reviewers*.
