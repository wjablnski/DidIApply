# Spec 03 — Chrome Extension Architecture

- **Status:** 🔵 Implemented (MV3 popup + background + content + overlay — Phase 5; see [change log](../changes/2026-07-09-extension-mv3.md))
- **Owner:** Extension
- **Depends on:** [02 — Parse-Job API](02-api-parse-job.md)
- **Consumed by:** —

---

## 1. Goal

A Manifest V3 Chrome Extension that lets a user, from any job posting page:

1. **Capture** the posting and send it to `/api/parse-job` (never to OpenAI directly).
2. **Save** the parsed job to their DidIApply account.
3. See a **subtle in-page "ghost" overlay** next to the title when a posting is `high_risk`.
4. **Toggle** those in-page indicators on/off from the popup — persisted in `chrome.storage.local`.

The extension is deliberately **decomposed** into small modules; no monolithic content script.

---

## 2. Components & Responsibilities

| Component | Runs in | Responsibility |
| --- | --- | --- |
| **Popup UI** | Extension popup (React + **shadcn/ui**) | Sign-in status, "Save this job", settings incl. the `Switch` toggle. Renders nothing to the page. |
| **Background service worker** | MV3 SW | The **only** network caller (`fetch /api/parse-job`). Central **message router**. Holds no secrets. |
| **Content script** | The active tab | DOM read/scan + inject/remove ghost overlays. Decomposed into utilities. Never calls the network. |
| **Shared** | All contexts | Typed message protocol (discriminated unions), storage keys, constants. |

### Content-script decomposition (no monolith)

```
content/
├── index.ts          # thin orchestrator: wire events, subscribe to messages
├── domScanner.ts     # find job title node, extract rawText/signals, strip noise
├── badgeInjector.ts  # inject / update / remove the ghost overlay element
├── overlayState.ts   # track injected nodes so they can be fully removed
└── styles.ts         # scoped CSS for the injected badge (Shadow DOM)
```

---

## 3. Message-Passing Protocol (typed discriminated unions)

All cross-context communication uses a single typed union in `shared/messages.ts`. Every message
has a `type` discriminant; there are **no untyped `any` messages**.

```ts
// Popup/Content  →  Background  (requests)
export type OutboundMessage =
  | { type: 'CAPTURE_ACTIVE_PAGE' }                            // popup asks to scrape current tab
  | { type: 'PARSE_JOB'; payload: ParseJobRequest }           // send scraped content to API
  | { type: 'SAVE_JOB'; payload: ParseJobRequest }            // parse + persist
  | { type: 'GET_SETTINGS' }
  | { type: 'SET_SETTINGS'; payload: Partial<ExtensionSettings> }
  | { type: 'GET_AUTH_STATE' };

// Background  →  Popup/Content  (responses / pushes)
export type InboundMessage =
  | { type: 'PAGE_CAPTURED'; payload: ParseJobRequest }        // content → background (scrape result)
  | { type: 'PARSE_RESULT'; payload: ParseJobResponse }
  | { type: 'SAVE_RESULT'; payload: { ok: true; jobId: string } | { ok: false; error: string } }
  | { type: 'SETTINGS_CHANGED'; payload: ExtensionSettings }   // broadcast to content scripts
  | { type: 'AUTH_STATE'; payload: { signedIn: boolean; email?: string } }
  | { type: 'ERROR'; payload: { code: string; message: string } };
```

