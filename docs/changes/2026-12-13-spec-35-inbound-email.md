# 2026-12-13 — Tier 11 specced: reading recruitment email

**Type:** spec + backlog only. No production code, no migration, no dependency.
**Spec:** [35 — Reading Recruitment Email](../specs/35-inbound-email.md) · **Phase:** 37 · **Tier:** 11

## What

The user asked whether the app could read their email about recruitment stages. Spec 35 answers
with a **per-user forwarding address**. The user sets a filter in their own mailbox, Cloudflare
Email Routing hands each message to a small Worker, and the Worker posts an HMAC-signed payload to
`/api/inbound-email`. That route classifies the mail (rejection / offer / interview / received) with
deterministic pl/en rules, matches it to a card, and stores a **suggestion**, never a status move.

## Why this shape

- **Forwarding over OAuth/IMAP/webmail-DOM.** `gmail.readonly` is a restricted scope (paid CASA audit)
  and misses wp.pl entirely. IMAP would make a mailbox password our most valuable secret. Webmail DOM
  reading only sees mail already opened. Forwarding works with every provider, holds no credential,
  and lets the user decide what we see.
- **Suggest, never move.** Rule-based classification of prose will be wrong sometimes. A wrong move
  corrupts the board, Spec 14/24 metrics and, through Spec 33, other users' scores. Accepting a
  suggestion calls the existing move action, so the Spec 13 trigger records it like any drag.
- **No body stored.** Only the date, sender domain, a ≤200-char subject and the stage are kept.
  Mail classified as `unknown` leaves no row at all.
- **No new service-role use.** Writes go through a `security definer` RPC (`record_parse_failure`
  idiom), so §8.5's "exactly two" stays two.
- **Spec 34 amended:** automatic ghosting skips a job that has a pending suggestion, so an unread
  rejection is not overtaken by an automatic ghost.
- **Gmail forwarding verification** is handled explicitly (§3.1). Without it, setup could never be
  finished.

## Blocked on

A domain whose DNS is on Cloudflare (Email Routing requires it), plus the Worker deploy and the
`INBOUND_HMAC_SECRET` in both places. All of that is outside the repo (Spec 35 §12).
