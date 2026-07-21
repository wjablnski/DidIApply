# 2026-07-20 — Phase 7: Auto-capture on "Apply"

- **Type:** Feature (extension) — spec + implementation
- **Spec:** [03 — Extension Architecture §12](../specs/03-extension-architecture.md#12-auto-capture-on-apply-phase-7) (+ §5 settings)
- **Phase:** 7 — One-click / auto-capture
- **Branch:** `feat/phase-7-auto-capture`
- **Breaking changes:** None. New opt-outable behavior; new settings field with a safe default.

---

## What changed

The extension now **saves a posting automatically when the user clicks "Apply"** on the job page —
no popup, no "Save this job" click — and, per the same request, **passive scanning is on by
default** so the product works with zero configuration.

### Settings (`extension/src/shared/settings.ts`)
- New field **`autoCapture`** (default **true**) — save on Apply-click.
- **`autoScan` default flipped `false → true`** — analyze job pages as you browse them.
- `mergeSettings` normalizes the new field; tests updated. Popup gains a third toggle
  (`popup.autoCapture`, pl/en).

### Live settings (`content/content-script.ts`)
A single `applySettings()` is now the one entry point for both initial load and `SETTINGS_CHANGED`
broadcasts. It scans on demand when `autoScan` is on and nothing is cached, (re)renders per
`showGhostIndicators`, and (un)wires auto-capture per `autoCapture`. **Toggles now take effect on
open tabs immediately — no reload** (previously a toggle only re-rendered stale state, so it appeared
to "do nothing" until the page was reloaded).

### Apply detection (`content/applyControl.ts` — new, pure, tested)
Deterministic layered lookup: **per-site selectors** (justjoin.it, pracuj.pl) first, then a
**Polish + English text heuristic** over candidate controls. Whole-word `\bapply\b` ensures it never
matches our own `DidIApply` overlay label.

### Capture flow
On Apply-click the content script builds the structured draft and fires **`SAVE_JOB`
fire-and-forget** — the background SW completes the POST independently, so the save **survives the
page navigating away** on Apply. A page-scoped guard saves **at most once** (re-arms on failure); we
never `preventDefault`, so the user's Apply proceeds. The button is often rendered late on SPA
boards, so a `MutationObserver` rebinds when it appears, then disconnects.

### Confirmation (`content/toast.ts` — new, pure, tested)
A self-dismissing **Shadow-DOM toast** ("Saved to DidIApply" / "Zapisano ofertę w DidIApply") from
the shared i18n catalogs, isolated from page styles.

## Why these choices

- **Zero-config core loop.** Capturing when you apply is the product's whole promise; making it the
  default (with an opt-out) removes the friction of the popup step.
- **Deterministic, decoupled detection.** Apply detection mirrors the extraction strategy (site
  adapters + heuristic fallback), stays a pure `*.ts` module under the 85% gate, and adds a board in
  one line — no third-party calls, same trust boundary (structured draft only → `/api/parse-job`).
- **Fire-and-forget through the SW** is what makes capture reliable across the navigation that an
  Apply click usually triggers.

## Verification

- `npm run typecheck` (app + ext) ✅ · `npm run test:coverage` ✅ (285 tests; ext logic **99%+**,
  repo gate ≥85%) · `npm run build:ext` ✅ · `npx eslint` ✅.
- New unit tests: `applyControl.test.ts` (site selectors, pl/en heuristic, own-overlay exclusion,
  aria/value labels, null), `toast.test.ts` (inject/remove/marker/css); `settings.test.ts` and
  `router.test.ts` updated for the new field/defaults.

## Follow-ups

- Broaden per-site apply selectors as more boards get adapters; re-bind on SPA route changes to a
  different posting (v1 relies on the popup path there).
- Consider surfacing the passive-scan score on the toolbar badge for more visible auto-scan feedback.

---

*Linked from [`claude.md` → Architecture Log](../../claude.md#5-architecture-log).*
