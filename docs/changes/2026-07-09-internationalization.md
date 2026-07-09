# 2026-07-09 — Internationalization (i18n): Polish default + English

- **Type:** Feature / Architecture (spec-driven)
- **Spec:** [06 — Internationalization](../specs/06-internationalization.md)
- **Branch:** `feat/i18n`
- **Breaking changes:** UI copy is now **Polish by default** (was English). The auth e2e suite was
  updated to assert Polish, plus a new language-switch test. No API or DB changes.

---

## What changed

Added end-to-end internationalization for the web app with **two locales — Polish (`pl`, default)
and English (`en`)** — using **`next-intl` v4** in a **cookie-based, no-URL-prefix** setup. Every
current user-facing string now comes from message catalogs; a shadcn/ui **language switcher** lets the
user flip locales, persisted in a `NEXT_LOCALE` cookie.

### Added
- **Spec:** `docs/specs/06-internationalization.md` — the i18n architecture, decisions, and
  acceptance criteria. `docs/specs/03-extension-architecture.md` gained a §10 recording the
  extension's shared-catalog i18n contract for Phase 5.
- **Core (pure, tested):** `src/lib/i18n.ts` — `locales`, `defaultLocale = 'pl'`, `Locale`,
  `isLocale`, `resolveLocale` (the single locale choke point), `LOCALE_COOKIE`, `messageKeys`.
  `src/lib/i18n.test.ts` — 19 tests incl. **catalog parity** (`pl`/`en` key sets must match).
- **next-intl wiring:** `src/i18n/request.ts` (cookie → `resolveLocale` → load catalog),
  `src/i18n/messages/{pl,en}.json` (namespaces: `common`, `auth`, `dashboard`, `metadata`),
  `src/i18n.d.ts` (`AppConfig` augmentation → type-checked `t()` keys off `en.json`),
  `next.config.ts` (`createNextIntlPlugin`).
- **Switcher:** `src/components/shared/locale-toggle.tsx` (shadcn/ui dropdown, sibling of
  `ModeToggle`, data-driven off `locales` via `Intl.DisplayNames`) + `src/features/i18n/actions.ts`
  (`setLocale` Server Action → sets the cookie + `revalidatePath`).

### Changed
- `src/app/layout.tsx` — async: `getLocale()` → `<html lang>`, `getMessages()` →
  `NextIntlClientProvider`, and `generateMetadata()` for translated `<title>`/`<description>`.
- Translated surfaces: `features/auth/components/login-form.tsx`, `features/auth/actions.ts`
  (our own validation copy), `app/(auth)/login/page.tsx`, `app/(dashboard)/dashboard/page.tsx`,
  and `components/shared/mode-toggle.tsx` — no hardcoded UI literals remain on these surfaces.
- `e2e/auth.spec.ts` — asserts Polish default + a `pl → en` switch flow.

---

## Why these choices

- **Cookie-based, no `[locale]` routing.** DidIApply is an auth-gated dashboard, not an SEO surface.
  A cookie keeps routes (`/login`, `/dashboard`), the `(auth)`/`(dashboard)` route groups, and
  `proxy.ts` exactly as Spec 04 defines them — path-based locales would move every route under
  `app/[locale]/` and entangle the route guard with locale negotiation for no benefit here.
- **All branching logic in `src/lib/i18n.ts`.** `resolveLocale` is the one place raw input (cookie,
  form value) becomes a valid `Locale`, so an unknown locale can never reach next-intl or throw. It's
  pure, so it's fully unit-tested and holds the **85% gate**; `request.ts` and the Server Action are
  thin glue, excluded from the gate like the other runtime wrappers (consistent with Spec 05 §4).
- **`en.json` as the type source + a parity test.** `t()` keys are compile-checked against English,
  and the runtime parity test fails if `pl` and `en` key sets ever diverge — missing translations are
  caught, not shipped.
- **Data-driven switcher.** Rendering over the `locales` array (endonyms via `Intl.DisplayNames`)
  means adding a third locale is a JSON file + one array entry — no component change.

## Verification

- `npm run typecheck` ✅ · `npm run test:coverage` ✅ (**80 tests, 100%** on the gated set;
  `lib/i18n.ts` at 12/12 lines, 12/12 branches, 3/3 funcs) · `npm run build` ✅.
- Runtime smoke: `/login` with no cookie renders **Polish** (`<html lang="pl">`, "Witaj w DidIApply")
  even under `Accept-Language: en`; `NEXT_LOCALE=en` renders **English** (`<html lang="en">`).

## Follow-ups

- **Phase 5:** implement the extension popup against the shared catalogs (Spec 03 §10).
- Consider mapping Supabase auth error codes → message keys (currently passed through untranslated).

---

*Linked from [`CLAUDE.md` → Architecture Log](../../CLAUDE.md#5-architecture-log).*
