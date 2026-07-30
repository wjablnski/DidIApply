# Spec 31 — Sign-in Methods

- **Status:** 🟢 Approved — implementation is Phase 33. **Decided, not blocked** — the user's answer was *email and Google and Facebook and GitHub*
- **Phase:** 33 (Tier 8, item 8.9)
- **Backlog items:** [8.9](../backlog.md#tier-8--the-things-no-spec-was-ever-written-for)
- **Depends on:** [Spec 12](12-account-recovery.md) (`/auth/callback` and its `next` allowlist already exist, and the enumeration posture is its rule)
- **Related:** [Spec 09](09-abuse-protection.md) (the auth-surface limiter policies, one of which does not apply here), [Spec 19](19-data-rights.md) (**the processor paragraph this phase makes false**), [Spec 01](01-database-schema.md) (`handle_new_user`), [Spec 07](07-design-system.md) (brand marks are the licensed exception to "tokens, never raw hex")

---

## 1. Goal

The product offers exactly one way in.

> [`login-form.tsx`](../../src/features/auth/components/login-form.tsx) is email and password, and
> `auth/actions.ts` calls `signInWithPassword` / `signUp`. Supabase Auth supports OAuth providers out
> of the box and none is enabled. So a user must invent and remember a password for a job-application
> tracker, which is measurable sign-up friction on a product whose first screen asks for a commitment
> before it has shown anything — and it is the reason Phase 16 had to exist at all.

| Item | Deliverable |
| --- | --- |
| 8.9 | Email/password **kept**, plus Google, GitHub and Facebook OAuth; identity linking on a verified email only; the privacy policy's processor paragraph corrected in the same PR |

Facebook is sequenced **last within the phase** (§6) and the phase ships without waiting for it.

---

## 2. The one decision this spec hangs off: **identity linking, and only on a verified email**

Everything else here is configuration. This is the part that can lose an account or hand one over.

A user signs up with `ala@example.com` and a password. Six weeks later they click **Continue with
Google** on the same address. There are two possible outcomes and only one is acceptable: they land in
**their existing account**, with their board; or they land in a **second, empty account** and conclude
the product lost their data.

But automatic linking is also an account-takeover vector, and the discriminator is verification: if a
provider asserts an email it has **not** verified, anyone who can create an account at that provider
with an arbitrary email address can be handed an existing account here. So:

> **Link on a verified email. Never on an unverified one.** A provider that returns
> `email_verified: false` (or omits it) must create nothing and link nothing — it must fail with a
> message that tells the user to sign in the way they signed up.

Supabase implements this as its own linking behaviour, which means **the control is dashboard
configuration, outside this repo** — exactly like [Spec 12](12-account-recovery.md)'s redirect URLs and
email templates. That is a fact to write down, not to work around, and it comes with Spec 12's trap:
**a missing or wrong Site URL fails silently by falling back**, so the callback appears to work in
development and sends users somewhere else in production.

---

## 3. What already exists and needs nothing

Stated first, because it is most of the work:

- **`/auth/callback`** was built in Phase 16 for the sign-up confirmation and the password reset. OAuth
  uses the same code-exchange route.
- **Its `next` allowlist** is the open-redirect guard that OAuth needs by nature: the `redirectTo` of an
  OAuth start is attacker-influencable, and an unvalidated `next` is the classic hole. It is already
  written and already tested.
- **The extension needs no work at all.** It holds no session and authenticates with the web app's
  cookie (`credentials: 'include'`), probing only `/api/auth-state`. However the cookie was obtained is
  invisible to it. This is worth stating because "add OAuth" sounds like it should touch a second client
  and does not.
- **`handle_new_user`** already creates the `public.users` row from the new `auth.users` row on the
  trigger path, with the pinned `search_path` from migration `0015`. No migration in this phase.

---

## 4. The provider buttons

- Three buttons above the email form, with a divider, on both the sign-in and sign-up surfaces (they are
  the same surface in this product, which is convenient: an OAuth button *is* both).
- Each calls `signInWithOAuth` with a `redirectTo` pointing at `/auth/callback`.
- **The page must not reveal which providers an address uses.** No "you signed up with Google" hint on a
  failed password attempt, and no per-address provider lookup — that is a provider-oracle over the user
  table, and [Spec 12](12-account-recovery.md) already made every reset outcome byte-identical for the
  same reason.
- **Brand marks** (Google's G, GitHub's mark, Meta's f) are used per each provider's brand guidelines,
  which mandate specific colours. This is a **licensed exception** to §8.6's "tokens, never raw hex":
  the exception is confined to inline provider marks, documented at the component, and no other surface
  inherits it. Both themes must be legible — Google's guidelines and GitHub's supply dark variants; use
  them rather than inventing one.

### 4.1 The display name

`handle_new_user` reads the new row's metadata, and the providers do not agree on where a name lives:
Google returns `full_name` and `name`, GitHub returns `name` and `user_name` (and `name` can be
`null`), Facebook returns `name`. The resolution order plus a fallback (the email local part) belongs in
**one** place with a test per provider shape, including the all-absent case — a `null` display name is
how a dashboard header renders as blank.

### 4.2 The limiter

Phase 10 limits sign-in by IP **and** by sha256-hashed email, because an IP limit alone is defeated by a
botnet and an email limit alone by iterating addresses. **An OAuth start carries no email** — the
address only exists after the provider returns — so on that path **only the IP policy applies**. This is
not a gap to fix: there is no credential to guess at an OAuth start, so the attack the email policy
exists to stop does not exist there. Written down so a future reader does not read the asymmetry as an
oversight, and so the callback is not accidentally left with no policy at all.

---

## 5. The privacy policy becomes false, and is fixed in the same PR

This is the part most likely to be forgotten and is the one with a legal edge.

> [`en.json:489`](../../src/i18n/messages/en.json) — `privacy.processorsBody` — currently says Supabase
> and `[HOSTING PROVIDER]` "are **the only third parties** that handle your data on our behalf".

The day an OAuth button ships, that sentence is untrue: an identity provider receives the fact that this
person is authenticating to this application. Phase 24 shipped the policy as a **flagged template**
requiring qualified review before public launch, and this phase must not let a true sentence quietly
become a false one in between.

So, in the same PR, in **both** catalogs:

- The processor paragraph is amended to name the identity providers and what they receive.
- A note is added for the qualified reviewer that an IdP may be a **separate controller** rather than a
  processor — which is a legal characterisation, not an engineering one, and is precisely why the
  `[BRACKETED]` review gate exists.
- The Art. 13 section gains the legal basis and the fact that using a provider button transmits data to
  that provider.

**Facebook additionally requires a data-deletion callback** to satisfy Meta's platform terms. The
product already has real erasure ([Spec 19](19-data-rights.md)) driven from
`auth.getUser().id`; a Meta-initiated deletion request is a *different* ingress with a signed payload,
and — per §6 — it is part of the Facebook row, not the Google/GitHub ship.

---

## 6. Facebook is sequenced last, and the phase does not wait for it

Google and GitHub are a client id, a secret, a dashboard toggle and a callback URL. Facebook is:

- a Meta app, in a business account;
- a live-mode privacy-policy URL (which is why [Spec 27](27-the-mark.md) and Phase 24's `/privacy` come
  first in the tier order);
- **App Review** for the `email` permission, with a review turnaround nobody in this repo controls;
- a data-deletion callback (§5).

This repo has a precedent for exactly this shape and it is a good one: [Spec 16 §6.3](16-site-adapters.md)
pre-authorised Glassdoor's removal — attempt it last, timebox it, and write down the reason rather than
ship something that silently degrades. Facebook is therefore a **row that flips**: the phase ships on
Google + GitHub with the Facebook button absent (not disabled — a greyed-out provider button is a
support question), and the button lands when review clears, in a follow-up whose only content is the
button and the deletion callback. If review does not clear, the outcome is written into this spec and
the tier still closed.

---

## 7. Testing

- **Display-name resolution** — pure, per provider metadata shape, including all-absent → email local
  part.
- **The OAuth start** — asserts `redirectTo` resolves to `/auth/callback` from configuration, never a
  literal (the `api-base.ts` lesson: an origin written down twice is an origin that will disagree).
- **`next` allowlist** — already tested from Phase 16; a case is added for an OAuth-shaped `next` so the
  guard's coverage names this caller.
- **No provider disclosure** — a failed password sign-in for an OAuth-only address returns the **same**
  response as any other failed sign-in. This is the Spec 12 assertion applied to a new surface.
- **Login-page render** — the provider buttons are present, labelled, and reachable by keyboard; the
  email form is still present (this phase adds, it does not replace).
- **`e2e/a11y.spec.ts`** — the login page is already audited in both themes; the new buttons must pass,
  which includes contrast on the brand marks (§4).
- **A real OAuth round trip is a manual step**, per provider, against the dashboard configuration —
  three third-party redirect flows are not something this suite fabricates, and Phase 25's rule stands:
  the harness never invents a session. The manual checklist is part of the definition of done.

---

## 8. Out of scope (deliberately)

- **Removing email/password.** Explicitly kept: it is the only method with no third party in it, and
  Phase 16's recovery flow exists for it.
- **Magic links / OTP.** A fourth method, and the one most likely to collide with the reset flow's
  token handling.
- **Apple, Microsoft, LinkedIn.** LinkedIn is tempting for a job-search product and is a separate
  review process for a provider whose API terms change; not this phase.
- **Multi-factor authentication.** A real feature with recovery-code handling of its own.
- **An account-settings panel for linking or unlinking providers after the fact.** Linking happens at
  sign-in (§2); a management UI is a follow-up with its own unlink-the-last-method trap.
- **Anything in the extension** (§3).

---

## 9. Definition of done

- [ ] Google and GitHub buttons on the login surface, calling `signInWithOAuth` → `/auth/callback`.
- [ ] Linking behaviour verified against §2: a verified email lands in the existing account; an
      unverified one links nothing.
- [ ] Display-name resolution in one tested place, with a fallback.
- [ ] No response, anywhere, discloses which providers an address uses (tested).
- [ ] Brand marks per guidelines, both themes legible, the raw-hex exception documented at the
      component.
- [ ] **`privacy.processorsBody` and the Art. 13 section amended in both catalogs**, with the
      separate-controller note flagged for the qualified review Phase 24 already requires.
- [ ] The §4.2 limiter asymmetry written into the code comment.
- [ ] Manual round trip completed for each shipped provider.
- [ ] Facebook: recorded as pending review, absent from the UI, with §6's outcome written down either
      way.
- [ ] Gate green: typecheck · lint · `test:coverage` ≥85% · build.

**Outside the repo (operator actions):** enable each provider in the Supabase dashboard with its client
id and secret; add the production and local callback URLs to the redirect allowlist and **set the Site
URL** (Spec 12's silent-fallback trap); create the Meta app and submit App Review for `email`.
