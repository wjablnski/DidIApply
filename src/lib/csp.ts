/**
 * Content-Security-Policy building blocks (Spec 28 §4.2).
 *
 * A per-request nonce is generated in `proxy.ts`/`middleware.ts` — the one
 * place that sees every request — and threaded two ways: as the
 * `'nonce-<value>'` source in the policy string below, and as the
 * `CSP_NONCE_HEADER` request header so `src/app/layout.tsx` (a Server
 * Component) can read it via `headers()` and pass it to `next-themes`' own
 * pre-paint `<script>`, the one inline script Next does not nonce for us.
 *
 * Two inline scripts are load-bearing and cannot be removed: Next's own
 * hydration payload, and next-themes' pre-paint script (`suppressHydrationWarning`
 * on `<html>` exists because of it). A bare `script-src 'self'` breaks first
 * paint, and `'unsafe-inline'` makes the policy decorative — hence the nonce.
 *
 * Shipped as `Content-Security-Policy-Report-Only` first (Spec 28 §4.3): a
 * policy that silently breaks the app is worse than no policy, so nothing
 * here is enforced until a report-only run confirms it is correct. Flipping
 * to enforcing is a later, one-line change.
 */

export const CSP_NONCE_HEADER = 'x-nonce';

/** Base64-encoded 128-bit nonce, generated fresh per request. */
export function buildNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function buildCsp(nonce: string, supabaseUrl: string): string {
  const supabaseOrigin = new URL(supabaseUrl).origin;

  const directives = [
    `default-src 'self'`,
    // 'strict-dynamic' lets the nonced scripts above load their own child
    // scripts (Next's chunk loader) without enumerating every chunk URL here.
    // Browsers that honor it ignore the 'self'/host-source fallback in the
    // same directive; browsers that don't fall back to it.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`,
    // shadcn/ui and Tailwind's arbitrary-value utilities both land as inline
    // `style` attributes, not just `<style>` tags — nonce-ing every one is
    // impractical. Left on 'unsafe-inline' deliberately: a style injection is
    // a defacement risk, not the script-execution risk this policy targets.
    `style-src 'self' 'unsafe-inline'`,
    `img-src 'self' data: blob:`,
    `font-src 'self' data:`,
    // The browser-side Supabase client (`src/lib/supabase/client.ts`) talks
    // directly to the project URL for auth + data, so its origin has to be
    // allowed here — read from env rather than hardcoded, since it is
    // deployment-specific.
    //
    // Spec 25 §4's analytics vendor is not chosen yet. When it is, its origin
    // goes here (and the beacon's own connect-src, if different) in the same
    // PR that adds the beacon — added after the fact, a CSP silently blocks
    // it and the first symptom looks like a broken vendor integration.
    `connect-src 'self' ${supabaseOrigin}`,
    `frame-ancestors 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
    `object-src 'none'`,
  ];

  return directives.join('; ');
}
