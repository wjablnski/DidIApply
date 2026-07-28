/**
 * Account-deletion confirmation (Spec 19 §4).
 *
 * Erasure is irreversible and cascades — one click removes the profile, every
 * job, every event, every note. So the Danger-zone control is armed only when
 * the user retypes their own email, GitHub-repo-deletion style: a deliberate,
 * legible act that a mis-click cannot produce. This is the pure predicate behind
 * that gate; the action still re-derives the identity from the session and never
 * trusts an id from the request (Spec 19 §4).
 */

/**
 * Does `typed` match `accountEmail`?
 *
 * Compared **case-insensitively after trimming** — an email is not
 * case-sensitive in any way a user perceives, and a trailing space from a copy
 * -paste should not read as a mismatch. An empty confirmation never matches,
 * even against an (impossible) empty account email, so the gate cannot be
 * satisfied by leaving the field blank.
 */
export function emailConfirmationMatches(typed: string, accountEmail: string): boolean {
  const a = typed.trim().toLowerCase();
  const b = accountEmail.trim().toLowerCase();
  if (a.length === 0) return false;
  return a === b;
}
