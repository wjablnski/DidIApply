# Spec 25 — Traffic Analytics & Attack Visibility

**Status:** 🟡 Partly shipped — §5 landed as **Phase 27a** (2026-07-29); §4 still blocked on the
vendor decision (§4.5) · **Tier:** 7 (opens it) · **Phase:** 27

---

## 1. Why

The product can describe **itself** in detail and its **audience** not at all. Phase 23 records why a
parse failed; Phase 18 and Phase 26 measure a user's own job search. Nothing anywhere answers:

- how many people reach the landing page, and how many of them ever sign up;
- which pages they visit, in what order, and where they leave;
- which endpoints get called, how often, and by whom in aggregate;
- whether a traffic spike is a launch, a scraper, or an attack.

Today the honest answer to "how is the site doing?" is a Supabase row count and a bill. That was fine
while the product had no public surface. It has one now — a landing page, a `/privacy` page a Chrome
Web Store submission points at (Tier 4.4), and a public API ingress — and a product that cannot see its
own traffic cannot tell a good week from an incident.

## 2. The governing decision

**These are three different questions with three different answers, and conflating them is how this
work goes wrong.**

| Question | Where the answer can possibly come from | Owner |
| --- | --- | --- |
| What do people **see** — pages, journeys, drop-off? | The browser. Only a client-side beacon knows a human rendered a page. | A vendor (§4) |
| What **endpoints** get called, how often? | The server. The extension's ingress and the auth surface are already counted. | This repo (§5) |
| Are we being **attacked / DDoSed**? | The **edge**, before the request reaches the app. | The platform (§6) |

The third row is the one worth stating loudly: **a client-side analytics script can never detect a
DDoS.** A flood does not execute JavaScript, does not load a beacon, and in the case that matters most
never reaches the application at all — if it does reach the application, the application is already
down and its analytics with it. Any spec that promises attack detection from a `<script>` tag is
promising something structurally impossible. What §5 and §6 can offer is **the symptom** (an ingress
counter going vertical) and **the actual control** (edge rules), which are worth having and are not the
same thing.

## 3. What must not change

This product's privacy posture is not incidental — it is written down, published, and shipped:

- **[Spec 19](19-data-rights.md) / Phase 24: no cookie banner**, on the stated grounds that the product
  sets exactly two cookies (session, locale) and runs **no trackers**. A vendor that sets an
  identifying cookie does not add analytics to this product; it adds a **consent banner, a consent
  store, and a paragraph to `/privacy`** — and turns a true sentence in a published policy into a false
  one.
- **`/privacy` lists processors** (Art. 13). Any vendor becomes a **new processor entry** and, if it
  processes outside the EEA, a transfer disclosure. Adding one is a product decision, not a dependency
  bump.
- **[Spec 20](20-observability.md): record diagnostics, never content or identity.** `parse_failures`
  deliberately holds a **host, not a URL**, and **no `user_id`**, so Spec 19's erasure has nothing to
  reach. Analytics must not quietly reintroduce what that spec spent a phase excluding.

Therefore the vendor constraints are hard, not preferences:

1. **Cookieless** — no `document.cookie`, no `localStorage` identifier, no fingerprinting-based
   identity. If it needs consent, it is out.
2. **No personal data leaves the app** — IPs anonymised or discarded at ingest, EU processing
   preferred, a DPA available.
3. **Self-hostable or portable** as an escape hatch, so this decision is reversible.
4. It must be possible to **not load it at all** for signed-in users if that turns out to be the right
   call — the interesting question here is about the **public** funnel, not about watching customers
   use the board.

## 4. What people see (the vendor half)

### 4.1 The rule that carries this section: the URL is not safe to send

A page-view beacon sends **the URL it is on**. In this app that URL is not neutral:

| URL | What a naive beacon would ship to a third party |
| --- | --- |
| `/dashboard?job=<uuid>` | A **job id** — a row in the user's own board, linkable back to them by anyone holding both datasets. |
| `/reset-password/confirm?...` / `/auth/callback?code=…` | A **recovery / auth token**. Not "sensitive analytics", a live credential in a vendor's logs. |
| `/admin/observability` | The existence of an operator surface, which Spec 20 §6 answers with **404 rather than 403** precisely so it stays unenumerable. |

