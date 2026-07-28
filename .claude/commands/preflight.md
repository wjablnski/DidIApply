---
description: Run the full local quality gate exactly as CI does and report a pass/fail checklist — the pre-PR check.
allowed-tools: Bash, Read
---

Run the project's quality gate locally, in the same order CI runs it, and report a checklist. Stop
narrating; run the commands and show results.

```bash
npm run typecheck    # tsc --noEmit (app) + extension tsconfig
npx eslint .         # the ONLY step that catches react-hooks/purity (no new Date()/Date.now() in render, incl. Server Components)
npm run test:coverage  # unit tests + the ≥85% gate
npm run build        # production build
```

If dependencies changed this session (a `package.json` / lockfile edit), also verify the lockfile the
way CI will — it runs npm 10, local npm is 11, and a mismatch fails every CI job in ~9s:

```bash
npx --yes npm@10.9.2 install
npx --yes npm@10.9.2 ci --dry-run   # must exit 0
```

## Report

A checklist — ✅/❌ for **typecheck · lint · coverage (with the headline %) · build** (+ lockfile if
deps changed). On the first failure, show the relevant output tail (not the whole log) and the
smallest fix. If all green, say so — this is the green light to commit and open the PR.

Notes: `npm run build` and `tsc` do **not** run eslint, so never treat a green build as a green lint.
If e2e/a11y is in question, that's `npm run test:e2e` — but beware a stale `:3000` dev server making a
local a11y run look broken when it isn't.
