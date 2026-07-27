# Phase 22 — Extension versioning

**Date:** 2026-07-27
**Spec:** [21 — Extension Versioning & Release Discipline](../specs/21-extension-versioning.md)
**Backlog:** [4.5](../backlog.md#tier-4--things-a-real-saas-cannot-skip) — **opens Tier 4's build phases**
**Branch:** `feat/phase-22-ext-versioning`

---

## What was broken

[`manifest.config.ts`](../../extension/manifest.config.ts) set `version: pkg.version`. The extension's
version **was the web app's `package.json` version** — `0.1.0` since Phase 5, moved by web releases it
has nothing to do with, and no way to say which build a user is actually running.

Harmless while every install is one hand-reloaded folder on the developer's machine. It stops being
harmless the moment any of three queued items lands, and all three are coming ([Spec 21 §1](../specs/21-extension-versioning.md)):

- **Chrome Web Store (4.4).** A non-increasing version is a hard reject, updates ship silently, and the
  **first published number can never be renumbered** — so the scheme has to be right *before* the first
  submission, not patched after.
- **Observability (Phase 23 / Spec 20).** A `parse_failures` row cannot tell *a broken adapter* (fix
  and ship) from *a stale client* (a cohort on a build already fixed) without a version **on the
  capture**.
- **Retry queue (Phase 20 / Spec 17).** A queued capture can be drained by a build other than the one
  that extracted it; correct attribution needs the version to travel *with the entry*.

## What ships

One decoupling, in six touch-points — no migration, no dependency.

### The version gets its own source of truth

[`extension/src/shared/version.ts`](../../extension/src/shared/version.ts) exports
`EXTENSION_VERSION = '1.0.0'`, **independent of `package.json`**.
[`manifest.config.ts`](../../extension/manifest.config.ts) imports it and drops the
`import pkg from '../package.json'` it used for `version`. One string, in one file, read at build time;
changing the web app's `package.json` no longer moves the extension's version, and vice versa — which
is the whole point, because the store versions *this artifact* on *this artifact's* cadence.

Why a build-time constant and not a git tag / CI-derived version: there is no CI publish for the
extension (it is a hand-loaded/uploaded artifact), so the constant is the honest representation of
"what shipped". A version derived from tooling nobody runs is a version that lies (Spec 21 §2).

### Surfaced in the popup

[`App.tsx`](../../extension/src/popup/App.tsx) shows a muted mono `v1.0.0` footer, **outside** the auth
branch so it is visible whether or not the user is signed in. A bug reporter can read the version
**without opening `chrome://extensions`** — a page most users do not know exists. It is **not a catalog
entry**: a `v` and MAJOR.MINOR.PATCH integers need no translation (Spec 21 §3). If it is ever wrapped
in "Version {v}" prose, that prose becomes a catalog entry and the number stays the constant.

### Carried on the parse ingress — recorded, never trusted

[`ParseJobRequest`](../../src/types/parse-job.ts) gains one **optional, length-capped** field:

```ts
extensionVersion: z.string().max(32).optional(),
```

- **Back-compatible by construction.** A build from before this phase sends nothing; the server reads
  `undefined` and Spec 20 will record `ext_version: null`. The ingress must **not** reject a request for
  lacking it — a hard requirement would break every existing install the instant the server deployed,
  the opposite of what a version is for.
- **Recorded, not trusted.** It gates nothing, authorises nothing, and appears in no security decision.
  It is validated only as a bounded string so a hostile client cannot use it as a storage-abuse vector,
  and otherwise taken as-is.
- **Attached at the single assembly point.** [`buildRequest()`](../../extension/src/content/content-script.ts)
  is where every `ParseJobRequest` is built (the `CAPTURE_ACTIVE_PAGE` handler reuses it), so stamping
  the version there means it also **travels with a queued payload** for free — the retry queue (Phase
  20) snapshots the whole `ParseJobRequest`, so the version is captured *at enqueue time*, the build
  whose adapter actually extracted the draft. A newer build draining that entry sends the *original*
  version, which is the correct attribution: the failure belongs to the extractor (Spec 21 §4). No
  queue change was needed — the field simply had to be *in* the payload the queue already stamps.

### First published version pinned at `1.0.0`

The scheme starts **now** at `1.0.0`, replacing the inherited `0.1.0` (Spec 21 §5). `0.1.0` was never a
claim about the extension — it was `package.json` bleeding through. `1.0.0` is the first number that is
actually about this artifact, and it is the one number that cannot be renumbered once the store has it,
so it is chosen deliberately before there is a published version to be stuck with.

## The release checklist this pins down

There is no automated publish, so the process is a checklist — and it is **part of the definition of
done**, because a source-of-truth constant nobody increments is `0.1.0` with extra steps. On every
extension release ([Spec 21 §5](../specs/21-extension-versioning.md)): bump `EXTENSION_VERSION`
**strictly greater** than the last published value (patch/minor/major by change size), add a one-line
change-log naming the version so a `parse_failures` spike can be read against "what changed in x.y.z",
`build:ext` and sanity-check the popup, and — once 4.4 exists — upload, where the store listing version
*is* `EXTENSION_VERSION`.

## What this phase does not do

No auto-update logic or update-nag UI (the Web Store handles distribution), no server-side
minimum-version enforcement (the ingress records the version, it never rejects on it — a "you must
update" gate can brick a working capture over a cosmetic bump), and no coupling back to `package.json`
(independent on purpose). The DB column that stores the recorded value arrives with Spec 20 in Phase 23,
not here — the same rule that keeps specs from being written months early keeps the column from being
added a phase early.

## Files

| File | Change |
| --- | --- |
| `extension/src/shared/version.ts` | **New.** `EXTENSION_VERSION = '1.0.0'`, the single source of truth. |
| `extension/src/shared/version.test.ts` | **New.** Guards Chrome's format constraint (dot-separated integers, no `-beta`, ≤ 65535 per part) and the pinned first version, at the source. |
| `extension/manifest.config.ts` | Reads `EXTENSION_VERSION`; drops the `package.json` import used for `version`. |
| `extension/src/popup/App.tsx` | Muted mono `v{EXTENSION_VERSION}` footer, both auth branches. |
| `extension/src/content/content-script.ts` | `buildRequest()` stamps `extensionVersion` at the one assembly point (also covers the queued path). |
| `src/types/parse-job.ts` | `ParseJobRequest` gains optional, length-capped `extensionVersion`. |
| `src/types/parse-job.test.ts` | Accepts a request with the version, without it (back-compat), and rejects an over-long value (the cap). |

## Verification

- `npm run typecheck` ✅ · `npm run test:coverage` ✅ (954 tests, 99.19% statements) · `npm run build:ext` ✅
  (built `manifest.json` carries `"version": "1.0.0"`).
- **Operator, ongoing:** from the next extension release, bump `EXTENSION_VERSION` in the release that
  ships the extension (Spec 21 §5) — the discipline the whole phase exists to enable.
