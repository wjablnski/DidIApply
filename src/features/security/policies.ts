/**
 * Rate-limit policies and subject keys (Spec 09 §5).
 *
 * A policy is a named (limit, window) pair; a subject is the namespaced identity
 * the count is kept against. Both are pure data — the store never invents either,
 * so changing a limit is a one-line edit here.
 */

import { createHash } from 'node:crypto';

export interface RateLimitPolicy {
  /** Bucket name persisted with the counter — stable, it is a DB key. */
  readonly name: string;
  /** Requests allowed per window. */
  readonly limit: number;
  /** Window length in seconds. */
  readonly windowSeconds: number;
}

export const POLICIES = {
  /** Unauthenticated flood protection — runs BEFORE `auth.getUser()`. */
  parseJobIp: { name: 'parse_job_ip', limit: 60, windowSeconds: 60 },
  /** Per-account DB-write ceiling. Looser than the IP limit by design (§5). */
  parseJobUser: { name: 'parse_job_user', limit: 30, windowSeconds: 60 },
  /** Credential stuffing from a single source. */
  authIp: { name: 'auth_ip', limit: 20, windowSeconds: 300 },
  /** Password spraying at one account — catches distributed sources. */
  authEmail: { name: 'auth_email', limit: 5, windowSeconds: 900 },
  /** Supabase's email-send quota is the scarce resource here. */
  signupIp: { name: 'signup_ip', limit: 5, windowSeconds: 3600 },
  /**
   * Reset links for one address. Tighter than `authEmail` because each call
   * sends a real email to a real person: an attacker who cannot read the
   * mailbox can still use this to harass its owner (Spec 12 §5).
   */
  passwordResetEmail: { name: 'password_reset_email', limit: 3, windowSeconds: 900 },
  /**
   * Account deletion — an authenticated, irreversible, service-role-backed
   * endpoint (Spec 19 §4.3). Limited by IP *and* by user: the user limit caps a
   * hijacked session hammering the Admin API, the IP limit catches a distributed
   * source. Deliberately low — a person deletes their own account at most once.
   */
  accountDeleteIp: { name: 'account_delete_ip', limit: 10, windowSeconds: 3600 },
  accountDeleteUser: { name: 'account_delete_user', limit: 5, windowSeconds: 3600 },
} as const satisfies Record<string, RateLimitPolicy>;

/**
 * Subject key for an IP.
 *
 * A missing IP is pooled under `ip:unknown` rather than exempted: "no header ⇒ no
 * limit" is precisely the hole an attacker would arrange (Spec 09 §4).
 */
export function subjectForIp(ip: string | null | undefined): string {
  return `ip:${ip?.trim() || 'unknown'}`;
}

export function subjectForUser(userId: string): string {
  return `user:${userId}`;
}

/**
 * Subject key for an email — **hashed**, never plaintext. The counter table would
 * otherwise become a list of every address that ever tried to sign in.
 */
export function subjectForEmail(email: string): string {
  const digest = createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
  return `email:${digest}`;
}