So: **the path is scrubbed before it is sent, in one pure function, and the query string is never
sent.** Not "the vendor promises to strip it" — the vendor never receives it.

- Query strings and hashes: **dropped entirely**.
- Dynamic segments: **collapsed to a token** (`/dashboard`, not `/dashboard/<id>`).
- An allowlist, not a denylist: a path that does not match a known route reports `/(other)`. A new
  route that leaks something is then invisible-by-default instead of published-by-default, which is the
  correct direction for a mistake to fall.
- `/auth/*`, `/reset-password/*` and `/admin/*` are **not tracked at all**.

The scrubber is a pure module (`src/features/telemetry/lib/path.ts`) with colocated tests, and the
tests are the point: one per row of the table above, plus a case asserting an unknown path degrades to
`/(other)`.

### 4.2 What is worth measuring

Page views on the **public** surface, plus a small, closed set of named events that answer real product
questions — not "engagement":

| Event | The question it answers |
| --- | --- |
| `signup_started` / `signup_completed` | Does the landing page convert, and where in the form does it fail? |
| `extension_cta_clicked` | Does anyone act on the Web Store CTA (Tier 4.4)? |
| `job_saved_first` | Does a new account ever reach one saved job — the product's actual activation moment? |

Events carry **no parameters** in the first cut. A property is a place to accidentally put a job title.

### 4.3 What is explicitly out of scope

**No session recording, no heatmaps, no autocapture.** Those record what a user typed into a job-search
board — the single most private thing this product touches. This rules out the otherwise-attractive
free tiers built around them; the fact that a feature can be disabled is not the same as a vendor whose
product it is not.

### 4.4 Candidate providers (free tiers, as of 2026-07)

| Provider | Free tier | Cookieless | EU processing | Self-host escape | Notes |
| --- | --- | --- | --- | --- | --- |
| **Vercel Web Analytics** | Included on Hobby (event cap per month); Pro includes an allowance | Yes | Vendor-dependent | No | Zero-config for the App Router; **no new company** in the processor list if the app is already hosted on Vercel — which is the strongest argument any candidate has here. First-party beacon path, so ad blockers hurt it less. |
| **Cloudflare Web Analytics** | Free, no event cap | Yes | Global edge | No | Pairs with §6: the same account that answers "are we being attacked" also answers "how many visitors". Weakest at custom events. |
| **Umami Cloud** | Free tier (event cap, few sites) | Yes | Yes (EU region) | **Yes** (open source) | The best fit for constraint §3.3 — the same product can be self-hosted later with no re-instrumentation. |
| **Plausible** | No free tier (trial only) | Yes | Yes | Yes | Would be the default if it were free; listed so its absence reads as a decision. |
| **PostHog** | Large free tier | Only if configured | Optional EU | Yes | **Rejected** under §4.3 — session replay and autocapture are the product, and its default identification is cookie-based. |
| **Google Analytics 4** | Free | No | No | No | **Rejected outright** — cookies (⇒ banner), a transfer disclosure, and exactly the posture Phase 24 published the opposite of. |

### 4.5 The open decision

**Recommended:** **Vercel Web Analytics** if the app is deployed on Vercel — it adds no company to the
processor list that the hosting arrangement has not already added, and it is the least code. **Umami
Cloud (EU)** otherwise, or if being able to walk away with the data matters more than the integration
cost.

This is a **vendor decision and therefore the user's**, exactly as [Spec 15](15-follow-up-reminders.md)'s
email provider is. The spec is complete without it; Phase 27 does not start until the row is picked, and
the choice is recorded here when it is.

## 5. What endpoints get called (this repo's half)

**The counting already exists.** Spec 09's limiter writes one row per caller per window to
`rate_limit_hits` for every `/api/parse-job` call, every sign-in and every sign-up. Nothing reads it.
So this half of the work is a **read**, not a pipeline:

- A **Traffic** panel on the existing `/admin/observability` page (Spec 20 §6's operator gate, unchanged
  — the same `has_role('operator')` RPC, still `notFound()` for everyone else).
- Per bucket (`parse:ip`, `parse:user`, `signin:ip`, …): **requests per window over the last 24 hours**,
  a sparkline, and the count of **distinct subjects** — one caller making 5 000 requests and 5 000
  callers making one each look identical in a total and completely different in that pair.
