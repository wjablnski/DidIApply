import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const nextConfig: NextConfig = {
  /**
   * Static security headers (Spec 28 §4.1) — every route, since none of
   * these depend on the request. `Content-Security-Policy-Report-Only`
   * is NOT here: it needs a per-request nonce and is set in
   * `src/lib/supabase/middleware.ts`, the one place that sees every request.
   *
   * No `Strict-Transport-Security`: Vercel adds it at the edge for every
   * production deployment, and a second, possibly-disagreeing value here
   * would just be redundant.
   *
   * `frame-ancestors` (the CSP's clickjacking control) also covers what
   * `X-Frame-Options` used to, so that legacy header is not duplicated here.
   */
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(), payment=()',
          },
        ],
      },
    ];
  },
};

// next-intl: cookie-based locale, request config at src/i18n/request.ts (Spec 06).
const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

export default withNextIntl(nextConfig);
