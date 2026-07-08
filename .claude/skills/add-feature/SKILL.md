---
name: add-feature
description: Use when adding a new feature, page, route handler, or Server Action to the DidIApply Next.js app. Enforces the repo's domain-modular architecture — thin pages, fat features, Zod-validated boundaries, shadcn/ui, and the mandatory 85% test gate.
---

# Add a Next.js feature (DidIApply)

Follow the architecture in [`claude.md`](../../../claude.md) and the relevant spec in
[`docs/specs/`](../../../docs/specs/). **Read the spec before coding** (SDD).

## Where code goes

| Kind | Location |
| --- | --- |
| Route/page (thin — no business logic) | `src/app/**` |
| API route handler | `src/app/api/<name>/route.ts` |
| Feature logic, hooks, stores, pure helpers | `src/features/<domain>/**` |
| Server Actions (mutations) | `src/features/<domain>/actions.ts` (`'use server'`) |
| Shared types / Zod schemas | `src/types/**` (single source of truth) |
| Third-party init | `src/lib/**` |
| Domain-agnostic layout/UI wrappers | `src/components/shared/**` |

## Rules

1. **Thin pages, fat features.** Pages/route handlers only wire things up; logic lives in `features/**` and is unit-tested.
2. **Zod at every boundary.** Validate request payloads and DB egress/ingress with schemas from `src/types/`. Reuse existing schemas; don't redefine the shape.
3. **Mutations = Server Actions**, not client→DB writes. Reads via Server Components using the RLS-scoped server client (`src/lib/supabase/server.ts`).
4. **UI = shadcn/ui.** Never build a custom component where a shadcn one exists (see the `add-shadcn-component` skill). Dark/light must both work.
5. **Types shared, not duplicated.** If the API and a client both need a shape, define it once in `src/types/`.

## Definition of done (every change)

- [ ] New logic lives in a `features/**` (or `lib/`, `types/`) module and has **colocated tests** (`*.test.ts`).
- [ ] `npm run typecheck`, `npm run test:coverage` (**≥85%**), `npm run build`, `npx eslint .` all pass.
- [ ] If this is a *major* change (schema, API, state, new feature block): add a `docs/changes/<date>-<slug>.md` entry and link it in the [Architecture Log](../../../claude.md#5-architecture-log).
- [ ] Commit with Conventional Commits on a `feat/…`/`fix/…` branch; open a PR (see the `git-pr-workflow` memory).

## Quick reference

```bash
npm run dev            # local dev
npm run typecheck
npm run test:coverage  # enforces the 85% gate
npm run build
```
