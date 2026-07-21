/**
 * Identify the calling client's IP from request headers (Spec 09 §4).
 *
 * `x-forwarded-for` is spoofable in general — but Vercel and Cloudflare
 * **overwrite** it at the edge, so in the deployed environment its leftmost entry
 * is the real client. Locally it is not trustworthy, which is acceptable.
 */

/** Header names we trust, in precedence order. */
const IP_HEADERS = ['x-forwarded-for', 'x-real-ip', 'cf-connecting-ip'] as const;

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;
const IPV6 = /^[0-9a-f:]+$/i;

function isPlausibleIp(value: string): boolean {
  if (IPV4.test(value)) {
    return value.split('.').every((octet) => Number(octet) <= 255);
  }
  // Loose on IPv6: this is a bucket key, not an ACL — the cost of accepting a
  // malformed one is a wasted row, not a bypass.
  return value.includes(':') && IPV6.test(value);
}

/** Strip a `:port` suffix and IPv6 brackets, which some proxies append. */
function normalize(raw: string): string {
  const value = raw.trim();
  const bracketed = value.match(/^\[(.+)\](?::\d+)?$/);
  if (bracketed) return bracketed[1];
  // Only strip a port from IPv4 — a bare IPv6 address is all colons.
  const withPort = value.match(/^(\d{1,3}(?:\.\d{1,3}){3}):\d+$/);
  return withPort ? withPort[1] : value;
}

/**
 * The client IP, or `null` when no header carries a plausible one.
 *
 * Callers must **not** treat `null` as "skip the limit" — see `subjectForIp`.
 */
export function clientIpFrom(headers: Headers): string | null {
  for (const name of IP_HEADERS) {
    const header = headers.get(name);
    if (!header) continue;

    // `x-forwarded-for: client, proxy1, proxy2` — the client is first.
    for (const part of header.split(',')) {
      const candidate = normalize(part);
      if (candidate && isPlausibleIp(candidate)) return candidate;
    }
  }
  return null;
}
