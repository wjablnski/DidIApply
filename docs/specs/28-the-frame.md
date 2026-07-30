# Spec 28 — The Frame: Failure States & Response Headers

- **Status:** 🟢 Approved — implementation is Phase 30
- **Phase:** 30 (Tier 8, items 8.4–8.5)
- **Backlog items:** [8.4, 8.5](../backlog.md#tier-8--the-things-no-spec-was-ever-written-for)
- **Depends on:** [Spec 06](06-internationalization.md) (the provider that error boundaries live inside — or outside), [Spec 07](07-design-system.md) (a failure screen is still a designed surface)
- **Related:** [Spec 09](09-abuse-protection.md) (abuse handled *in* the app; headers are the layer above it), [Spec 12](12-account-recovery.md) (enumeration posture: not-found, never forbidden), [Spec 20 §6](20-observability.md) (404-not-403, the same rule from the other end), [Spec 25 §4](25-traffic-analytics.md) (**the vendor origin a CSP must anticipate**)

---

## 1. Goal

Two layers wrap every page in the product and neither has ever been written.

> **There is no error boundary and no loading state.** No `error.tsx`, no `global-error.tsx`, no
> `not-found.tsx`, no `loading.tsx` anywhere under [`src/app/`](../../src/app/). A thrown error in a
> Server Component gives the user Next's own dev overlay in development and a bare unstyled framework
> page in production — in English, outside the design system, with no way back to the board. A
> `/dashboard?job=<uuid>` link to a job that was deleted, or that belongs to somebody else, does the
> same: RLS correctly returns no row, and the app has no screen for "no row".

> **There are no security response headers.** [`next.config.ts`](../../next.config.ts) sets no
> `headers()`. No Content-Security-Policy, no `Referrer-Policy`, no `X-Content-Type-Options`, no
> `frame-ancestors`, no `Permissions-Policy`. Phase 10 hardened the *application* against abuse and
> Phase 24 published a privacy policy; the transport-level defaults were never touched, so the product
> is embeddable in an iframe on any origin and any injected script may load and exfiltrate freely.

| Item | Deliverable |
| --- | --- |
| 8.4 | `error.tsx` per segment, a minimal self-contained `global-error.tsx`, `not-found.tsx`, and `loading.tsx` that reserves the real layout |
| 8.5 | A security header set, with the CSP shipped **report-only first** and flipped in a later release |

---

## 2. The one decision this spec hangs off: **a failure screen must not depend on anything that might be broken**

This sounds like a platitude and is in fact the constraint that determines the whole shape of both
halves.

**On the error side** it is a hard fact about Next.js, not a preference: `global-error.tsx`
**replaces the root layout**. It renders its own `<html>` and `<body>`, which means it is *outside*
`NextIntlClientProvider` and therefore **cannot call `useTranslations`** — a `global-error` that tries
to be translated throws inside the handler for a throw, and the user gets the framework's fallback
anyway. So the boundaries are deliberately unequal:

- **Segment `error.tsx`** sits inside the provider and inside the layout. It gets full localised copy,
  the design system, and a real "back to the board" action.
- **`global-error.tsx`** is minimal, self-contained, and hardcoded — inline styles, no imports beyond
  React, one language. It is the screen shown when the layout itself failed; every dependency it takes
  is another thing that can be broken at the moment it is needed.

**On the header side** the same rule appears as: a Content-Security-Policy that breaks first paint is
worse than no CSP, because the failure is total and the diagnosis is a blank page. Hence §4.3's
report-only stage, which is not timidity — it is the only way to learn what the policy blocks without
learning it from users.

---

## 3. Failure and waiting states (8.4)

### 3.1 The boundaries

| File | Scope | Localised? |
| --- | --- | --- |
| `src/app/(dashboard)/error.tsx` | The authenticated app | Yes — inside the provider |
| `src/app/(auth)/error.tsx` | Login / reset | Yes |
| `src/app/global-error.tsx` | The root layout failed | **No** — see §2 |
| `src/app/not-found.tsx` | Unmatched routes and explicit `notFound()` | Yes |
| `src/app/(dashboard)/loading.tsx` | The dashboard's server read | n/a (no prose) |

Each `error.tsx` is a Client Component receiving `{ error, reset }`. It shows what the user can do
(retry via `reset()`, or go to the board), and **never** shows `error.message` — a Server Component
throw can carry a database error string, and Next already digests production errors for exactly this
reason. The digest may be shown, as a short mono string, because it is the only thing that makes a
user report actionable.

### 3.2 A missing job is **not found**, never forbidden

`/dashboard?job=<uuid>` for a foreign or bogus id must render the **not-found** state. This is not a
cosmetic choice: [Spec 20 §6](20-observability.md) answers a signed-in non-operator with **404 rather
than 403** precisely so the surface stays unenumerable, and [Spec 12](12-account-recovery.md) makes
every reset outcome byte-identical for the same reason. A "you don't have access to this job" screen
is an existence oracle for other users' job ids. RLS already returns no row; the UI must not add
information the database withheld.

### 3.3 `loading.tsx` reserves the layout it is waiting for

The dashboard's server read is four Supabase queries, two of them paged. The loading state is a
skeleton **of the real thing** — the header row, the six columns, the analytics card at its actual
height — for the reason the deferred chart already established: the recharts placeholder reserves the
exact `h-56` so the chart lands in a box the layout already made. A centred spinner reflows the whole
page on arrival, which reads as a second load.

### 3.4 What these screens must not do

- **No automatic retry loop.** A boundary that re-renders on a timer turns one failing query into a
  request flood against the app's own limiter.
- **No error reporting to a vendor.** [Spec 20 §8](20-observability.md) already decided against
  Sentry, and that decision does not get revisited through a side door in an error boundary.
- **No green/amber/red.** A failed page is an operational fact, not a ghost band (§8.6). The
  `destructive` token belongs to destructive controls; a retry button is not one.

---

## 4. Response headers (8.5)

### 4.1 The set

| Header | Value | Why |
| --- | --- | --- |
| `Content-Security-Policy` | §4.2 | The one that matters, and the one that can break the app |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | A `/dashboard?job=<uuid>` referrer must not travel to a third party — the same URL Spec 25 §4 scrubs before a beacon sends it |
| `X-Content-Type-Options` | `nosniff` | An export blob must not be re-interpreted as HTML |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=(), payment=()` | The product needs none of them; declining is free |
| `Strict-Transport-Security` | platform-managed on Vercel; set explicitly otherwise | Stated so its absence from the repo is a decision, not a gap |

`frame-ancestors 'none'` is expressed **in the CSP** rather than as `X-Frame-Options`, which is the
superseded spelling of the same rule; both would be two sources for one fact.

### 4.2 The CSP is the hard part, and the reason is inline scripts

Two inline scripts are load-bearing in this app and neither can be removed:

- **Next's hydration payload** is injected inline by the framework.
- **next-themes injects a pre-paint inline script** to set the theme class before first paint — which
  is why the root layout carries `suppressHydrationWarning`. Without it the app flashes the wrong
  theme on every load, which Spec 07 makes both-themes-first-class specifically to avoid.

So a bare `script-src 'self'` breaks the product on the first request. `'unsafe-inline'` would make the
whole policy decorative. The answer is a **nonce**, generated per request in the
[`proxy.ts`](../../src/proxy.ts) that already runs on every route (session refresh + route guard), with
`'strict-dynamic'` so scripts the nonced bundle loads are trusted transitively.

The honest cost, stated because it is easy to discover later and hard to undo: **a per-request nonce
forces every response to be dynamic**, so the landing page stops being statically rendered. That is
acceptable here — `proxy.ts` already runs on every request and the landing page is session-aware — but
it is a real trade and belongs in the code comment.

**The policy must anticipate [Spec 25 §4](25-traffic-analytics.md)'s vendor origin.** If the analytics
phase ships after a CSP is enforced, its first symptom is a silently blocked beacon and a vendor
dashboard that stays empty — a mystery outage with no error anybody sees. The CSP is therefore written
with one clearly-commented place where a `script-src` / `connect-src` origin is added, and Spec 25's
definition of done gains that line.

### 4.3 Report-only first, enforced later

The CSP ships as **`Content-Security-Policy-Report-Only`** while every other header in §4.1 is
enforced immediately (they cannot break anything). Reasons:

- The failure mode of a wrong CSP is a blank page, and the population that discovers it is users.
- There is no report collector in this repo and [Spec 20 §8](20-observability.md) declined a vendor, so
  violations are read from the browser console during a deliberate pass over every surface — landing,
  login, board, analytics, settings, `/privacy`, `/admin/observability`, `/preview`.
- The flip to enforcing is a one-line change in a **later** release, recorded as its own change-log
  line. Shipping the flip in the same PR as the policy would mean the policy was never observed
  report-only, which is the entire point of the stage.

The extension is unaffected: MV3 has its own CSP (`script-src 'self'; object-src 'self'`) declared in
[`manifest.config.ts`](../../extension/manifest.config.ts), and a page CSP does not govern it. But the
app's `connect-src` must not be written so tightly that the extension's `credentials: 'include'` calls
to `/api/parse-job` are affected — they are cross-origin *requests to* the app, governed by CORS and
`host_permissions`, not by the app's own CSP. Stated so a future reader does not "fix" one by breaking
the other.

---

## 5. Testing

- **`error.tsx` / `not-found.tsx` unit tests** — render with a thrown error and assert: the retry
  control is present, `error.message` is **absent** from the output. The second assertion is the one
  with a real defect behind it.
- **`global-error.tsx`** — asserts it calls no `next-intl` hook. A test that imports it and renders it
  outside any provider fails loudly if somebody adds `useTranslations`, which is exactly the
  regression §2 exists to prevent.
- **A route-level e2e for the missing job** — `/dashboard?job=<random-uuid>` renders the not-found
  state and **not** a forbidden state (§3.2).
- **Headers e2e** — every header in §4.1 is present on a page response; the CSP is present as
  `-Report-Only` at this stage. Asserting the exact CSP string is deliberately avoided: it would
  re-state the policy in a second place and fail on every legitimate edit.
- **No CSP refusal in either theme** — reuse Phase 25's extension-popup console pattern (collect
  console errors, assert none mention a CSP refusal) over the web pages, in light and dark. This is the
  check that catches next-themes' pre-paint script being blocked.
- **`e2e/a11y.spec.ts`** gains the not-found page in both themes. A failure screen is a screen.

---

## 6. Out of scope (deliberately)

- **A CSP report endpoint.** Collecting violations means an ingress, a limiter policy, and a table —
  and the report-only stage is read from a console during one deliberate pass (§4.3).
- **HSTS preload submission.** An external registry with a slow removal path; not a repo change.
- **Subresource Integrity**, **COEP/COOP**, and cross-origin isolation. No third-party scripts and no
  `SharedArrayBuffer`; adding them now would be configuration without a threat.
- **Flipping the CSP to enforcing.** Same phase would defeat §4.3; it is a later one-line release.
- **An error-reporting vendor** (§3.4).

---

## 7. Definition of done

- [ ] Segment `error.tsx` for `(dashboard)` and `(auth)`, localised, with retry and a route out.
- [ ] `global-error.tsx` minimal, self-contained, **no i18n hook**, guarded by a test.
- [ ] `not-found.tsx`; a foreign or unknown `?job=` renders it, never a forbidden state.
- [ ] `loading.tsx` reserves the dashboard's real layout.
- [ ] `next.config.ts` (or `proxy.ts`, for the nonce) sets every header in §4.1.
- [ ] The CSP is **report-only**, nonce-based with `strict-dynamic`, with the Spec 25 vendor-origin
      comment in place, and every surface has been walked with the console open.
- [ ] Spec 25's definition of done gains "add the vendor origin to the CSP".
- [ ] Tests per §5, including the not-found e2e and the a11y pass.
- [ ] Gate green: typecheck · lint · `test:coverage` ≥85% · build.
