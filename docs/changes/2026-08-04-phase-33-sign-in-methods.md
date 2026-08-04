# Phase 33 — Sign-in methods

**Spec:** [31 — Sign-in Methods](../specs/31-sign-in-methods.md)
**Tier:** 8, item 8.9
**Migration:** none

## What shipped

The product had exactly one way in — email + password — so a brand-new user had to invent a password
for a job-application tracker before it had shown them anything, which is the exact gap Phase 16
(account recovery) existed to patch the symptom of. This phase adds the cause's fix: **Google and
GitHub OAuth beside email/password.** Facebook, named in the original 2026-07-29 decision, **shipped
absent, not disabled** — the Glassdoor precedent (Spec 16 §6.3): attempt it last, timebox it, write the
outcome down rather than block the phase on Meta's App Review queue. `OAuthProvider` is
`z.enum(['google', 'github'])`; Facebook is not a disabled option in the UI, it does not exist in the
type, so there is no code path that could silently mis-handle a third provider later.

## What was already there

Almost the whole surface pre-existed and needed no change, which is worth stating plainly rather than
letting it read as an oversight:

- `/auth/callback` is Phase 16's route, and its `next` allowlist **is** the open-redirect guard an OAuth
  return trip needs — reused as-is.
- `handle_new_user` already creates the `public.users` profile row on any new `auth.users` insert,
  provider-agnostic — **no migration**.
- The extension needed **no code change at all**. It holds no session of its own and authenticates by
  riding the web app's cookie (`credentials: 'include'`), so every provider added to the web login
  reaches it for free. Confirmed by `tsc -p extension/tsconfig.json` passing untouched.

## What's new

- **`OAuthProvider`** (`src/features/auth/schema.ts`) — the enum gate; a comment records Facebook's
  deliberate absence rather than leaving it to be rediscovered.
- **`signInWithOAuthProvider()`** (`src/features/auth/actions.ts`) — rate-limited by **IP only**
  (`POLICIES.authIp`, reused from Phase 10). An OAuth start carries no email — there is no credential to
  guess at this step — so only the IP policy applies; the asymmetry with the email+password path is
  intentional, not a gap.
- **Display-name resolution** (`src/features/auth/lib/display-name.ts`) — one tested module resolving a
  provider's profile shape to a display name, with an email-local-part fallback when a provider omits
  one. Wired into `/auth/callback` with a **fill-never-overwrite** pattern (`.is('display_name', null)`
  on the update) — an OAuth login must never clobber a name the user already set by hand.
- **`OAuthButtons`** (`src/features/auth/components/oauth-buttons.tsx`) — Google and GitHub as two
  independent `<form>` submits (never a shared `onClick`), so a screen reader or keyboard user gets the
  same real navigation a mouse click triggers. Brand marks (`GoogleIcon`) are the one **licensed
  exception** to "tokens, never raw hex" (Spec 31 §5) — a provider's mark is drawn in its own colours by
  contract, not the app's palette.
- **Identity linking is verified-email-only** — enforced entirely in **Supabase dashboard config**, not
  in this repo's code, and carries Phase 12's silent Site-URL-fallback trap forward onto a new surface.
  Automatic linking on an *unverified* provider email would let anyone who can register an arbitrary
  address at a provider walk into an existing password account; the dashboard setting is the actual gate.
- **Privacy policy amendment** — `privacy.processorsBody` in both catalogs previously said Supabase and
  the host were "the only third parties that handle your data on our behalf," which becomes false the
  moment an OAuth button ships. Amended in the same PR to name Google and GitHub as potential
  independent **controllers**, flagged for the qualified review Phase 24 already made a launch
  precondition.
- The login page never discloses which providers a given address has used — the same enumeration-safety
  posture Spec 12 established for password reset, applied to a new surface.

## Verification

- `e2e/a11y.spec.ts` needed **no changes** — its existing `/login` surface entry already audits the
  whole login page (now including `OAuthButtons`) with axe-core in both light and dark themes, so the
  new buttons' contrast and reachability are covered by infrastructure that predates this phase.
- Quality gate: typecheck ✅ (web + extension), lint ✅, coverage ✅ (98.95% statements, 1321 tests across
  88 files), build ✅. No migration.

## Operator actions outside the repo

- Register the Google and GitHub OAuth apps and enable both providers in the Supabase dashboard, with
  **"allow unverified email" left off** for both — that setting is what makes linking safe.
- Facebook is deferred: registering a Meta app, a live privacy-policy URL, App Review for the `email`
  permission, and a deletion callback are all still outstanding and unscheduled.
