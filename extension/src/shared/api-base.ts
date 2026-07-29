/**
 * The one place the extension decides *which* server it talks to.
 *
 * Three things have to agree or the extension is silently broken against a
 * deployed app: the manifest's `host_permissions` (without the deployed origin,
 * Chrome blocks every request), the background worker's fetches, and the
 * popup's `chrome.tabs.create` links to `/login` and `/dashboard`. They used to
 * be three literals — two runtime `?? 'http://localhost:3000'` fallbacks and one
 * hard-coded match pattern — so a production build kept sending the user to
 * localhost. All three now derive from `VITE_API_BASE` through this module.
 *
 * A malformed value **throws** rather than falling back: the fallback is right
 * for "unset" (a local dev build) and is a trap for "set, but wrong", where it
 * would ship a store build pointed at the developer's own machine. The manifest
 * calls this at build time, so a bad value fails `npm run build:ext` instead of
 * failing later, on a user's browser, with no message.
 */

/** Used when `VITE_API_BASE` is unset — the local dev server. */
export const DEFAULT_API_BASE = 'http://localhost:3000';

/**
 * Normalize `VITE_API_BASE` to a bare origin (no trailing slash, so every
 * `${base}/api/...` template concatenates cleanly).
 */
export function resolveApiBase(raw: string | undefined | null): string {
  const value = raw?.trim();
  if (!value) return DEFAULT_API_BASE;

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`VITE_API_BASE is not a valid URL: ${value}`);
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`VITE_API_BASE must be http(s): ${value}`);
  }
  // A path, query or fragment here would be pasted into every request URL and
  // would make an invalid `host_permissions` pattern.
  if (url.pathname !== '/' || url.search !== '' || url.hash !== '') {
    throw new Error(`VITE_API_BASE must be an origin with no path or query: ${value}`);
  }

  return url.origin;
}

/** The `host_permissions` match pattern for an origin (Spec 03 §2). */
export function apiHostPermission(base: string): string {
  return `${resolveApiBase(base)}/*`;
}
