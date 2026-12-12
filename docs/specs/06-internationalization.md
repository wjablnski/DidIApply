# Spec 06 — Internationalization (i18n)

- **Status:** 🔵 Implemented (web app; extension lands in Phase 5)
- **Owner:** Frontend / Full-stack
- **Depends on:** [04 — Dashboard UI/UX](04-dashboard-ui-ux.md), [05 — Testing Strategy](05-testing-strategy.md)
- **Consumed by:** every user-facing surface (dashboard, auth, extension popup/overlay)

---

## 1. Goal

Every user-facing string in DidIApply is translatable. The app ships with **two locales** —
**Polish (`pl`, default)** and **English (`en`)** — and is architected so adding a third locale is a
JSON file plus one array entry, never a code change. Locale selection is **user-controlled** and
**persisted**, and is available on both clients (web now, extension in Phase 5).

Non-goals (this iteration): translating LLM output, translating Supabase auth error copy (passed
through from the provider — see §8), and right-to-left layouts.

---

## 2. Decisions (authoritative)

| Decision | Choice | Why |
| --- | --- | --- |
| Library | **`next-intl` v4** | First-class App Router / RSC support; server + client components share one message tree. |
| Default locale | **`en`** | Unknown/absent locale resolves to `en`. Was `pl` until Phase 36 ([Spec 34](34-period-and-auto-ghost.md) change log), switched at the user's request; the extension popup and in-page toast follow. A user who picked Polish keeps it (the cookie / `chrome.storage` value wins). |
| Supported locales | **`['pl', 'en']`** | Single source of truth in `src/lib/i18n.ts`. |
| URL strategy | **Cookie-based, no URL prefix** | The app is auth-gated (not SEO-driven). Keeps routes (`/login`, `/dashboard`), the `(auth)`/`(dashboard)` route groups, and `proxy.ts` untouched. |
| Persistence | **`NEXT_LOCALE` cookie** (1-year, `path=/`, `SameSite=Lax`) | Survives sessions; readable server-side in the request config. |
| Message format | **Namespaced JSON** per locale (`common`, `auth`, `dashboard`, `metadata`) | Mirrors feature boundaries; keeps catalogs reviewable. |
| Type safety | **`AppConfig` augmentation** off `en.json` | `useTranslations`/`getTranslations` keys are compile-checked; a missing key is a type error. |

> **Why no `[locale]` routing.** DidIApply is a private dashboard behind auth, not a marketing site.
> Path-based locales (`/pl/...`, `/en/...`) would force every route under `app/[locale]/`, couple the
> `proxy.ts` matcher to locale negotiation, and buy SEO we don't need. A cookie keeps the router and
> route guard exactly as Spec 04 defines them. If a public, indexable surface is ever added, this
> decision is revisited in a new change-log entry (per §"How to change a spec").

---

## 3. Architecture

```
Request
  │
  ▼
src/i18n/request.ts            # next-intl getRequestConfig (INFRA — excluded from the coverage gate)
  │   reads NEXT_LOCALE cookie → resolveLocale() → loads messages/<locale>.json
  ▼
app/layout.tsx (async)         # getLocale() → <html lang>; getMessages() → <NextIntlClientProvider>
  │                            #  generateMetadata() → translated <title>/<description>
  ├── Server Components        # getTranslations('ns')   (dashboard page, auth actions, metadata)
  └── Client Components        # useTranslations('ns')    (login form, LocaleToggle)

Locale change:
LocaleToggle (client) ──► setLocale() Server Action ──► sets NEXT_LOCALE cookie
                                                     └─► revalidatePath('/', 'layout') + router.refresh()
```

### 3.1 Module layout

```
src/
├── lib/i18n.ts               # PURE logic: locales, defaultLocale, Locale type, isLocale,
│                             #             resolveLocale, LOCALE_COOKIE, messageKeys
│   i18n.test.ts              #   colocated unit tests (gate applies here — see §7)
├── i18n/
│   ├── request.ts            # next-intl getRequestConfig (infra glue; no branching logic)
│   └── messages/
│       ├── pl.json           # Polish catalog (default)
│       └── en.json           # English catalog (also the source of the Messages type)
├── i18n.d.ts                 # AppConfig augmentation: Locale + Messages
├── features/i18n/actions.ts  # setLocale Server Action (excluded from the gate, like all actions)
└── components/shared/locale-toggle.tsx   # language switcher (shadcn/ui dropdown, sibling of ModeToggle)
```

**Separation of concerns.** *All* branching logic (validating/resolving a locale) lives in the pure,
fully-tested `src/lib/i18n.ts`. `src/i18n/request.ts` is thin infra glue (reads a cookie, imports a
JSON file) — it is treated like `lib/supabase/**`: excluded from the coverage denominator, exercised
via build + e2e. This keeps the ≥85% gate meaningful (see [Spec 05 §4](05-testing-strategy.md)).

### 3.2 The pure core — `src/lib/i18n.ts`

