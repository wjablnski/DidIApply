/**
 * Where an emailed auth link may send the user afterwards (Spec 12 §2).
 *
 * An **open redirect on an auth callback** is worth more to an attacker than a
 * normal one: the link genuinely originates from us, passes through our domain,
 * and arrives at whatever destination they chose — a phishing page that the user
 * reached by clicking a real email from the real product.
 *
 * So the `next` parameter is not trusted. It is resolved against an allow-list of
 * same-origin paths, and anything else silently falls back.
 */

export const ALLOWED_REDIRECTS = ['/dashboard', '/reset-password/confirm', '/login'] as const;

export const DEFAULT_REDIRECT = '/dashboard';

export function safeRedirect(next: string | null | undefined): string {
  // `startsWith('/')` alone is the classic mistake: `//evil.example` is a
  // protocol-relative URL, so the browser treats it as an absolute one.
  if (!next || !next.startsWith('/') || next.startsWith('//')) return DEFAULT_REDIRECT;
  // Backslashes are normalized to slashes by some browsers, so `/\evil.example`
  // is another way to write a protocol-relative URL.
  if (next.startsWith('/\\')) return DEFAULT_REDIRECT;

  const path = next.split('?')[0].split('#')[0];
  return (ALLOWED_REDIRECTS as readonly string[]).includes(path) ? next : DEFAULT_REDIRECT;
}
