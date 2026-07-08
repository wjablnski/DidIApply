---
name: chrome-extension-mv3
description: Use when building or changing the DidIApply Chrome extension (Manifest V3) — popup, background service worker, or content script. Enforces typed discriminated-union messaging, a decomposed content script, the chrome.storage settings toggle, the Shadow-DOM ghost overlay, and the no-secrets security model per Spec 03.
---

# Chrome extension (MV3) — DidIApply

Build strictly to [Spec 03](../../../docs/specs/03-extension-architecture.md). The extension lives
under `extension/` (separate from the Next.js `src/`).

## Structure (no monoliths)

```
extension/src/
├── popup/       # shadcn/ui popup (Switch toggle, quick-save)
├── background/  # MV3 service worker: the ONLY network caller + message router
├── content/     # decomposed: domScanner.ts, badgeInjector.ts, overlayState.ts, styles.ts, index.ts
└── shared/      # typed message protocol + storage keys
```

## Hard rules

1. **No secrets, ever.** No OpenAI key, no Supabase service-role key. The extension pipes page content
   to `/api/parse-job` using the user's session; the server does the LLM + DB work.
2. **Only the background worker makes network calls.** Popup/content talk to it via messages.
3. **Typed messages only.** Use the `OutboundMessage`/`InboundMessage` discriminated unions from
   `shared/messages.ts`. No `any`. Reuse `ParseJobRequest`/`ParseJobResponse` types from the app's
   `src/types/` (single source of truth).
4. **Content script decomposed** into small utilities (scan DOM, inject/remove badge, track nodes).
   It never calls the network.
5. **Ghost overlay** renders inside a **Shadow DOM**, injected next to the job title, only when
   `band === 'high_risk'` **and** `settings.showGhostIndicators === true`.
6. **Settings toggle:** `showGhostIndicators` in `chrome.storage.local`. Turning it **off** must
   **immediately remove all injected DOM nodes** from every tab (not just hide them); the background
   broadcasts `SETTINGS_CHANGED`.

## Definition of done

- [ ] All messages flow through the typed unions; no untyped messages.
- [ ] Only external POST is to `/api/parse-job`; no direct OpenAI call.
- [ ] Toggling the switch off leaves zero DidIApply nodes on the page.
- [ ] Popup built entirely from shadcn/ui, dark/light compatible.
- [ ] Logic (message routing, scoring interpretation, DOM scanning helpers) is unit-tested (85% gate).
