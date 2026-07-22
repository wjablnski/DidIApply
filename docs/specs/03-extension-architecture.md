# Spec 03 — Chrome Extension Architecture

- **Status:** 🔵 Implemented (MV3 popup + background + content + overlay — Phase 5; see [change log](../changes/2026-07-09-extension-mv3.md))
- **Owner:** Extension
- **Depends on:** [02 — Parse-Job API](02-api-parse-job.md)
- **Consumed by:** —

---

## 1. Goal

A Manifest V3 Chrome Extension that lets a user, from any job posting page:

1. **Capture** the posting (deterministic client-side extraction) and send the structured draft to `/api/parse-job` — never to any third-party service.
2. **Save** the parsed job to their DidIApply account — either explicitly from the popup, or
   **automatically when they click "Apply"** on the posting (auto-capture, §12).
3. See a **subtle in-page "ghost" overlay** next to the title when a posting is `high_risk`.
4. **Toggle** those in-page indicators, passive scanning, and auto-capture on/off from the popup —
   persisted in `chrome.storage`.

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
├── content-script.ts # thin orchestrator: build a structured draft, scan signals, wire messages
├── extractors/       # deterministic extraction (Spec 02 §5) — no LLM
│   ├── extract.ts    #   orchestrator: Tier 1 JSON-LD → Tier 2 adapter → ExtractedJobDraft
│   ├── jsonLd.ts     #   schema.org JobPosting JSON-LD mapper
│   ├── dom.ts        #   shared adapter helpers (selectors, salary text)
│   └── adapters/     #   per-site adapters (justjoin.it, pracuj.pl) + hostname registry
├── domScanner.ts     # locate the job-title node + scrape ghost signals (posted date, applicants)
├── badgeInjector.ts  # inject / update / remove the ghost overlay element
├── overlayState.ts   # track injected nodes so they can be fully removed
├── styles.ts         # scoped CSS for the injected badge (Shadow DOM)
├── applyControl.ts   # detect the page's "Apply" control (per-site + text heuristic) — §12
└── toast.ts          # Shadow-DOM save-confirmation toast for auto-capture — §12
```

> **Extraction is client-side and deterministic (Spec 02, deterministic revision).** The content
> script builds a structured **`ExtractedJobDraft`** on the page — Tier 1 schema.org `JobPosting`
> JSON-LD, then a Tier 2 per-site adapter — and sends *that* (plus scraped `signals`) as the
> `ParseJobRequest`. It no longer ships raw page text/HTML. If neither tier yields a `title` **and**
> `company`, the content script does not offer to save (replies `ERROR`).

---

## 3. Message-Passing Protocol (typed discriminated unions)

All cross-context communication uses a single typed union in `shared/messages.ts`. Every message
has a `type` discriminant; there are **no untyped `any` messages**.

```ts
// Popup/Content  →  Background  (requests)
export type OutboundMessage =
  | { type: 'CAPTURE_ACTIVE_PAGE' }                            // popup asks to scrape current tab
  | { type: 'PARSE_JOB'; payload: ParseJobRequest }           // send scraped content to API
  | { type: 'SAVE_JOB'; payload: ParseJobRequest }            // parse + persist (popup OR content auto-capture)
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
                                                                     Next.js API (validate draft + ghost)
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
  showGhostIndicators: boolean; // inject the in-page overlay, default true
  autoScan: boolean;            // passively analyze pages, default true
  autoCapture: boolean;         // save on Apply-click (§12), default true
}
export const SETTINGS_KEY = 'didiapply.settings';
```

- Read/written only via a typed `settingsStore.ts` wrapper (`get`, `set`, `subscribe`).
- On any change, the background broadcasts `SETTINGS_CHANGED` to all content scripts, which
  re-apply them **live** — no page reload. A single `applySettings()` in the content script is the
  one entry point for both initial load and toggles: it scans on demand when `autoScan` is on and no
  result is cached, (re)renders per `showGhostIndicators`, and (un)wires auto-capture per `autoCapture`.
- **`autoScan` and `autoCapture` default ON** so the product works with zero configuration: pages are
  analyzed as you browse and postings are saved when you apply. Both remain user-toggleable.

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

- **No secrets in the extension.** No Supabase service-role key — ever. (There is no LLM/OpenAI key
  anywhere in the product; extraction is deterministic and local.)
- The extension authenticates to the API using the **user's Supabase session**; `/api/parse-job`
  does the privileged DB work server-side (see [Spec 02 §3](02-api-parse-job.md#3-authentication)).
- `host_permissions` are scoped; `content_security_policy` forbids remote code.
- The content script sends only the **structured draft fields** (never the raw page body).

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

### 9.1 Versioning — currently borrowed, and it will not hold

`manifest.config.ts` sets `version: pkg.version`, so the extension's version **is the web app's**. It
has read `0.1.0` since Phase 5 and through every phase since, which means today there is **no way to
say which build a user is running** — not in the popup, not in a bug report, not in a support reply.

That is tolerable only because the extension is unpublished and every install is a local unpacked
folder someone reloads by hand. Three things change that, and all three are queued:

- **The Chrome Web Store** (backlog 4.4) rejects an upload whose version is not strictly greater than
  the last, and users receive updates silently — so "which version broke it?" becomes the first
  question of every report, and the answer has to exist.
- **Adapters rot** (§7 of [Spec 16](16-site-adapters.md), backlog 4.2). When a board redesigns, the
  fix ships in the extension and reaches users only as fast as they update. Without a version on the
  capture, a `parse_failures` row cannot distinguish *the adapter is broken* from *this user is three
  releases behind*.
- **The retry queue** ([Spec 17](17-capture-retry-queue.md)) persists captures across updates, so a
  queued entry can be drained by a build that is not the one that wrote it.

The shape this should take is **not decided here** — it is [backlog 4.5](../backlog.md), to be specced
when its phase begins. What is decided is the constraint: whatever scheme is chosen, the extension
gets a version **of its own**, independent of `package.json`, bumped by the release that ships it, and
legible to the user without opening `chrome://extensions`.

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
- [ ] The extension makes **no** request to any third-party service; the only external POST is to `/api/parse-job`.
- [ ] Popup is built entirely from **shadcn/ui** components, dark/light compatible.
- [ ] Settings persist across browser restarts via `chrome.storage`.
- [ ] Popup strings come from the shared i18n catalogs (Polish default); no hardcoded UI literals.
- [ ] Toggling **any** setting takes effect on already-open tabs **live** (no page reload) — §5.
- [ ] With `autoCapture` on, clicking the detected Apply control **saves the posting (persisted)
      without opening the popup** and shows a brief in-page confirmation — §12.
