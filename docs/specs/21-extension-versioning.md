# Spec 21 — Extension Versioning & Release Discipline

- **Status:** 🟢 Approved — implementation may begin
- **Phase:** 22 (Tier 4, item 4.5) — **first of the Tier 4 build phases**
- **Backlog item:** [4.5](../backlog.md#tier-4--things-a-real-saas-cannot-skip)
- **Depends on:** [Spec 03](03-extension-architecture.md) (the manifest, popup, messaging — §9.1 records this exact constraint), [Spec 02](02-api-parse-job.md) (the ingress a version rides on)
- **Related:** [Spec 20](20-observability.md) (the version is what makes a `parse_failures` row actionable), [Spec 17](17-capture-retry-queue.md) (a queued capture can be drained by a different build), [4.4](../backlog.md#tier-4--things-a-real-saas-cannot-skip) (the store rejects a non-increasing version)

---

## 1. Goal

[`manifest.config.ts`](../../extension/manifest.config.ts) sets `version: pkg.version`. The
extension's version **is the web app's `package.json` version**, and it has read `0.1.0` since Phase 5.
There is no way to say which build a user is running — in a bug report, in a failure row, anywhere.

This is harmless while every install is a hand-reloaded unpacked folder and there is exactly one of
them (the developer's). It stops being harmless the moment any of three queued items lands, and each
one is coming:

- **[4.4](../backlog.md#tier-4--things-a-real-saas-cannot-skip) — Chrome Web Store.** The store
  **rejects a non-increasing version** and pushes updates to users **silently**. "Which version are
  you on?" becomes the first question of every support thread, and `0.1.0` is the answer for everyone
  forever. And the **first published version is the one you cannot renumber** — so the scheme has to
  be right *before* the first submission, not patched after.
- **[4.2 / Spec 20](20-observability.md) — observability.** An adapter breaks on a board redesign and
  the fix reaches users only as fast as they update. Without a version **on the capture**, a
  `parse_failures` row cannot tell *broken adapter* (fix and ship) from *stale client* (a cohort on an
  old build we already fixed). The version is what makes the failure stream actionable.
- **[Spec 17](17-capture-retry-queue.md) — retry queue.** A queued capture can be drained by a build
  other than the one that wrote it. Attributing that capture correctly needs the version to travel
  *with the entry*, not be read at drain time.

[Spec 03 §9.1](03-extension-architecture.md) already recorded the constraint and left the scheme
"deliberately undecided until this is specced." This is that spec. It is sequenced **first** in Tier
4's build order because Spec 20 consumes what it produces, and because 4.4 cannot safely submit
without it.

---

## 2. The version gets its own source of truth

The fix is one decoupling: the extension version is **independent of `package.json`** and lives in
one file the release bumps.

```ts
// extension/src/shared/version.ts
/**
 * The extension's own version — deliberately NOT package.json's. The web app and
 * the extension release on different cadences; the Chrome Web Store enforces a
 * monotonic version on THIS artifact alone. Bump this in the release that ships
 * the extension, and nowhere else. Format: MAJOR.MINOR.PATCH, integers only
 * (Chrome allows 1–4 dot-separated integers 0–65535; no pre-release tags, no
 * `-beta`, or the manifest is rejected).
 */
export const EXTENSION_VERSION = '1.0.0';
```

- **[`manifest.config.ts`](../../extension/manifest.config.ts)** imports `EXTENSION_VERSION` and drops
  the `import pkg from '../package.json'` used for `version`. One source, read at build time.
- **The popup** imports the same constant and displays it (§3).
- **The content/background** attach it to the ingress payload (§4).

There is exactly one string, in one file, and everything else reads it. Changing the web app's
`package.json` no longer moves the extension's version, and vice versa — which is the whole point:
the store is versioning *this artifact*, and its version must track *this artifact's* releases.

**Why not derive it from a git tag or CI?** There is no CI publish for the extension (it is a
hand-loaded/uploaded artifact), so a build-time constant is the honest representation of "what shipped".
A derived version that depends on tooling nobody runs is a version that lies. If a publish pipeline is
ever built, it bumps this constant as its first step; the constant remains the source of truth.

---

## 3. Surfaced in the popup

A user reporting a bug must be able to read the version **without opening `chrome://extensions`** —
most users do not know that page exists. A small, unobtrusive version label in the popup footer
(`v1.0.0`, muted, mono numerals per the design system) is enough. It is not a feature; it is the
string that makes a bug report answerable.

Localisation: the label is a version string, not prose — the `v` prefix and the number need no
translation, so it is not a catalog entry. (If it is ever wrapped in "Version {v}" copy, that copy is
a catalog entry; the number stays the constant.)

---

## 4. Carried on the parse ingress

[`ParseJobRequest`](../../src/types/parse-job.ts) gains one **optional** field:

```ts
extensionVersion: z.string().optional(),   // e.g. "1.2.0"; absent on pre-Spec-21 builds
```

- **Optional, and back-compatible by construction.** A build from before this spec sends no such
  field; the server reads `undefined` and [Spec 20](20-observability.md) records `ext_version: null`.
  The ingress must **not** reject a request for lacking it — a hard requirement would break every
  existing install the instant the server deployed, which is the opposite of what a version is for.
- **Recorded, not trusted.** The server stores it in `parse_failures` (Spec 20 §2) for attribution.
  It is a self-reported diagnostic string — it gates nothing, authorises nothing, and is never used in
  a security decision. It is validated as a bounded string (a length cap) so a hostile client cannot
  use it as a storage-abuse vector, and otherwise taken as-is.
- **It travels with the queued payload.** The retry queue (Spec 17) stamps each entry with the full
  `ParseJobRequest`, so the version is captured **at enqueue time** — the build whose adapter actually
  extracted the draft. A newer build draining that entry sends the *original* version, which is the
  correct attribution: the failure belongs to the extractor, and that is the build a fix must reach
  (Spec 20 §7). This falls out for free from stamping the whole payload, and this spec's only job is
  to make sure the field is *in* the payload the queue already snapshots.

The web app's own reads of `ParseJobRequest` (validation, the route) treat the new field as the
optional diagnostic it is; nothing branches on it.

---

## 5. Release discipline (the human process this pins down)

There is no automated publish, so the process is a checklist — and it is worth writing down precisely
because the store punishes the two mistakes a checklist prevents: a **non-increasing** version (hard
reject) and a **wrong first** version (unrenumberable).

**On every extension release:**

1. Bump `EXTENSION_VERSION` — **strictly greater** than the last published value. Patch for a fix,
   minor for a feature/new adapter, major for a breaking change. It must never repeat or decrease.
2. Add a one-line change-log entry (`docs/changes/…`) naming the version and what shipped, so a
   `parse_failures` spike can be read against "what changed in 1.2.0".
3. `npm run build:ext`, load the unpacked build, sanity-check the popup shows the new version.
4. (Once 4.4 exists) upload to the Web Store; the version in the store listing is `EXTENSION_VERSION`.

**The first published version is `1.0.0`.** The scheme starts *now* (Phase 22) at `1.0.0`, replacing
the inherited `0.1.0`, so that the store's first-ever submission (4.4) carries a clean, deliberate
number rather than a leftover. `0.1.0` was never a claim about the extension; it was `package.json`
bleeding through. `1.0.0` is the first number that is actually about this artifact.

> This checklist is documentation, not code — but it is **part of the definition of done**, because
> the value of a version scheme is entirely in the discipline of bumping it. A source-of-truth
> constant nobody increments is `0.1.0` with extra steps.

---

## 6. Ordering with 4.4

**This phase lands before 4.4 submits, not after** — the backlog is explicit and the reason is
structural: the first published version cannot be renumbered, so the versioning scheme must be
correct and in place before there is a published version to be stuck with. Phase 22 (this) sets the
scheme and ships `1.0.0` as an unpacked build; 4.4 is the submission that makes `1.0.0` public.

The other direction of the same dependency: 4.4's landing-page "Add to Chrome" CTA
([Spec 08 amendment](08-landing-page.md), per backlog 4.4) needs a real store URL, which only exists
after submission. None of that is this spec — this spec only guarantees the version is honest before
any of it starts.

---

## 7. What this spec does not do

- **No auto-update logic, no update-nag UI.** The Web Store handles distribution and silent update;
  building our own is redundant and, pre-store, pointless.
- **No server-side minimum-version enforcement.** The ingress records the version; it never rejects on
  it. A "you must update" gate is a product decision with real downside (it can brick a working
  capture over a cosmetic version bump) and is explicitly out of scope — the field is diagnostic, not
  a policy lever.
- **No coupling back to `package.json`.** They are independent on purpose; a future change must not
  "simplify" them back into one, which is why §2 says why.

---

## 8. Testing (the 85% gate applies)

The moving parts here are mostly a constant and a manifest field, which are not logic. What **is**
logic and is tested:

- `ParseJobRequest` accepts a request **with** `extensionVersion` and **without** it (the
  back-compat guarantee), and rejects an over-long value (the length cap). This lives with the
  existing `parse-job` schema tests.
- Spec 20's `record.ts` already tests that a present version passes through and an absent one becomes
  `null` — the consuming side of this field.

`version.ts` (a constant), `manifest.config.ts` (build glue) and the popup label (`.tsx`) are outside
the gate, as all such glue is.

---

## 9. Definition of done

- [ ] `extension/src/shared/version.ts` — `EXTENSION_VERSION = '1.0.0'`, independent of `package.json`
- [ ] `manifest.config.ts` reads `EXTENSION_VERSION` (drops `pkg.version` for the `version` field)
- [ ] Popup footer shows the version (muted, mono), no `chrome://extensions` needed
- [ ] `ParseJobRequest` gains optional, length-capped `extensionVersion`; content/background send it
- [ ] Back-compat asserted: a request without the field still validates and is accepted
- [ ] Release checklist recorded (§5), first published version pinned at `1.0.0`
- [ ] `npm run typecheck`, `npm run test:coverage` (≥85%), `npm run build:ext` all green

**Operator actions (outside the repo):**

- [ ] From now on, bump `EXTENSION_VERSION` in the release that ships the extension (§5) — this is the
      discipline the whole spec exists to enable
