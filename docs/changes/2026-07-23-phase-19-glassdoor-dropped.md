# Phase 19 — Glassdoor dropped (board 6 of 6); the phase closes

**Date:** 2026-07-23
**Spec:** [16 — More Site Adapters](../specs/16-site-adapters.md) (§1, §5, §6 row 6, §6.3)
**Scope:** one match pattern **removed** from the extension manifest, plus documentation. No new code,
no DB change, no API change.

---

## The outcome §6.3 pre-authorised

Spec 16 ordered Glassdoor last and wrote the decision in advance:

> Attempt it **last**, timebox it, and if the markup yields nothing stable, **remove the match
> pattern** rather than ship an adapter that silently degrades. Shipping a board we cannot keep
> working is a worse promise than not listing it.

The attempt never reached the stability question, because **no markup could be obtained at all**.

---

## What was observed

Every route answers a non-browser client with a **403 `Security | Glassdoor`** interstitial:

| Route | Result |
| --- | --- |
| `/Job/…-jobs-SRCH_….htm` (listing) | 403, no `ld+json`, no `JobPosting` |
| `/job-listing/….htm` (posting) | 403, same page |
| `glassdoor.pl/Praca/…` | 403, redirected to `glassdoor.com` |
| origin root | 403 |
| `/robots.txt` | 200 — and it disallows `/jobview/`, `/partner/`, `/job-listing/*_IE*.htm`, `/Job/*_IP*` |

Nothing in this branch works around either the interstitial or `robots.txt`, and neither is treated as
an obstacle to route around. They are the answer.

---

## What is *not* being claimed

**Not** that the content script would fail for a real user. It might work fine — it runs in the user's
own logged-in session and sees exactly what the user sees. Spec 16 §6.3 said so from the start, and
nothing here contradicts it.

The claim is narrower and sufficient: **no selector in an adapter could be verified, and none could
ever be re-verified** when the board changes its markup ([§9](../specs/16-site-adapters.md)). Anything
shipped would be a guess maintained by nobody — which is the precise failure §6.3 exists to prevent.
Under [§5](../specs/16-site-adapters.md)'s rule, restated one PR ago for Indeed's side pane — *an
unverified surface is not claimed* — the whole-origin pattern goes.

---

## Why leaving it was never the neutral option

Two things make "just leave the pattern, JSON-LD might work" the wrong reading:

- **Without an adapter there is no rendered-title veto.** [§3.1](../specs/16-site-adapters.md) is
  about exactly this: on a client-routed board — which Glassdoor is — a surviving content script with
  no title anchor captures the *previous* posting after an in-page navigation. Not thin: wrong.
- **A match pattern is a permission claim.** `https://*.glassdoor.com/*` is whole-origin, so the
  install prompt reads "read and change all your data on this site" for a site users mostly browse for
  salaries and reviews. Removing it makes the prompt smaller and more honest.

One thing that **stays**: `glassdoor.com` remains in `JOB_BOARD_HOSTS`
([heuristics.ts](../../src/features/ghostbuster/heuristics.ts)). That list keeps
`isCompanyDomainMismatch` from calling an aggregator's own domain a mismatch, and it is correct
whether or not we capture from the board — a job saved from Glassdoor by hand (Spec 11) still benefits.

---

## Phase 19 closes

| Board | Outcome |
| --- | --- |
| NoFluffJobs | ✅ [change log](2026-07-22-phase-19-nofluffjobs-adapter.md) — `preferRenderedRange`, the first Tier-1 exception |
| theprotocol.it | ✅ [change log](2026-07-22-phase-19-theprotocol-adapter.md) — no JSON-LD at all; first Tier-2 `postedAt` |
| Bulldogjob | ✅ [change log](2026-07-22-phase-19-bulldogjob-adapter.md) — a board that blends its own salary blocks |
| RocketJobs | ✅ [change log](2026-07-23-phase-19-rocketjobs-adapter.md) — a posting page renders other postings' facts |
| Indeed | ✅ [change log](2026-07-23-phase-19-indeed-adapter.md) — a match pattern narrowed; Tier 1 learns to decline |
| Glassdoor | ❌ dropped — this entry |

Five adapters shipped, one board declined with its reason written down, and the manifest ends the
phase claiming **less** of the web than it did at the start while capturing more of it. Coverage of
the Polish market goes from three boards to eight.

## Follow-ups

- Restoring Glassdoor is one manifest line plus an adapter, the day its markup can be sampled without
  circumventing anything.
- Adapter rot has no detection yet — [backlog 4.2](../backlog.md) — which is the same gap that made
  an unverifiable adapter unacceptable here.
- Next: **Phase 20** ([Spec 17](../specs/17-capture-retry-queue.md), failed-capture retry queue).