- [ ] Auto-capture never binds to DidIApply's own injected nodes and saves **at most once** per
      Apply-click; a failed save re-arms for a retry.

---

## 12. Auto-capture on Apply (Phase 7)

**Goal:** when the user commits to a posting by clicking its **Apply** control, DidIApply saves it to
their board automatically — no popup, no "Save this job" click. This is the product's core capture
path; the popup save (§4.1) remains as the manual fallback.

### 12.1 Detecting the apply control — `content/applyControl.ts` (pure, tested)

A deterministic, layered lookup mirroring the extraction strategy (Spec 02 §5):

1. **Per-site selectors first.** A small `host → selectors[]` map targets each known board's apply
   button/link (justjoin.it, pracuj.pl, linkedin.com). Adding a board is a one-line change.
2. **Language-aware text heuristic fallback.** Otherwise scan candidate controls
   (`button, a[href], [role="button"], input[type=submit|button]`) and match the first whose
   accessible label (aria-label > input value > text) reads as an apply action in **Polish or
   English** (`aplikuj`, `złóż aplikację`, `wyślij zgłoszenie`, `apply`, `easy apply`,
   `submit application`, …). The pattern requires whole-word `\bapply\b`, so it never matches our own
   `DidIApply` overlay label.

`findApplyControl(root, host)` returns the control or `null`. All of this is pure DOM querying —
unit-tested under the coverage gate; no chrome/network.

### 12.2 Capture flow — `content-script.ts` (glue)

```
document click listener (capture phase) ─ attached ONCE at script start, before any await
        user clicks Apply (or anything inside it)
              │  findApplyAncestor(event.target, host) → is this an apply control?
              │  gated by the autoCaptureEnabled flag; one-shot guard per posting
              ▼
   buildRequest() ── SAVE_JOB ──▶ Background SW ── POST /api/parse-job (persist:true) ──▶ board
              │
              ▼  (best-effort, does not block the click / navigation)
   in-page toast: saved / failed (Shadow-DOM, self-dismissing)
```

- **Delegation, not binding.** The listener is delegated on `document` rather than attached to the
  apply element. Boards are SPAs that re-render (replacing any bound node), render the button late,
  and often show several apply controls (sticky bar + inline) — delegation is immune to all three.
- **Never gated behind async work.** The listener is attached synchronously at script start and the
  `autoCapture` setting only flips a flag. Ordering matters: when the wiring sat *after* `await
  runScan()`, a slow or rejected scan delayed or entirely skipped it, so auto-capture silently never
  armed. Settings/scan failures must never be able to disable capture.
- **Survives navigation.** Apply often navigates away or opens an external ATS, so the save is
  **fire-and-forget**: the message is handed to the background SW, which completes the POST
  independently of the (possibly torn-down) content script. We never `preventDefault` — the user's
  Apply proceeds unhindered.
- **At-most-once.** A `captured` guard prevents double-saves from repeat clicks; a failed save
  re-arms it so a retry can succeed.
- **Always reports.** The toast fires on **success and failure** (`popup.autoCaptured` /
  `popup.autoCaptureFailed`). Silence is indistinguishable from a feature that isn't wired at all,
  which is exactly how the original defect presented.
- **SPA job switches.** The content script is injected once, so a `popstate` listener plus a 1s URL
  poll resets the cached scan and the one-shot guard whenever the open posting changes without a
  navigation (LinkedIn's `/jobs/search/?currentJobId=…`, offer lists).

### 12.3 Consent & privacy

- Auto-capture is a **user-visible toggle** in the popup (default **on**, per the product decision to
  work zero-config); turning it off fully unbinds the listener and observer.
- It reuses the existing `SAVE_JOB` path and trust boundary — the extension still sends only the
  **structured draft** to `/api/parse-job` (§8), never raw page HTML, and talks to no third party.

### 12.4 Known limitations / follow-ups

- Apply detection is best-effort on unknown boards (text heuristic only) and per-site on known ones;
  new boards get an adapter entry as they're added.
- SPA job switches are detected by URL change (§12.2). A board that swaps the open posting *without*
  changing the URL would still serve the previous scan.