```ts
export const locales = ['pl', 'en'] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = 'pl';
export const LOCALE_COOKIE = 'NEXT_LOCALE';

export function isLocale(value: unknown): value is Locale;      // type guard
export function resolveLocale(value: string | undefined | null): Locale;  // falls back to defaultLocale
export function messageKeys(obj: Record<string, unknown>): string[];      // flattened dotted keys (parity test)
```

`resolveLocale` is the single choke point: the request config, the `setLocale` action, and any future
caller all pass raw input (cookie value, form value) through it, so an unknown locale can never reach
`next-intl`.

---

## 4. Message catalogs

- One JSON file per locale under `src/i18n/messages/`, **identical key sets** across locales
  (enforced by a parity test — §7).
- Namespaces map to surfaces: `common` (app name, theme + locale switchers), `auth` (login),
  `dashboard`, `metadata` (document `<title>`/`<description>`).
- ICU interpolation for dynamic values, e.g. `"signedInAs": "Zalogowano jako {email}"`.
- **`en.json` is the type source.** `src/i18n.d.ts` augments next-intl's `AppConfig` with
  `Messages: typeof enMessages`, so every `t('...')` key is checked against the English catalog at
  compile time. A key present in `en` but missing in `pl` is caught by the runtime parity test.

---

## 5. Locale switching (UX)

- **`LocaleToggle`** is a shadcn/ui `dropdown-menu` + `button` (icon: `Languages`), a direct sibling
  of the existing `ModeToggle`, placed in the same control cluster on the login and dashboard shells.
- Selecting a language calls the **`setLocale` Server Action** (writes the cookie), then
  `router.refresh()` re-renders the tree under the new locale. The currently-active locale is disabled
  in the menu; the whole control is disabled during the pending transition.
- The `<html lang>` attribute always reflects the active locale (a11y + correct browser behavior).

---

## 6. Extension (Phase 5, forward-looking)

The Chrome extension (Spec 03) is not built yet; this section fixes its i18n contract so Phase 5
implements, not redesigns:

- **Shared catalogs.** The popup (a React/shadcn surface) reuses the **same** `pl.json` / `en.json`
  message tree via a lightweight `use-intl` (or `next-intl`-compatible) provider — no duplicate copy.
- **Locale source.** The popup reads/writes the locale via `chrome.storage.sync` (mirroring the
  Spec 03 settings toggle), defaulting to `pl`; the injected Shadow-DOM ghost overlay reads the same
  value so in-page badges match the user's language.
- **No secrets, no drift.** As with everything else, the extension holds no keys and shares the web
  app's message keys so translations never fork.

---

## 7. Testing (per [Spec 05](05-testing-strategy.md))

**Unit (gated ≥85%):** `src/lib/i18n.test.ts` covers
- `isLocale` — accepts `'pl'`/`'en'`, rejects unknown / non-string;
- `resolveLocale` — passes valid locales through, falls back to `pl` for unknown / `undefined` / `null`;
- `messageKeys` — flattening of nested namespaces;
- **Catalog parity** — `messageKeys(pl)` deep-equals `messageKeys(en)` (no missing/extra translations).

`src/lib/i18n.ts` is in the coverage-included set (`src/lib/**`) and must hit 100% branch coverage,
holding the gate. `src/i18n/request.ts` and `features/i18n/actions.ts` are excluded (infra / Server
Action), consistent with existing policy.

**E2E (Playwright):** the auth smoke suite asserts the **Polish default** copy, and a
**language-switch** test flips to English via `LocaleToggle` and asserts the heading updates — this is
the new user-facing flow required by the Spec 05 Definition of Done.

---

## 8. Edge cases & rules

- **Unknown/malformed cookie** → `resolveLocale` returns `pl`. Never throws, never 500s.
- **Supabase auth errors** (`error.message`) are provider-supplied and **passed through untranslated**
  this iteration; our *own* validation copy (`invalidCredentials`, `signupCheckEmail`) is translated.
  A future change may map Supabase error codes → message keys.
- **Adding a locale** = add `xx.json` (all keys) + add `'xx'` to `locales`. No component changes; the
  parity test guards completeness and the switcher renders it automatically.
- **New strings.** No user-facing literal ships in a component or action; it goes in the catalogs
  under the right namespace, in **both** locales, or the parity test fails.

---

## 9. Acceptance Criteria

- [ ] Default locale is **Polish**; `NEXT_LOCALE` persists the user's choice across sessions.
- [ ] `LocaleToggle` (shadcn/ui) switches `pl ⇄ en` live on login and dashboard; `<html lang>` follows.
- [ ] All current user-facing strings (login form, dashboard shell, own auth messages, document
      metadata) come from the catalogs — no hardcoded UI literals remain.
- [ ] `pl.json` and `en.json` have identical key sets (parity test green).
- [ ] `t()` keys are type-checked against `en.json` (a bad key fails `typecheck`).
- [ ] `npm run test:coverage` stays **≥85%** (new logic in `src/lib/i18n.ts` fully tested).
- [ ] Routes, route groups, and `proxy.ts` are unchanged (no `[locale]` segment).
- [ ] Spec 03 §6 records the extension's shared-catalog i18n contract for Phase 5.
