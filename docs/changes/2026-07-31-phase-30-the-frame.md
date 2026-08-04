# Phase 30 — The Frame

**Spec:** [28 — The Frame](../specs/28-the-frame.md)
**Tier:** 8 (item 5 of 6 — 26 → 27 → 28 → **29 (parked)** → **30 ✅** → 31 → 32 → 33)
**Migration:** none. **Dependency:** none.

## What shipped

There was no `error.tsx`, `global-error.tsx`, `not-found.tsx` or `loading.tsx` anywhere under
`src/app/`, so a crash showed Next's own default screen and a 404 showed Next's own default 404 — the
one moment a user is already frustrated was also the one moment the product looked unfinished. And
`next.config.ts` set no `headers()` at all — the app was iframe-embeddable on any origin, sent no
`Referrer-Policy`, no `X-Content-Type-Options`, no `Permissions-Policy`, and no Content-Security-Policy
of any kind.

### Failure boundaries (§2–§3)

The governing fact is a framework one, not a style choice: `global-error.tsx` **replaces the entire
root layout** on a throw — it renders its own `<html>`/`<body>`, outside `layout.tsx` and therefore
outside `NextIntlClientProvider` — so it **cannot call `useTranslations`**, and must not import anything
that could itself be the thing that broke. [`global-error.tsx`](../../src/app/global-error.tsx) is
hardcoded English, inline styles, no imports beyond React, with a plain `<a href="/">` rather than
`next/link` (a client-side transition would route back through the app shell that just threw) —
suppressed with a one-line eslint-disable rather than worked around, so the reason stays attached to the
code. A test asserts the source imports nothing from `next-intl` and that it renders with no provider in
the tree at all, so the constraint is pinned structurally, not just by convention.

Every **segment** boundary is different: `(dashboard)/error.tsx` and `(auth)/error.tsx` render *inside*
the root layout, where `next-intl` and every design-system token are available and expected, so both are
thin wrappers around one shared [`ErrorScreen`](../../src/components/shared/error-screen.tsx) — one body,
so the copy and layout cannot drift between the two segments that use it. Both boundaries, shared and
global, follow the same rule on the error object itself: **`error.message` is never rendered** — a
Server Component throw can carry a raw database string, and this is the one screen guaranteed to be
reached by anyone who hits a bug — while `error.digest` (a short, non-sensitive reference id) is shown
when present, so a user can quote it in a report.

[`not-found.tsx`](../../src/app/not-found.tsx) renders inside the root layout (full i18n) and is reached
two ways: a genuinely unmatched route, and a `?job=` id the dashboard's already-RLS-scoped read didn't
return. Those two cases are made **indistinguishable on purpose** —
[`(dashboard)/dashboard/page.tsx`](../../src/app/(dashboard)/dashboard/page.tsx) now calls `notFound()`
whenever `selectedId` doesn't match a row in `jobs`, whether that id belongs to nobody or to a different
user. A "you don't have access" screen would be an existence oracle for other users' job ids — the exact
posture [Spec 20 §6](../specs/20-observability.md)'s 404-not-403 admin gate and
[Spec 12](../specs/12-account-recovery.md)'s byte-identical reset response already take, applied here for
the first time to a resource id rather than an account.

[`(dashboard)/loading.tsx`](../../src/app/(dashboard)/loading.tsx) is a skeleton of the real layout —
header bar plus six column shells — not a spinner: a returning user already knows roughly where their
columns and cards sit, and a blank screen or spinner discards that. It reuses the real `AppHeader` shell
so the two cannot drift apart structurally, and carries `role="status" aria-live="polite"` with an
`sr-only` label rather than visually-hiding the announcement.

### Response headers (§4)

Two different mechanisms, because the headers split into two different kinds. The **static** ones —
`Referrer-Policy: strict-origin-when-cross-origin`, `X-Content-Type-Options: nosniff`,
`Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()` — depend on nothing
per-request, so they're one `headers()` block in `next.config.ts` applied to every route. No
`Strict-Transport-Security` (Vercel already adds it at the edge for every production deployment, and a
second, possibly-disagreeing value here would just be redundant); no `X-Frame-Options` (the CSP's
`frame-ancestors 'none'` supersedes it).

The **CSP** is dynamic and per-request, so it lives in `src/lib/supabase/middleware.ts`'s
`updateSession()` — the one place that sees every request before any route renders — built by a new
[`src/lib/csp.ts`](../../src/lib/csp.ts). The hard part is that two inline scripts are load-bearing and
cannot be removed: Next's own hydration payload, and next-themes' pre-paint script (the reason
`layout.tsx` already carries `suppressHydrationWarning`). A bare `script-src 'self'` breaks first paint;
`'unsafe-inline'` makes the policy decorative. So `buildNonce()` generates a fresh per-request nonce and
`buildCsp(nonce, supabaseUrl)` builds a `script-src 'self' 'nonce-<value>' 'strict-dynamic'` policy — the
nonce is threaded two ways: baked into the response header, and carried as an `x-nonce` request header
(`CSP_NONCE_HEADER`) so `layout.tsx`, a Server Component, can read it via `headers()` and pass it to
`<ThemeProvider nonce={nonce}>`. It is attached to **all three** response paths inside `updateSession` —
the unauthenticated redirect to login, the authenticated redirect away from auth routes, and the normal
pass-through — so no exit misses it. `style-src` stays `'self' 'unsafe-inline'` deliberately: shadcn/ui
and Tailwind's arbitrary-value utilities land as inline `style` attributes as often as `<style>` tags,
nonce-ing every one is impractical, and a style injection is a defacement risk rather than the
script-execution risk this policy targets. `connect-src` allows `'self'` plus the Supabase project origin
(read from env, since it's deployment-specific) — and its own comment states that
[Spec 25 §4](../specs/25-traffic-analytics.md)'s still-unpicked analytics vendor origin has to land here
**in the same PR that mounts the beacon**, never after: the beacon script can ship first and appear to
work, then silently fail the moment it calls `fetch`/`sendBeacon`, and a CSP violation is an easy first
symptom to miss. Spec 25's own definition of done now points here instead of describing the CSP in the
abstract.

Shipped as `Content-Security-Policy-**Report-Only**` for now (§4.3) — a policy that silently breaks the
app is worse than no policy, and flipping to enforcing once a report-only run confirms it's correct is a
later one-line change.

### Verification

`e2e/a11y.spec.ts` gained a `'not found'` surface (audited in both themes, at the same WCAG A/AA bar as
every other page) and a standalone test asserting a real response carries all three static headers plus
a CSP whose nonce **changes between two consecutive requests** — proving per-request generation rather
than a value frozen at build time. `global-error.test.tsx` and `error-screen.test.tsx` pin the
no-i18n-dependency, digest-shown/message-hidden, and reset/navigation behavior described above.
`src/lib/csp.test.ts` unit-tests the header string construction.

## Consequence accepted

With the CSP nonce generated per-request, every route — including ones with no other reason to be
dynamic — now renders dynamically (`ƒ`) rather than statically, landing page included. This is the cost
Spec 28 states up front rather than discovers: **a nonce forces every response dynamic.**

## Verified

typecheck ✅ · `eslint .` ✅ · `test:coverage` ✅ (99.03%, 1272 tests) · `build` ✅ · `build:ext` ✅ ·
`e2e/a11y.spec.ts` ✅ (18/18, both themes plus the header assertion)

**Nothing to do outside the repo.**
