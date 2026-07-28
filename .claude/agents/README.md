# DidIApply subagents

Project-scoped Claude Code **subagents** (auto-discovered from `.claude/agents/`). Each is a focused,
**read-only auditor** grounded in this repo's actual invariants — one domain per agent, so several can
run in parallel and their findings can be cross-checked. They report; they do not edit.

| Agent | Reviews… |
| --- | --- |
| [`security-auditor`](security-auditor.md) | The non-negotiable security invariants — service-role usage, deletion-id-from-session, secrets, RLS/Zod boundaries, auth-response uniformity, `parse_failures` / `user_roles` shapes |
| [`spec-auditor`](spec-auditor.md) | SDD fidelity — every spec-mandated behavior present, nothing un-specced smuggled in, change-log linked |
| [`test-auditor`](test-auditor.md) | The ≥85% gate, colocated tests for new logic, meaningful (not smoke) assertions, pinned spec edge cases |
| [`i18n-auditor`](i18n-auditor.md) | en/pl catalog key parity, no hardcoded user-facing copy, ICU placeholder consistency |
| [`design-system-auditor`](design-system-auditor.md) | "Signal & Pipeline" — tokens not hex, no gradients, the ghost trio reserved for risk, both themes, mono numerals |

## How to run them

- **Orchestrated (recommended):** `/audit` fans the relevant auditors out in parallel over the current
  branch diff and cross-checks their findings into one go/no-go report. See
  [`.claude/commands/audit.md`](../commands/audit.md).
- **Directly:** ask for one by name (e.g. *"use the security-auditor on the deletion action"*) or via
  the Agent tool with `subagent_type: "security-auditor"`.

## Conventions

- **Read-only.** Auditors have `Read`/`Grep`/`Glob` (+ `Bash` where they run the gate) and never write
  code — findings come back to the orchestrating session, which decides and edits.
- **Model.** They default to `sonnet` to keep a parallel fan-out affordable. Bump to opus for a deep
  pre-release pass by passing `model: "opus"` on the Agent call.
- **Scope.** Each defaults to the branch diff against `main`; narrow it in the request when you only
  care about one file or feature.
- **Honest results.** A clean audit is a valid result — the agents are told not to manufacture findings
  to look thorough.
