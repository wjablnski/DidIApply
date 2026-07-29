# Tier 7 specced — traffic analytics & attack visibility (spec only, no code)

**Date:** 2026-07-29 · **Spec:** [25 — Traffic Analytics & Attack Visibility](../specs/25-traffic-analytics.md) · **Code change:** none

## 1. Why now

Every in-repo tier closed with Phase 26, so anything new opens a Tier 7 — and the backlog's own rule is
that a tier gets specced before it gets built. The request behind this one: *find a free provider that
shows what people see, what pages they visit, what endpoints they call, and whether we are being
DDoSed.*

## 2. The one decision the spec hangs off

**That is three questions, not one, and they have three different answers.** Page journeys can only come
from the browser (a vendor). Endpoint volume can only come from the server — and is **already being
counted**. And the third one is the reason the spec exists in this shape: **a client-side script can
never detect a DDoS.** A flood does not execute JavaScript, does not fetch a beacon, and if it reaches
the application at all then the application is already down and its analytics with it. Attack mitigation
is an **edge** concern, which [Spec 09 §8](../specs/09-abuse-protection.md) wrote down and backlog item
4.3 already owns; the most this repo can honestly offer is the **symptom** plus a link to the control.

## 3. What the spec pins

**The URL is not safe to send.** A page-view beacon ships the URL it is on, and in this app that URL is
`/dashboard?job=<uuid>` (a row in someone's board), `/reset-password/confirm?…` (a live credential), or
`/admin/observability` (a surface Spec 20 §6 answers with 404 rather than 403 precisely so it stays
unenumerable). So the path is scrubbed in a pure, tested module **before** anything is sent, the query
string never leaves, and the scrub is an **allowlist** — an unknown route degrades to `/(other)`, so a
new page that leaks something is invisible by default rather than published by default.

**The privacy posture is a constraint, not a preference.** Phase 24 published "no trackers, no cookie
banner" and a processor list under Art. 13. A vendor that sets an identifying cookie therefore does not
add analytics to this product; it adds a consent banner, a consent store, a `/privacy` paragraph, and
turns a true published sentence into a false one. Cookieless, IP-anonymising, EU-processing and
portable are hard requirements — which is what rejects GA4 outright and PostHog on §4.3 (session replay
and autocapture would record what someone typed into a job-search board, the most private thing this
product touches).

**The endpoint half is a read, not a pipeline.** Spec 09's limiter has been writing one row per caller
per window — for `/api/parse-job`, sign-in and sign-up — since Phase 10, and nothing has ever read it.
Phase 27 adds a Traffic panel to the existing operator page: volume, **distinct subjects** (5 000
requests from one caller and one request from 5 000 callers are identical in a total and nothing alike
in that pair), rejections, "last 24 hours" — because the table self-prunes past a day, and the panel
says so rather than implying a history it does not keep. **No migration.**

**It aggregates and never lists.** `rate_limit_hits.subject` holds plaintext IPs (only emails are
hashed), and Spec 19 §2 lists the table as one erasure does not reach *on the grounds that it is a
self-pruning counter nobody reads*. Rendering a subject would quietly make that inventory wrong, so the
panel shows counts and never a subject, and blocking a specific address stays an edge job.

## 4. The open decision (the user's)

The vendor. **Recommended: Vercel Web Analytics** if the app is deployed on Vercel — it adds no company
to the processor list that the hosting arrangement has not already added, and it is the least code.
**Umami Cloud (EU)** otherwise, or if walking away with the data matters more than the integration cost.
Cloudflare Web Analytics is the third real candidate and has one argument the others do not: it would
collapse §4 and §6 into one account.

The spec is complete without the answer, exactly as [Spec 15](../specs/15-follow-up-reminders.md) is
complete without its email vendor. Phase 27 does not start until the row is picked.

## 5. Verification

No production code changed. `docs/specs/25-traffic-analytics.md` added, indexed in
[`docs/specs/README.md`](../specs/README.md) and in the CLAUDE.md spec table; Tier 7 opened in
[`docs/backlog.md`](../backlog.md) with items 7.1–7.3 and the blocking decision recorded.