- A small `sendMessage<TReq, TRes>()` helper wraps `chrome.runtime.sendMessage` with types.
- `ParseJobRequest` / `ParseJobResponse` are **imported from the shared `src/types/`** contract
  (single source of truth with the API — see [Spec 02 §4](02-api-parse-job.md#4-request--response-contracts-zod)).

---

## 4. Data Flow

### 4.1 Save a job (popup-initiated)

```
Popup ── CAPTURE_ACTIVE_PAGE ──▶ Background
                                   │ chrome.tabs.sendMessage
                                   ▼
                               Content(domScanner) ── PAGE_CAPTURED ──▶ Background
                                                                         │ fetch POST /api/parse-job
                                                                         ▼
                                                                     Next.js API (LLM + ghost)
                                                                         │
                               Background ◀── ParseJobResponse ─────────┘
                                   │ SAVE_RESULT
                                   ▼
                                 Popup (toast: saved + ghost band)
```

### 4.2 Passive in-page ghost analysis

```
Content(domScanner) detects a job page
   → PAGE_CAPTURED (persist:false) → Background → /api/parse-job
   → PARSE_RESULT(band) → Content(badgeInjector) injects overlay IF band === 'high_risk' AND settings.showGhostIndicators
```

---

## 5. Settings & `chrome.storage.local`

```ts
export interface ExtensionSettings {
  showGhostIndicators: boolean; // default true
  autoScan: boolean;            // passively analyze pages, default false
}
export const SETTINGS_KEY = 'didiapply.settings';
```

- Read/written only via a typed `settingsStore.ts` wrapper (`get`, `set`, `subscribe`).
- On any change, the background broadcasts `SETTINGS_CHANGED` to all content scripts.

---

## 6. Feature Toggle behavior (critical)

The popup exposes a **shadcn/ui `Switch`** bound to `showGhostIndicators`:

- **Enabled → disabled:** background broadcasts `SETTINGS_CHANGED`; every content script calls
  `badgeInjector.removeAll()` **immediately**, fully removing injected overlay nodes (tracked in
  `overlayState.ts`) — not just visually hiding them.
- **Disabled → enabled:** content scripts re-inject overlays for any page currently known to be
  `high_risk` (re-run passive scan if `autoScan`).

> Requirement: while the toggle is off, **zero** DidIApply DOM nodes remain on the page.

---

## 7. Ghostbuster Overlay

- Injected next to the detected job-title node located by `domScanner.ts`.
- Rendered inside a **Shadow DOM** host to isolate styles from the host page (avoids CSS collisions;
  keeps our markup identifiable/removable).
- Subtle "ghost" icon + accessible `title`/`aria-label` describing the risk (e.g. "High ghosting
  risk — reposted frequently"). Clicking opens the popup / dashboard job view.
- Injected **only** when `band === 'high_risk'` **and** `settings.showGhostIndicators === true`.

---

## 8. Security Model

- **No secrets in the extension.** No OpenAI key, no Supabase service-role key — ever.
- The extension authenticates to the API using the **user's Supabase session**; `/api/parse-job`
  does the privileged LLM + DB work server-side (see [Spec 02 §3](02-api-parse-job.md#3-authentication)).
- `host_permissions` are scoped; `content_security_policy` forbids remote code.
- The content script sends only the **minimum** page content needed and pre-strips `<script>`/`<style>`.

---

## 9. Manifest (MV3) — key entries (illustrative)

```jsonc
{
  "manifest_version": 3,
  "name": "DidIApply",
  "action": { "default_popup": "popup.html" },
  "background": { "service_worker": "background.js", "type": "module" },
  "content_scripts": [{ "matches": ["<job-board hosts>"], "js": ["content.js"], "run_at": "document_idle" }],
  "permissions": ["storage", "activeTab", "scripting"],
  "host_permissions": ["https://<didiapply-domain>/*"]
}
```

---

## 10. Internationalization (i18n)

Per [Spec 06 — Internationalization](06-internationalization.md), the extension is **Polish-first**
and shares the web app's message tree rather than forking translations:

- The popup (React + shadcn/ui) renders every string from the **shared `pl.json` / `en.json`
  catalogs** via a `use-intl`-compatible provider — no duplicate copy, same namespaces.
- Locale is read/written through **`chrome.storage.sync`** (mirroring the settings toggle above),
  defaulting to `pl`; the injected Shadow-DOM ghost overlay reads the same value so in-page badges
  match the user's language.
- Adding a locale stays a JSON-plus-array change (Spec 06 §8) — no popup or content-script edits.

---

## 11. Acceptance Criteria

- [ ] All messages flow through the typed `OutboundMessage`/`InboundMessage` unions — no `any`.
- [ ] Content script is split into the modules in §2 (no single mega-file).
- [ ] Toggling `showGhostIndicators` off removes **all** injected nodes immediately from every tab.
- [ ] The extension makes **no** direct request to OpenAI; the only external POST is to `/api/parse-job`.
- [ ] Popup is built entirely from **shadcn/ui** components (incl. `Switch`), dark/light compatible.
- [ ] Settings persist across browser restarts via `chrome.storage.local`.
- [ ] Popup strings come from the shared i18n catalogs (Polish default); no hardcoded UI literals.
