# Spec 35 — Reading Recruitment Email (the Forwarding Address)

**Status:** 🟢 Approved (direction) · **Tier:** 11 · **Phase:** 37
**Migration:** `0019_inbound_email.sql`
**Depends on:** [10](10-ghosting-detection.md) (suggest, never move), [13](13-application-timeline.md)
(the event log), [18](18-duplicate-detection.md) (title matching), [19](19-data-rights.md) (inventory,
erasure), [33](33-employer-response-signal.md) (`company_key`), [34](34-period-and-auto-ghost.md)
(automatic ghosting, amended here)
**Blocked on (outside the repo):** a domain whose DNS is on Cloudflare (§7)

---

## 1. Why

The board only knows what the user tells it. The fact that actually moves an application (*the
company wrote back*) arrives in the user's mailbox, and the card stays in `applied` until the user
remembers to drag it. Phase 36's automatic ghosting makes that worse: a job whose rejection sat
unread in the inbox for 30 days is moved to `ghosted`, which is the wrong lane *and* the wrong
input for Spec 33's employer signal.

The user asked for the app to read their recruitment email. Three ways were weighed:

| Way | Verdict |
| --- | --- |
| OAuth to Gmail/Outlook (`gmail.readonly`) | **Rejected.** A *restricted* Google scope needs a paid annual CASA audit to go public. It does not cover wp.pl or other Polish providers at all. |
| IMAP with the user's mailbox password | **Rejected outright.** It would make a third party's mailbox password the most valuable secret in the system. |
| Extension reads the open webmail tab | **Rejected.** It only works for mail the user already opened, needs a DOM adapter per webmail, and widens `host_permissions`. |
| **A per-user forwarding address** | **Chosen.** The user sets a filter in their own mailbox. We see only what they forward, it works with every provider, and we hold no credential. |

## 2. The governing rule

**An email is evidence for a suggestion, never a status move.** Classifying free text with
deterministic rules will be wrong sometimes. A wrong *suggestion* costs one click to dismiss. A
wrong *move* silently corrupts the board, the response rate (Spec 14), the funnel (Spec 24) and,
through Spec 33, other users' scores. So this is Spec 10 §5 restated for a new input. Spec 34's
automatic ghosting is the only automatic move, and it stays the only one.

Two more rules follow from it:

- **No body is stored.** We keep what a suggestion needs (date, sender *domain*, a truncated subject,
  the detected stage) and nothing else. The body exists in memory for one request.
