'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';

import { setTimeZone } from '../actions';

/**
 * Captures the browser's time zone into the cookie the server renders from
 * (Spec 24 §2).
 *
 * It renders **nothing** and reads the zone in an effect, never during render:
 * `Intl.DateTimeFormat().resolvedOptions().timeZone` resolves to the host's zone
 * on the server and the user's in the browser, so reading it in render is a
 * hydration mismatch by construction.
 *
 * The action fires **only when the two differ**, so the steady state is one
 * comparison per mount and no request at all — a user in the zone we already
 * stored never pays for this. `current` is what the server actually used, not
 * the raw cookie, so a cookie the server rejected also self-corrects.
 */
export function TimeZoneSync({ current }: { current: string }) {
  const router = useRouter();
  // One attempt per mount: if the server keeps resolving to something else (an
  // alias the platform normalises, say), this must not become a refresh loop.
  const attempted = useRef(false);

  useEffect(() => {
    if (attempted.current) return;

    let browser: string | undefined;
    try {
      browser = Intl.DateTimeFormat().resolvedOptions().timeZone;
    } catch {
      return;
    }
    if (!browser || browser === current) return;

    attempted.current = true;
    void setTimeZone(browser).then(() => router.refresh());
  }, [current, router]);

  return null;
}
