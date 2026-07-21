# DidIApply project skills

These are **project-scoped Claude Code skills** (auto-discovered from `.claude/skills/`). They encode
this repo's conventions so any Claude session applies them consistently. Each skill is a directory
with a `SKILL.md` (name + description + instructions).

| Skill | Use it when… |
| --- | --- |
| [`add-feature`](add-feature/SKILL.md) | Adding a Next.js feature, page, route handler, or Server Action |
| [`add-shadcn-component`](add-shadcn-component/SKILL.md) | Adding/composing shadcn/ui components (dashboard or popup) |
| [`supabase-data-access`](supabase-data-access/SKILL.md) | Reading/writing Supabase data or writing a migration |
| [`chrome-extension-mv3`](chrome-extension-mv3/SKILL.md) | Building/changing the MV3 Chrome extension |
| [`design-system`](design-system/SKILL.md) | Building/restyling any UI (page, component, popup) on-brand — tokens + patterns (Spec 07) |
| [`write-tests`](write-tests/SKILL.md) | Writing Vitest unit tests or Playwright e2e tests |

All skills reinforce the two non-negotiables: **spec-driven design** (read `docs/specs/` first) and the
**≥85% test-coverage gate**. Invoke one explicitly with `/<skill-name>` or let it trigger from its
description.
