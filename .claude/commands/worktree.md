---
description: Create an isolated git worktree + branch so a parallel Claude session can work without colliding with this one, then print how to open a session in it.
argument-hint: "<slug> (short kebab name for the branch/dir, e.g. tier5-keyboard-drag)"
allowed-tools: Bash, Read
---

Set up an **isolated git worktree** for parallel work on `$ARGUMENTS`. A worktree is a second working
directory backed by the same `.git`, checked out to its own branch — so two Claude sessions (this one
and another) edit different files on different branches and never clobber each other. Use this whenever
work wants its own branch and could run alongside something else.

## Do this

Let `SLUG=$ARGUMENTS` (fall back to asking for a slug if empty). Branch names follow the repo
convention (`feat/…`, `fix/…`, `spec/…`, `docs/…`) — pick the right prefix for the work.

```bash
# 1. Branch from an up-to-date main, into a sibling directory (NOT inside this repo).
git fetch origin main --quiet
git worktree add ../DidIApply-$SLUG -b feat/$SLUG origin/main

# 2. Carry over the gitignored env files (they are not tracked, so the new tree has none).
cp .env* ../DidIApply-$SLUG/ 2>/dev/null || true

# 3. Give it its own node_modules (worktrees share .git, not working files).
#    Use CI's npm so the lockfile check stays honest.
( cd ../DidIApply-$SLUG && npx --yes npm@10.9.2 ci )
```

Then confirm it's live: `git worktree list`.

## Tell the user how to use it

Print the absolute path (`.../Desktop/DidIApply-$SLUG`) and: **open a new Claude Code chat / terminal
with that folder as the working directory** — that session works the isolated branch; this one keeps
`main` (or its own branch). Nothing they do collides.

## Caveats to state (they bite in parallel)

- **Dev server / e2e:** both worktrees' `npm run dev` bind `:3000`. Run the second on another port
  (`npm run dev -- -p 3001`), and remember a stale `:3000` server makes a local a11y run look broken.
- **Migrations from ONE worktree only.** `npm run db:push` targets the single linked remote; pushing
  the same migration from two trees double-applies. Keep DB work in the main checkout; if a worktree
  truly needs it, `npx supabase link` there first and dry-run.
- **One branch per worktree** — you cannot check the same branch out in two trees. Branch each unit of
  work from `main` (avoid stacking; see the `stacked-pr-squash-merge` memory).

## Cleanup (after the branch merges)

```bash
git worktree remove ../DidIApply-$SLUG      # add --force if it refuses over untracked files
git branch -d feat/$SLUG                     # if not already gone with the PR
```

**Subagent alternative:** for a short isolated task you want *this* session to run rather than a
separate chat, the Agent tool's `isolation: "worktree"` gives the subagent its own auto-cleaned
worktree — no manual setup or teardown. Use a full worktree (above) for human-driven parallel sessions;
use `isolation: "worktree"` for an agent you spawn.
