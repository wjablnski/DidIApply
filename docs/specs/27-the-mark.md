# Spec 27 — The Mark: Icons, Sharing & Discovery

- **Status:** 🟢 Approved — implementation is Phase 29 (two stages, 29a → 29b)
- **Phase:** 29 (Tier 8, item 8.3)
- **Backlog items:** [8.3](../backlog.md#tier-8--the-things-no-spec-was-ever-written-for) — **blocks 4.4**
- **Depends on:** [Spec 07](07-design-system.md) (the mark is a design-system artefact: tokens, no gradients, both themes), [Spec 21](21-extension-versioning.md) (the manifest is a built artefact, not a literal)
- **Related:** [Spec 08](08-landing-page.md) (the public surface a shared link lands on), [Spec 20 §6](20-observability.md) (`/admin/observability` answers **404 not 403** so it stays unenumerable — a sitemap must not undo that), [Spec 12](12-account-recovery.md) (`/reset-password/confirm` carries a live credential and must never be crawled)

---

## 1. Goal

The product is invisible everywhere it is seen **before** it is used.

> A user installs the extension and gets a **grey puzzle piece** in the toolbar of a product whose
> entire interaction model is "click the thing in the toolbar". `extension/manifest.config.ts`
> declares no `icons` and no `action.default_icon`; `extension/public/` and `extension/src/assets/`
> do not exist.

> A user pins the tab and gets **Next.js's default favicon**. `src/app/favicon.ico` was never
> replaced; `public/` still holds `next.svg`, `vercel.svg`, `globe.svg`, `window.svg`, `file.svg`.

> A user shares the link and gets a **bare grey card** — no `opengraph-image` exists, so a product
> whose landing page was built as Phase 9 arrives in a chat window as a URL and a title.

> A search engine gets **no guidance at all** — no `sitemap.ts`, no `robots.ts` — so the public
> surface (`/`, `/privacy`, `/login`) is uncrawled while `/preview`, `/dashboard` and
> `/admin/observability` are not disallowed.

| Item | Deliverable |
| --- | --- |
| 29a | **3–4 candidate marks**, drawn in-repo, presented at the sizes they will really be seen and in both themes. **The user picks one.** |
| 29b | The full derived asset set: web icons, extension icons, a generated OG image, `sitemap.ts`, `robots.ts` |

**This is the item that unblocks backlog 4.4.** The Chrome Web Store requires a 128×128 icon; the
manifest declares none, so the submission cannot be assembled — and store review has lead time
nobody in this repo controls.

---

## 2. The one decision this spec hangs off: **one source, many sizes — derived, never redrawn**

The repo has made this decision twice already and both times the alternative was the bug:
[`api-base.ts`](../../extension/src/shared/api-base.ts) exists because the API origin was written
down three times and two copies were overridable, and `buildManifest(apiBase)` is a factory rather
than a constant because `host_permissions` and the origin the bundle fetches **are one fact**. A hand-
exported 16px PNG next to a hand-exported 128px PNG is the same shape of mistake: two sources of
truth for one mark, drifting the first time somebody adjusts a curve.

So: **one SVG is the source. Every raster is generated from it by a checked-in script.** Changing the
mark is one edit and one command, never a re-export ritual across five sizes and two targets.

### 2.1 The one place that rule has to bend, and how

A 16×16 toolbar icon is **not** a scaled 512×512 mark. Below roughly 4px of stroke, detail becomes
mud, and a mark that survives scaling to 16px by luck is a mark that was too simple at 512px.

The bend is bounded: the source file is **one file with a size-aware variant**, not two drawings.
Concretely — the small rendering is the same geometry with the same proportions and *fewer elements*
(inner detail dropped, stroke widened), driven by a parameter in the generator. What is forbidden is
a second, independently drawn `icon-16.svg` that nobody remembers to update.

---

## 3. Stage 29a — candidates, then a decision

This is a **product decision seam** (CLAUDE.md §8.1): the mark is the user's call, and no derived
asset is built before it is made.

### 3.1 What the candidates must satisfy

Constraints, not taste:

- **Readable as a single silhouette at 16px.** The test is not "does it look nice", it is "can you
  tell it from the eleven other pinned tabs".
- **Recognisable in monochrome.** Chrome's toolbar, a dense tab strip and several store contexts
  flatten or shrink colour to near-irrelevance. A mark that depends on its colour to be identifiable
  is a mark that disappears in the place it is most needed.
- **Legible on both themes** (Spec 07 makes both first-class). A mark with a dark silhouette and no
  padding vanishes on a dark toolbar; the usual answer is a mark that carries its own ground.
- **Cobalt accent as the brand colour, from the tokens** — never raw hex in product code. The
  generated asset files necessarily contain literal colour values (a PNG has no CSS), so the
  **generator** reads the token values from one place and the literals exist only inside generated
  output.
- **Never green, amber or red as the identity colour.** §8.6 reserves that trio strictly for ghost
  risk. A product whose logo is amber has spent the one signal it sells.
- **No gradient, no mesh** (Spec 07, and the Phase 8 brief said so in capitals).

### 3.2 What the candidates should be *about*

The product has two ideas and a good mark carries one of them, not both: **the pipeline** (a
left-to-right progression, which is what the board is) and **the signal** (something detected — the
ghost check). A literal ghost is available and is a trap: the product's *value* is the tracker, and
the ghost is the differentiator, so a mark that is a cartoon ghost describes the feature and not the
product.

### 3.3 How they are presented

A comparison sheet showing every candidate at **16, 32, 48, 128 and 512 px**, at true pixel size (not
scaled-up previews — a 16px icon shown at 64px is a lie about the 16px icon), on **both** a light and
a dark ground, plus one monochrome row. The user picks one; that pick is recorded in the Phase 29
change-log entry, and 29b begins.

---

## 4. Stage 29b — the derived set

### 4.1 Web (App Router file conventions)

| File | Purpose |
| --- | --- |
| `src/app/icon.svg` | The modern path — one vector, every size |
| `src/app/favicon.ico` | Replaces Next's default; legacy browsers and the Windows tab strip. Multi-size ICO (16/32/48) |
| `src/app/apple-icon.png` | 180×180, the iOS home-screen tile |

Next's file conventions mean **no `icons` key in `generateMetadata()`** — the framework emits the
tags. Adding both would be two sources again.

### 4.2 The OG image is **generated**, not a static PNG

`src/app/opengraph-image.tsx` using `next/og`, 1200×630, composing the mark with the product name and
the tagline. Reasons it is code rather than an exported file:

- The tagline lives in the **catalogs**. A static PNG bakes one language and one wording into a binary
  that no `next-intl` change can reach, so the day the tagline is edited the shared card starts lying.
- It makes a locale variant possible later without redrawing anything (out of scope now, cheap then).

`twitter-image` re-exports the same route rather than duplicating it. The typeface must be the one the
product uses (Geist), loaded by the route — `next/og` will otherwise silently substitute, and the
substitute is what everybody sees in the preview card.

### 4.3 Extension (MV3)

```
icons:               { 16, 32, 48, 128 }
action.default_icon: { 16, 32, 48 }
```

Real PNG files in the bundle, committed to the repo. Two things follow:

- **The 128 is the Chrome Web Store's requirement.** This is the line that unblocks 4.4.
- **The PNGs are committed, not generated at build time.** `npm run build:ext` must not require a
  browser (or `sharp`) to be present — a build that depends on a rasterizer is a build that fails in
  CI for a reason unrelated to the extension. The generator is a developer command; its output is
  source-controlled.

### 4.4 Rasterization: how, and why it adds no dependency

The obvious tool is `sharp`. It is **not** used: it is a native dependency, it would trigger the
npm-10 lockfile regeneration dance (§8.3), and it exists in this repo's tree for exactly one purpose.

**Playwright and Chromium are already devDependencies** (the e2e and a11y gates). A checked-in script
loads the source SVG in the existing Chromium at each target size and screenshots it. No new
dependency, no native build step, and the rasterizer is the same engine that will render the icon in
the toolbar — which is the only renderer whose opinion matters here.

### 4.5 Discovery — `sitemap.ts` and `robots.ts`

`src/app/sitemap.ts` lists **only** the public surface: `/`, `/privacy`, `/login`. It must not list
anything else, and the reason is not tidiness:

> [Spec 20 §6](20-observability.md) makes `/admin/observability` answer a signed-in non-operator with
> **404, not 403**, specifically so the surface stays **unenumerable**. Publishing its URL in a
> sitemap would hand out the one thing that gate exists to withhold.

`src/app/robots.ts` disallows `/dashboard`, `/settings`, `/admin`, `/api`, `/auth`, `/preview` and
`/reset-password`. Two notes that must be in the code comment, not just here:

- **`robots.txt` is a hint, not a control.** The guard is [`proxy.ts`](../../src/proxy.ts) and RLS.
  Robots exists to keep private URLs out of *search results*; it protects nothing, and a reader who
  mistakes it for a guard will eventually rely on it.
- **`/preview` is disallowed** because it is a fixture page. Indexed, it would rank as product content
  and show a stranger a board of invented jobs.

**The lists must not be hand-maintained.** `PROTECTED_PREFIXES` in
[`routes.ts`](../../src/features/auth/routes.ts) already enumerates what is behind the guard; the
sitemap and robots derive from it (plus the small explicit set of public routes and the extra
non-guarded exclusions like `/preview`). A route added to the guard must not be able to appear in the
sitemap by omission — the same "derive it from the schema" move as Spec 23's column list.

---

## 5. Testing

- **`sitemap.test.ts`** — every entry is in the public allowlist; **no** entry matches any
  `PROTECTED_PREFIXES` prefix; `/admin` and `/preview` specifically absent. This is the assertion that
  keeps §4.5's rule true after the next route is added.
- **`robots.test.ts`** — every protected prefix is disallowed; the public routes are not.
- **Manifest** — `icons` and `action.default_icon` declare the required sizes, and **every declared
  path exists in `extension/dist` after `build:ext`**. A missing file is not an error in Chrome, it is
  a silent fall back to the puzzle piece, which is the exact failure this phase is fixing; only a
  file-existence assertion catches it.
- **OG route** — responds 200 with `image/png` at 1200×630.
- **A visual check is a human step, and that is fine.** Whether a 16px mark is *distinguishable* is
  not a property a test can assert; the e2e can only prove the files are wired. §5 says so rather than
  faking a snapshot test whose failure mode is "somebody re-baselined it".

---

## 6. Out of scope (deliberately)

- **Store screenshots, promo tiles and the listing copy** — backlog 4.4's own assets, produced against
  a real listing.
- **A brand guideline document.** One mark, its colour and its clear space are what this spec needs;
  a typography-and-voice document is a thing to write when there is a second person drawing.
- **Animated or theme-switching favicons.** A favicon that changes with `prefers-color-scheme` is
  possible and is a maintenance liability for a mark that should carry its own ground (§3.1).
- **A wordmark lockup** beyond what the OG card needs.
- **Localised OG images** (§4.2 keeps the door open, this phase does not walk through it).

---

## 7. Definition of done

**29a**

- [ ] 3–4 candidate marks exist as SVG in the repo, each satisfying §3.1.
- [ ] A comparison sheet shows them at 16/32/48/128/512, true size, light + dark + monochrome.
- [ ] The user has picked one, and the pick is recorded in the change-log entry.

**29b**

- [ ] One source SVG; every raster generated by a checked-in Playwright-based script; outputs
      committed.
- [ ] Web: `icon.svg`, `favicon.ico` (16/32/48), `apple-icon.png`. Next's stock SVGs removed from
      `public/`.
- [ ] `opengraph-image.tsx` (+ `twitter-image`) generated with `next/og`, Geist loaded explicitly,
      tagline read from the catalogs.
- [ ] Extension: `icons` {16,32,48,128} + `action.default_icon` {16,32,48}, files present in `dist`.
- [ ] `sitemap.ts` and `robots.ts`, both derived from `PROTECTED_PREFIXES`, with the §4.5 comments.
- [ ] Tests per §5, including the manifest-path existence check.
- [ ] Gate green: typecheck · lint · `test:coverage` ≥85% · build · `build:ext`.
- [ ] **Backlog 4.4's icon blocker is recorded as cleared.**
