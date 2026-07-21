# Spec 15 — Follow-up Reminders

**Status:** 🟡 Draft — **blocked on a decision only the owner can make (§3)**
**Phase:** 19
**Backlog item:** [2.3](../backlog.md#tier-2--turn-a-database-into-an-insight)
**Depends on:** [Spec 10](10-ghosting-detection.md) (what to nudge about), [Spec 13](13-application-timeline.md) (where to record it)

---

## 1. Goal

Contact the user when something needs their attention, so the product works **while they are not
looking at it**.

Nothing in the app has ever reached out. A tracker you must remember to open is a spreadsheet with
rounded corners — and Phase 14 already computes the thing worth saying: *these three applications
have gone quiet*.

---

## 2. Why this is a draft and not approved

Every other spec in this repo could be implemented from the repo. This one cannot. It needs an
**email vendor**, an **API key**, a **sending domain with DNS records**, and a **scheduler** — money,
credentials and DNS, none of which should be chosen unilaterally. §3 is the decision; the rest is
ready to build once it is made.

---

## 3. The decision needed

### 3.1 Transport

| Option | For | Against |
| --- | --- | --- |
| **Resend** | Purpose-built for transactional email, clean API, generous free tier, easy DNS setup | Another vendor, another key |
| **Supabase built-in SMTP** | Already there, no new vendor | Heavily rate-limited, meant for auth mail only, poor deliverability — Spec 12 already flags it as unfit |
| **Postmark / SES** | Best-in-class deliverability | Heavier setup; SES needs a sandbox exit |

**Recommendation: Resend.** The volume is low, the templates are simple, and the setup cost is an
afternoon rather than a week. It also keeps auth email (Supabase) and product email (Resend) on
separate reputations, so a bounced digest cannot hurt password resets.

### 3.2 Schedule

| Option | For | Against |
| --- | --- | --- |
| **Vercel Cron** | Already the hosting platform; declared in `vercel.json` | Tied to Vercel |
| **Supabase `pg_cron` + Edge Function** | Runs next to the data | A second runtime to maintain |
| **GitHub Actions schedule** | Free, visible | Not a scheduler — no retries, clock drift, wrong tool |

**Recommendation: Vercel Cron**, one daily run.

### 3.3 What is needed from the owner

- Which transport (a recommendation is above)
- A **sending domain** (e.g. `mail.didiapply.app`) and access to add DNS records
- The API key placed in the environment — **never in the repo**

---

## 4. What gets sent

**One digest, not one email per event.** A message per ghosted application is how a useful product
becomes a filtered folder. One email, at most weekly, listing what changed.

Content, in priority order: applications that crossed into `ghosted_likely`, applications now `stale`
and worth a follow-up, and a one-line pace figure. If none of those apply, **nothing is sent** — an
email that says "nothing to report" is a broken product, not a considerate one.

---

## 5. Consent, and the rules this has to follow

Non-negotiable, and the reason this spec is not merely "wire up an API":

- **Opt-in, stored per user.** A new `email_preferences` column or table, default **off**. A tracker
  is not permission to email somebody.
- **One-click unsubscribe** in every message, working **without a login** (a signed token, not a
  guessable id), plus the `List-Unsubscribe` header.
- **GDPR:** the address is already held for auth; using it for product mail is a *new purpose* and
  needs its own consent record — timestamp and source, not just a boolean.
- **Never include job or company names in the subject line.** Job searching is confidential and
  subject lines show up on lock screens and over shoulders.

---

## 6. Idempotency

A cron that runs twice must not send twice. Each digest is keyed by `(user_id, period)` and recorded
before send; a re-run finds the record and stops. The scheduler *will* double-fire eventually — every
scheduler does — and "we emailed everyone twice" is the kind of bug users leave over.

---

## 7. Testing

- Digest **selection** (who gets what, and who gets nothing) is pure and fully tested — that is the
  whole product decision.
- The "nothing to report ⇒ no email" case gets an explicit test, because it is the one a refactor
  silently breaks.
- Idempotency: the same period twice produces one send.
- Unsubscribe-token signing and verification, including a tampered token.
- The transport itself is injected and stubbed; no test sends mail.

---

## 8. Definition of done

- [ ] §3 decided, domain verified, key in the environment
- [ ] Opt-in preference with a consent record (default off)
- [ ] Digest selection: pure, tested, silent when there is nothing to say
- [ ] Idempotent per `(user_id, period)`
- [ ] One-click unsubscribe without login, plus `List-Unsubscribe`
- [ ] No job or company names in subject lines
- [ ] pl/en templates; typecheck, coverage, build green
