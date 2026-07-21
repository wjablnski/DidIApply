# Spec 12 — Account Recovery

**Status:** 🟢 Approved — implementation may begin
**Phase:** 16
**Backlog item:** [1.3](../backlog.md#tier-1--the-products-own-promise-is-half-delivered)
**Related:** [Spec 09](09-abuse-protection.md) (auth-surface limits), [Spec 06](06-internationalization.md) (catalogs)

---

## 1. Goal

Let a user who has forgotten their password **get back into their account**.

There is currently no `reset`, `forgot`, OAuth, or magic-link path anywhere in
[`src/features/auth/`](../src/features/auth/). A user who forgets their password is locked out
**permanently**, and there is no support path to let them back in — the board, and every application
they tracked on it, is simply gone to them.

### Out of scope

- **OAuth / social sign-in.** A separate decision with its own provider setup and consent surface.
- **Email change** and **account deletion** — deletion belongs to the GDPR work (backlog 4.1).

---

## 2. What has to exist first: an auth callback route

There is **no auth callback route** in the app — the only route handlers are `/api/parse-job` and
`/api/auth-state`. With `@supabase/ssr` the recovery link arrives as a **code that must be exchanged
for a session server-side**, so recovery cannot work until that route exists.

`GET /auth/callback` exchanges the code (`exchangeCodeForSession`) and redirects onward.

> **Verify while implementing:** sign-up already returns *"check your email"*, so a confirmation link
> is being sent today with nowhere obviously built to receive it. Confirm whether that flow currently
> completes; if it does not, it is the same missing route and this phase fixes both.

---

## 3. Flow

1. **`/login`** gains a *"Forgot password?"* link.
2. **`/reset-password`** — email field. Calls `resetPasswordForEmail` with a `redirectTo` pointing at
   the callback. Always renders the same confirmation (§4).
3. **Email → `/auth/callback`** — exchanges the code, redirects to the confirm page.
4. **`/reset-password/confirm`** — new password + confirmation field, `updateUser({ password })`, then
   on to `/dashboard`.

Supabase Auth is the transport; this phase is the surrounding flow, the guards and the copy.

---

## 4. Do not leak which emails have accounts

**The request step returns the identical response whether or not the address has an account** —
same message, same status, and no early return that a stopwatch could distinguish.

A form that says *"no account with that email"* is a free account-existence oracle: an attacker
harvests valid addresses and moves on to credential stuffing with a much smaller haystack. The
existing sign-in path already takes this seriously — it returns **one** rate-limit message for every
policy specifically so the response cannot become an oracle — and recovery must not undo that.

The user-facing copy is therefore of the form *"If an account exists for that address, we've sent a
reset link."*

---

## 5. Rate limiting

Recovery is an auth surface and gets the **same two-key treatment** as sign-in ([Spec 09 §5](09-abuse-protection.md)):
by **IP** *and* by **sha256-hashed email**, because an IP limit alone is defeated by a botnet and an
email limit alone by iterating addresses.

It also spends **Supabase's email quota** on every request, which makes it directly a cost surface —
the same reason `signupIp` exists. Reuse `POLICIES.authIp` / `authEmail`, or add a dedicated
`passwordResetIp` / `passwordResetEmail` pair if the tuning should differ; either way the existing
`enforceAll` + `supabaseRateLimitStore` machinery is used as-is.

**The rate-limited response must be indistinguishable from the success response** at the request step
— otherwise the limiter itself becomes the oracle §4 just closed.

---

## 6. The guard trap: a recovery link signs you in

[`middleware.ts`](../src/lib/supabase/middleware.ts) redirects an **authenticated** user away from auth
routes to `/dashboard`. A Supabase recovery link **establishes a session before the new password is
set** — the user arrives at the confirm page already authenticated.

So if `/reset-password/confirm` is treated as an ordinary auth route, the user is bounced to
`/dashboard` and **can never set a password**. They are "in", but the next time they sign out they are
locked out again, with a reset flow that appears to succeed and silently does nothing.

**`/reset-password/confirm` must be exempt from the signed-in redirect.** The request page
(`/reset-password`) stays a normal auth route. This exemption gets an explicit test — it is invisible
in manual testing by anyone who is already logged out.

---

## 7. Password rules

The confirm form reuses the existing password constraint from
[`schema.ts`](../src/features/auth/schema.ts) rather than inventing a second one — two different
minimum lengths in one product is the kind of drift that only shows up as a support ticket. A
confirmation field catches typos, since the user cannot see what they typed and is about to rely on it.

---

## 8. i18n

New `auth.reset.*` keys in **both** catalogs. Supabase speaks English only, so — exactly as
`authErrorMessageKey` already does — its `error.message` is **never surfaced**; failures map by stable
error *code* into the shared catalogs.

---

## 9. Testing

- **Enumeration equivalence:** the request action returns the same state for a known address, an
  unknown address, and a rate-limited call. This is the test the whole spec exists for.
- **Guard exemption:** an authenticated request to `/reset-password/confirm` is **not** redirected,
  while `/reset-password` still is (e2e or a direct middleware unit test).
- **Password validation** and the mismatch case, pure and tested.
- Error-code → catalog-key mapping, following the existing `authErrorMessageKey` tests.

---

## 10. Definition of done

- [ ] `GET /auth/callback` exchanges the code for a session; sign-up confirmation verified against it
- [ ] `/reset-password` and `/reset-password/confirm` pages, both locales
- [ ] Identical response for known / unknown / rate-limited addresses, with a test that proves it
- [ ] IP + hashed-email limits wired through the existing `enforceAll`
- [ ] `/reset-password/confirm` exempt from the signed-in redirect, with a test
- [ ] *"Forgot password?"* link on `/login`
- [ ] `auth.reset.*` in `pl.json` and `en.json`; no raw Supabase message reaches the UI
- [ ] `npm run typecheck`, `test:coverage`, `build` green