- A **rejection count** — windows where `hits` exceeded the policy limit. This is the closest thing the
  application has to "someone is hammering us", and it is honest about being a symptom (§6).
- **Retention is already handled**: the table self-prunes windows older than a day (0004's opportunistic
  sweep). The panel therefore shows *today*, and says so, rather than pretending to a history it does
  not keep. Extending retention is **not** in this spec — it would turn a self-pruning counter into a
  stored log of IP addresses, which is a different privacy decision (§5.1).

### 5.1 The rule for this panel

`rate_limit_hits.subject` holds `ip:<addr>` **in plaintext** (only emails are hashed). Spec 19 §2 lists
this table as one erasure does not reach, on the explicit grounds that it is a self-pruning counter
nobody reads.

**So the panel aggregates and never lists.** Counts, distinct-counts, and a per-bucket sparkline —
never a table of subjects, never an IP rendered to a screen, never a sort-by-noisiest with the culprit
named. The moment an operator page displays IP addresses, this stops being a counter and becomes a
surveillance surface with a retention policy, and Spec 19's inventory becomes wrong. If blocking a
specific address is ever needed, that is §6's job, at the edge, where the address is already visible for
an operational reason.

## 6. Are we being attacked (the platform's half)

Nothing new is built here, because [Spec 09 §8](09-abuse-protection.md) already wrote it down and
[backlog](../backlog.md) item **4.3 (Edge WAF)** already owns it: volumetric traffic has to be absorbed
**before** it reaches the application, and the limiter — which **fails open** by design, so that its own
outage cannot lock users out — is cost protection, not DDoS mitigation.

What this spec adds is the **connection**, so the two stop being separate facts:

- The Traffic panel (§5) states plainly that it shows *what reached the app*, and links to the edge
  dashboard as the place where *what did not* is visible.
- 4.3's checklist gains one item: whichever edge provider is configured, its analytics/firewall view is
  the DDoS answer, and its link belongs on the operator page.

If §4.5 chooses Cloudflare, §4 and §6 collapse into one account, which is a real argument in its favour
and not a decisive one.

## 7. Definition of done

- [ ] The vendor row of §4.4 is chosen and recorded here (§4.5).
- [ ] Path scrubber (`telemetry/lib/path.ts`), pure, with a test per row of §4.1's table and the
      `/(other)` fallback.
- [ ] Beacon mounted in the root layout, loading **only** the chosen vendor, no cookie set — verified by
      asserting `document.cookie` is unchanged in an e2e check.
- [ ] The three §4.2 events fire, with no parameters.
- [x] Traffic panel on `/admin/observability`: per-bucket volume, distinct subjects, rejections, "last 24
      hours" stated, **no subject ever rendered** (Phase 27a).
- [ ] `/privacy` gains the processor entry and one plain sentence about what is measured — in **both**
      catalogs, Polish first.
- [ ] The CSP allows exactly the beacon origin and nothing else. [Spec 28](28-the-frame.md)'s
      `connect-src` (`src/lib/csp.ts`, Phase 30) is where this lands — the vendor's origin (and its
      beacon's `connect-src`, if different) is added there **in the same PR that mounts the beacon**,
      never after: the beacon script tag can ship first and appear to work, then silently fail the
      moment it tries to `fetch`/`sendBeacon`, and a CSP violation report (still report-only until Spec
      28's own DoD flips it to enforcing) is an easy first symptom to miss.
- [x] Gate green for the §5 half: typecheck · `eslint .` · `test:coverage` ≥85% · build (Phase 27a).
- [x] No migration. This phase adds no table, and if it seems to need one, re-read §5. (Phase 27a added
      none; the panel is a read of `rate_limit_hits`, and extending its retention is still declined.)

## 8. Deliberately not in this spec

- **A `page_views` table of our own.** Writing every visit to Postgres makes the app slower, the bill
  larger, and the privacy story worse, to reproduce a free product badly.
- **User-level analytics.** Who did what, per account, is not a question this product needs answered
  about the people who trust it with their job search.
- **A/B testing, funnels beyond §4.2, cohort retention.** Every one of them wants an identifier, and an
  identifier wants a cookie, and a cookie wants a banner.
- **Uptime / error monitoring (Sentry).** Spec 20 §8 declined it for reasons that have not changed; this
  is not a re-opening of that decision.
