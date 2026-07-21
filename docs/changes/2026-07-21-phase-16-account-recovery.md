# Phase 16 — Account recovery

**Date:** 2026-07-21
**Spec:** [Spec 12 — Account Recovery](../specs/12-account-recovery.md)
**Backlog item:** [1.3](../backlog.md) — **closes Tier 1**
**Migrations:** none

---

## What changed and why

There was no `reset`, `forgot`, OAuth or magic-link path anywhere in `src/features/auth/`. A user who
forgot their password was **locked out permanently**, with no support path back in — the board and
every application tracked on it simply gone to them.

## The missing callback route

`/auth/callback` did not exist. With `@supabase/ssr` an emailed link carries a **code that must be
exchanged for a session server-side**, so recovery could not have worked without it.

**Confirmed while implementing:** sign-up has returned *"check your email"* since Phase 2 with nowhere
built to receive the click. The route this phase adds is what that flow needed too.

Its `next` parameter is **not trusted**. An open redirect on an auth callback is worth more than a
normal one — the link genuinely comes from us and passes through our domain, so a phishing page is
reached by clicking a real email from the real product. `safeRedirect` allow-lists same-origin paths
and rejects absolute URLs, `//evil.example` (which `startsWith('/')` alone accepts) and its backslash
variant.

## Enumeration safety is the point of the whole phase

The request step returns an **identical response** for every outcome. A form that distinguishes "we
sent a link" from "no account with that email" is a free account-existence oracle: an attacker
harvests valid addresses and moves on to credential stuffing against a far smaller haystack.

That includes being **rate-limited** — if throttling looked different from success, the limiter would
become the oracle this closes. It is expressed as an explicit, total mapping in
[`reset-response.ts`](../../src/features/auth/reset-response.ts), so a future branch that returns
something different for one outcome **fails a test** rather than quietly reopening the hole.

## Two bugs the tests found

**A transport failure 500'd the page.** `resetPasswordForEmail` **throws** on a network failure rather
than returning an error object, so an unreachable Supabase produced an error page instead of the
neutral confirmation — a broken flow during an outage, and an oracle in the opposite direction. The
call is now wrapped and every outcome funnels into the same response.

**A type re-export broke the production build.** A `'use server'` module may only export async
functions; re-exporting a type compiled to a runtime reference and the page died with
`ReferenceError: ResetRequestState is not defined`. It fails **only in a production build** — `tsc`
and `next dev` both pass it — so the e2e run was the first thing to notice. The form-state types now
live in the pure sibling module.

## The guard trap

A Supabase recovery link **establishes a session before the new password is set**, so the user arrives
at the confirm page already authenticated. Treated as an ordinary auth route, the middleware would
bounce them to `/dashboard` and they could never finish — a reset that appears to succeed and silently
does nothing, leaving them locked out again at the next sign-out.

`/reset-password/confirm` is therefore exempt. Route classification moved out of
`lib/supabase/middleware.ts` (which needs a live client and is outside the coverage gate) into
[`features/auth/routes.ts`](../../src/features/auth/routes.ts), so the exemption has a real test —
it is invisible to anyone testing while logged out.

## Rate limiting

Recovery is an auth surface **and** a cost surface: every call spends Supabase's email quota. Limited
by IP *and* by **sha256-hashed** email, reusing the Phase 10 machinery. The new `passwordResetEmail`
policy (3 per 15 min) is tighter than `authEmail` because each call sends a real email to a real
person — an attacker who cannot read the mailbox can still use it to harass its owner.

## Files

| File | Change |
| --- | --- |
| `src/app/auth/callback/route.ts` | The missing code-for-session exchange |
| `src/features/auth/redirect.ts` (+ test) | Open-redirect defence for `next` |
| `src/features/auth/routes.ts` (+ test) | Guard classification incl. the confirm-page exemption |
| `src/features/auth/reset-response.ts` (+ test) | One-response-for-every-outcome rule; form-state types |
| `src/features/auth/reset-actions.ts` | `requestPasswordReset`, `setNewPassword` |
| `src/features/auth/schema.ts` (+ test) | `ResetRequestInput`, `NewPasswordInput`, `same_password` mapping |
| `src/features/auth/components/*-form.tsx` | The two forms |
| `src/app/(auth)/reset-password/**` | The two pages |
| `login-form.tsx` · `login/page.tsx` | "Forgot your password?" + invalid-link notice |
| `src/lib/supabase/middleware.ts` | Delegates classification to the tested module |
| `src/features/security/policies.ts` | `passwordResetEmail` |
| `src/i18n/messages/*.json` | `auth.reset.*` |
| `e2e/a11y.spec.ts` · `e2e/auth.spec.ts` | Both pages in the axe gate; four recovery e2e tests |

## Verification

- `npm run typecheck`, `npm run lint`, `npm run build` — pass
- `npm run test:coverage` — **577 tests**, 98.99% statements (gate 85%)
- **e2e: 24/24 green**, including both reset pages through the axe gate in **both themes**

## Still open — needs the Supabase dashboard

Two things cannot be done from the repo, and recovery will **not** work end-to-end until they are:

1. **Redirect allow-list.** Supabase Auth only honours `redirectTo` values on its configured list.
   `<site>/auth/callback` must be added under **Authentication → URL Configuration** for every
   environment (local, preview, production).
2. **Email templates and sender.** The default Supabase sender is heavily rate-limited and lands in
   spam. The recovery template must point at `{{ .ConfirmationURL }}` for the code exchange to work,
   and both templates are English-only by default in a Polish-default product.

Everything here is verified against a **dummy** Supabase env — which is exactly why the transport
failure above surfaced. **No real recovery email has been sent or clicked**; that leg cannot be
verified without the dashboard.
