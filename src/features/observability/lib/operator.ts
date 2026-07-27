/**
 * Operator allowlist membership (Spec 20 §6).
 *
 * The middleware only knows *signed in vs not*; "is this the operator" is a second
 * gate. That gate is this pure function so the judgement — case/space-insensitive
 * match, and **fail closed on an empty allowlist** — is unit-tested. The env read
 * and the `notFound()` around it are glue.
 */

/** Parse a comma-separated `ADMIN_EMAILS` value into normalised addresses. */
export function parseAdminEmails(raw: string | null | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * Is `email` an operator, given the raw `ADMIN_EMAILS` allowlist?
 *
 * **Fails closed:** an empty or absent allowlist admits **no one** — an unset env
 * var must never open the dashboard. An absent email is never an operator.
 */
export function isOperator(
  email: string | null | undefined,
  adminEmails: string | null | undefined,
): boolean {
  if (!email) return false;
  const allowed = parseAdminEmails(adminEmails);
  if (allowed.length === 0) return false;
  return allowed.includes(email.trim().toLowerCase());
}
