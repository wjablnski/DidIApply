'use client';

/**
 * The root error boundary (Spec 28 §2/§3.1). It replaces the ENTIRE root
 * layout on a throw — including `layout.tsx` and everything inside
 * `NextIntlClientProvider` — so it cannot call `useTranslations` (no provider
 * is mounted to serve it) and must not import anything that might itself be
 * broken. Hardcoded English, inline styles, no imports beyond React: the one
 * screen in the app that has to render even when the rest of the app cannot.
 *
 * `error.message` is never shown (a Server Component throw can carry a raw
 * database string); `digest` is a short, non-sensitive reference id and is
 * safe to display so a user can quote it in a report.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          display: 'flex',
          minHeight: '100vh',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '24px',
          fontFamily:
            '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
          backgroundColor: '#0a0a0a',
          color: '#fafafa',
        }}
      >
        <div style={{ maxWidth: '28rem', textAlign: 'center' }}>
          <h1 style={{ fontSize: '1.25rem', fontWeight: 600, margin: '0 0 8px' }}>
            Something went wrong
          </h1>
          <p style={{ fontSize: '0.875rem', color: '#a1a1aa', margin: '0 0 20px' }}>
            The app hit an unexpected error and could not recover. Your data is
            unaffected — try again, or reload the page.
          </p>
          <div style={{ display: 'flex', gap: '8px', justifyContent: 'center' }}>
            <button
              type="button"
              onClick={() => reset()}
              style={{
                padding: '8px 16px',
                fontSize: '0.875rem',
                fontWeight: 500,
                color: '#0a0a0a',
                backgroundColor: '#fafafa',
                border: 'none',
                borderRadius: '6px',
                cursor: 'pointer',
              }}
            >
              Try again
            </button>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a
                plain anchor forces a full document reload rather than a
                client-side transition through the app shell that just threw. */}
            <a
              href="/"
              style={{
                padding: '8px 16px',
                fontSize: '0.875rem',
                fontWeight: 500,
                color: '#fafafa',
                backgroundColor: 'transparent',
                border: '1px solid #3f3f46',
                borderRadius: '6px',
                textDecoration: 'none',
              }}
            >
              Back to home
            </a>
          </div>
          {error.digest ? (
            <p style={{ fontSize: '0.75rem', color: '#71717a', marginTop: '20px' }}>
              Reference: {error.digest}
            </p>
          ) : null}
        </div>
      </body>
    </html>
  );
}