- **No LLM** (Spec 02's standing rule). Classification is pure rules, pl + en, unit-tested.

## 3. The address

- Each user gets one address, `<token>@in.<domain>`, where `token` is 128 bits of randomness,
  base32-lowercased (26 chars). The address *is* the credential, the same way an unlisted calendar
  feed URL is.
- Shown in `/settings` → **Job search** tab with a copy button and short instructions for Gmail,
  Outlook and wp.pl (catalog copy, both locales).
- **Regenerate** revokes the old token at once (`revoked_at`). Nothing else rotates it. Mail to a
  revoked or unknown token is dropped with no reply (a bounce would confirm which tokens exist).
- **Off by default.** No address exists until the user presses *Turn on*. Turning it off revokes it.

### 3.1 Provider verification mail

Gmail (and some other providers) will not forward automatically until the target address confirms
a code. That confirmation mail arrives at *our* address, so a user who cannot see it can never finish
setup. A message from a known forwarding-verification sender (`forwarding-noreply@google.com`,
Outlook's equivalent) therefore skips classification, and its confirmation code/link is shown in
`/settings` for 24 hours. This is the **only** case where any text from a body is persisted, and it is
deleted after 24 hours.

## 4. The pipeline

```
user's mailbox ──filter/forward──▶ Cloudflare Email Routing (catch-all on in.<domain>)
   ──▶ Email Worker (workers/inbound-email/)  : size cap, MIME parse, drop attachments, HMAC-sign
   ──▶ POST /api/inbound-email (Next)         : verify HMAC, Zod, rate limit, classify, match
   ──▶ ingest_inbound_email(...) RPC          : security definer, token → user, insert suggestion
```

### 4.1 The Worker is dumb on purpose

It does exactly four things: reject messages > 256 KB, parse MIME (`postal-mime`), keep `from`,
`subject`, `date` and the **text** part truncated to 32 KB, and POST them with an
`X-DIA-Signature: HMAC-SHA256(body, INBOUND_HMAC_SECRET)` header. It does no classification, so
the rules live in one TypeScript place under the 85% gate. The Worker is glue and, like the chrome
glue, it is excluded from coverage.

### 4.2 The route

`/api/inbound-email` is a thin handler:

1. Verify the HMAC with a constant-time compare and a 5-minute timestamp window. If it fails, return
   `401`; nothing is recorded.
2. Zod-parse the payload.
3. Rate-limit through the Phase 10 limiter, per token (**100 / day**) and globally for the Worker.
4. Run the pure `classify` and `match` (§5, §6) **before** any write.
5. Call `ingest_inbound_email(token, …)`, a `security definer` RPC that resolves the token to a
   user and inserts one `inbound_messages` row. The route **never** uses the service-role client.
   §8.5's "exactly two sanctioned uses" stays two, and the RPC follows the `record_parse_failure`
   idiom (EXECUTE granted to `anon`, with the table itself RLS-locked against direct writes).
6. Return `204` whatever the outcome, so the Worker learns nothing about which tokens exist.

## 5. Classification (`src/features/inbox/lib/classify.ts`)

Pure function `classify({ subject, text, from }) → { stage, confidence }`:

| `stage` | Suggests | Example triggers (pl / en) |
| --- | --- | --- |
| `rejection` | → `rejected` | „niestety”, „zdecydowaliśmy się na innego kandydata”, "unfortunately", "not to move forward" |
| `offer` | → `offer` | „oferta pracy”, „z przyjemnością przedstawiamy ofertę”, "offer letter", "pleased to offer" |
| `interview` | → `interviewing` | „zaproszenie na rozmowę”, „termin spotkania”, "schedule an interview", "next steps" + a time |
| `received` | `saved` → `applied` only | „dziękujemy za przesłanie aplikacji”, "we received your application" |
| `unknown` | nothing | everything else |

- **Precedence is `rejection` > `offer` > `interview` > `received`.** A polite rejection routinely
  contains "thank you for your application" *and* "interview process"; the negative phrase wins.
- The quoted part of a reply (`> …`, „W dniu … napisał:”, "On … wrote:") is cut before matching, so
  the user's own words never classify the mail.
- `unknown` mail **is not stored at all.** A newsletter forwarded by an over-broad filter leaves no
  trace.
- Tests: a fixture corpus of real-shaped mails (anonymised, hand-written) per stage and locale, plus
  the precedence cases above.

## 6. Matching a mail to a card (`src/features/inbox/lib/match.ts`)

Candidates are the user's **non-archived** jobs in `saved`, `applied`, `interviewing`, `offer` or
`ghosted`. A rejection after an automatic ghost is exactly the correction the feature exists for.

1. **Forwarded by hand:** when `from` is the user's own address, the original sender is read from the
   forwarded header block („Wiadomość przekazana”, "Forwarded message", „Od:/From:”).
2. **Company:** `normalizeCompany` (the Spec 18/33 function, never reimplemented) of the sender's
   display name, and of the sender domain's registrable label, compared to each candidate's
   `company_key`.
3. **ATS senders** (`greenhouse.io`, `lever.co`, `teamtailor.com`, `workable.com`, `recruitee.com`,
   `smartrecruiters.com`, `personio.de`, `pracuj.pl`, `erecruiter.pl`, …) say nothing about the company
   by domain, so only the display name ("Netguru via Teamtailor") and the subject are used.
4. **Tie-break by title:** if several candidates share the company, Spec 18's bigram Dice between the
   subject and each title picks one only if it clears **0.82** and beats the runner-up. Otherwise the
   mail is *unmatched*.
5. **Exactly one** candidate gives a matched suggestion. **Zero or several** gives an *unmatched*
   message, and the user picks the card. The matcher never guesses.

## 7. Data (`0019_inbound_email.sql`)

```sql
inbound_addresses (user_id uuid pk → users on delete cascade, token text unique, created_at, revoked_at)
inbound_messages  (id, user_id → users on delete cascade, job_id → jobs on delete set null,
                   received_at, sender_domain text, subject text check (length <= 200),
                   stage inbound_stage, matched_by text, status suggestion_status default 'pending',
                   resolved_at, created_at)
```

- RLS: the owner may `select` both tables and `update` only `inbound_messages.status`/`job_id`
  (accept, dismiss, assign). No client `insert`. Rows come only from the RPC.
- Sender **domain**, never the address or display name. A recruiter's name is a third party's data
  and the suggestion does not need it.
- **Retention:** resolved rows are deleted after 30 days and pending ones after 90, by a second
  `pg_cron` job (the extension is already enabled by `0018`). Erasure is the existing cascade, so
  Spec 19 §4 needs no new reach.
- **Amends Spec 34 §3:** `auto_ghost_stale_applications()` skips a job that has a *pending*
  matched suggestion received in the last 30 days. A rejection waiting in the inbox must not be
  overtaken by an automatic ghost.

## 8. Surfaces

- **Card:** a small neutral "envelope" marker when a pending suggestion exists. It is **not coloured**,
  because green/amber/red is ghost risk (Spec 07).
- **Detail dialog:** "Email from *netguru.com* on 12 Dec: looks like a **rejection**." Two buttons:
  **Move to Rejected** and **Dismiss**. Accepting calls the existing move action, so the Spec 13
  trigger writes the history row exactly as a drag would and every metric stays consistent.
- **Inbox panel** above the board (only when unmatched messages exist): subject, domain, stage and
  a card picker. Nothing renders when it is empty, the Spec 24 "only when it has something to say"
  rule.
- **Response timing:** v1 records the move at *accept* time, so a late accept inflates time-to-reply.
  Backdating the event to `received_at` would mean writing `job_events` from a new path, which is
  deliberately out of scope until the feature has proved itself.

## 9. Privacy & copy

- Cloudflare becomes a processor (mail transits its Email Routing and Worker). `privacy.processorsBody`
  names it in **both** catalogs in the same PR, and Spec 19 §2's inventory gains both tables
  (retention as §7). Flagged for the qualified review Phase 24 made a launch precondition.
- The settings copy says plainly what is kept (date, sender domain, subject, detected stage) and that
  the message body is not.

## 10. Security notes

- The token is the only thing standing between a stranger and *suggestions* on someone's board.
  The worst case is fake suggestions, never a moved card (§2). Regenerate fixes it.
- HMAC secret `INBOUND_HMAC_SECRET` lives in Vercel and in the Worker (`wrangler secret`). It is never
  `NEXT_PUBLIC_`, and the extension never sees it.
- The route returns an identical `204` for valid, unknown and revoked tokens (the Spec 12
  enumeration-safety posture).
- Subject is plain text, rendered as text, never as HTML.

## 11. Out of scope

OAuth/IMAP mailbox access; storing bodies or attachments; an LLM; automatic status moves; backdated
events (§8); sending email (Spec 15 remains separate and blocked); reading calendar invites into
`next_action_at` (a coherent later phase: an `.ics` attachment is structured data, unlike prose).

## 12. Operator actions (outside the repo)

1. A domain with DNS on Cloudflare; enable **Email Routing** for `in.<domain>` (MX records), with a
   catch-all rule to the Worker.
2. `wrangler deploy` the Worker; set `INBOUND_HMAC_SECRET` and `INBOUND_ENDPOINT` as Worker secrets.
3. Set `INBOUND_HMAC_SECRET` and `INBOUND_EMAIL_DOMAIN` in Vercel.
4. `npm run db:push` for `0019`, then a `--dry-run` confirming nothing is pending (the Phase 36 lesson).

## 13. Definition of done

- [ ] `classify.ts` + `match.ts` pure, with fixture tests per stage/locale, precedence and ATS cases
- [ ] Route-handler test with injected fakes (Spec 32 pattern): bad HMAC → 401 and no RPC call;
      unknown token → 204; `unknown` stage → no insert; rate limit before classify
- [ ] Settings: turn on/off, copy, regenerate, provider-verification code display
- [ ] Card marker, dialog accept/dismiss, inbox panel; a11y gate covers them via `/preview` fixtures
- [ ] `0019` with RLS, RPC, retention cron, and the `auto_ghost` amendment (test reads the migration)
- [ ] Catalog parity pl/en, `processorsBody` updated, Spec 19 inventory amended
- [ ] typecheck · lint · coverage ≥ 85% · build
