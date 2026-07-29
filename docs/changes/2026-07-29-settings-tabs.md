# 2026-07-29 — `/settings` split into tabs

**Spec:** [19 — Data Export, Deletion & Privacy Policy §6.1](../specs/19-data-rights.md) (new amendment)
· [24 — Momentum Analytics §5.3](../specs/24-momentum-analytics.md) (amended)
**Type:** UI restructure. No migration, no new dependency, no Server Action change.

---

## Why

`/settings` shipped in Phase 24 as one column with one panel (export + danger zone), and Phase 26 added
a second (the weekly target) above it. Read in order, the page said: *set a goal → download your data →
**permanently delete your account***. That is the defect. Those three are not steps of one task — they
are a preference, a data right and an irreversible act — and the layout put a control that destroys an
account **one scroll below a number input**, on the page a user opens to change a weekly goal.

It is also the page most likely to keep growing: every future preference either goes into that same
column, pushing the delete panel further down while making it no less reachable, or has nowhere to go.

## What changed

Three tabs, drawn along the line the user is actually on:

| Tab | Holds |
| --- | --- |
| **Job search** / *Szukanie pracy* | The weekly target (Spec 24 §5.3). Where the next preference goes. |
| **Your data** / *Twoje dane* | Export — Arts. 15 & 20. |
| **Account** / *Konto* | The danger zone — Art. 17. |

- **Order is `preferences → data → account`, and the fallback is the first tab**, so a stale link, a
  typo or a hostile URL can never *open* the delete panel.
- **The tab is in the URL** — `/settings?tab=data` is a real link and survives a reload. It is therefore
  untrusted input: [`resolveSettingsTab`](../../src/features/account/lib/settings-tabs.ts) is pure,
  colocated-tested, and narrows an unknown / missing / repeated (`?tab=a&tab=b` arrives as an array) /
  non-string value to the default without throwing — the posture `resolveTimeZone` already takes toward
  its cookie.
- **`history.replaceState`, not `router.replace` and not `push`.** The server render does not depend on
  the tab beyond its initial value, so a soft navigation per click would re-run the page's Supabase read
  to produce identical markup; and three tabs on one page are not three history entries — pushing would
  make Back mean "previous tab" and trap the user on `/settings`.
- **Every panel stays server-rendered** and is handed to the client tab strip as a prop
  ([`settings-tabs.tsx`](../../src/features/account/components/settings-tabs.tsx)), which owns the
  active tab and nothing else. No fetch moved to the browser, no data crosses the boundary that did not
  before, and the SSR output still contains all three panels.
- Copy: a new `settings.tabs.*` block in **both** catalogs, and `settings.title` / `subtitle` /
  `dashboard.settings` now say **Settings** / **Ustawienia** rather than "Account & data", which stopped
  being true when the page gained a preference.

## What deliberately did not change

- **Deletion's guards.** Typed-email confirmation, the Phase 10 rate limit, and the id taken from
  `auth.getUser()` — never the request body. A tab is navigation; it is not, and does not replace,
  confirmation.
- **The export path** — still four RLS-scoped selects through the user's own session, assembled
  client-side, persisting nothing.
- **No new state, no migration, no route.** `/settings` is still one protected page.

## Verification

typecheck ✅ · `eslint .` ✅ · `test:coverage` ✅ (99.0%) · build ✅ (`/settings` still registered).
