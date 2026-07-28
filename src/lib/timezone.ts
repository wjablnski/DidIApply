/**
 * Viewer time zone (Spec 24 §2).
 *
 * This module holds the ONLY branching time-zone logic in the app: the cookie
 * name, resolution of an arbitrary string to a usable IANA zone, and the day
 * bucketing every momentum figure is built on. It mirrors `lib/i18n.ts`
 * deliberately — same shape of problem, same shape of answer: the user's
 * environment is captured into a cookie, the **server** reads it, and server and
 * client renders agree because they read the same value.
 *
 * ## Why not read the browser's zone during render
 *
 * `Intl.DateTimeFormat().resolvedOptions().timeZone` resolves to the *host's*
 * zone on the server (UTC in production) and to the *user's* on the client. A
 * component that read it during render would produce different HTML on each side
 * — a hydration mismatch, the same class of bug `lib/now.ts` avoids by injecting
 * the clock reading rather than taking it in render.
 *
 * Pure and dependency-free, so it is fully unit-tested and holds the 85% gate.
 */

/** Cookie that persists the viewer's resolved IANA zone. */
export const TIMEZONE_COOKIE = 'DIA_TZ';

/**
 * Fallback when the cookie is absent or unusable.
 *
 * A brand-new visitor's first render is therefore bucketed in UTC; `<TimeZoneSync />`
 * corrects it on mount and every later render agrees (Spec 24 §2).
 */
export const defaultTimeZone = 'UTC';

/**
 * Longest IANA name is well under this ("America/Argentina/ComodRivadavia" is 31).
 * The cap exists so nothing pathological ever reaches the platform's parser.
 */
const MAX_LENGTH = 64;

/** IANA zone names use only these characters (incl. `Etc/GMT+3` and `UTC`). */
const SHAPE = /^[A-Za-z0-9/_+-]+$/;

/**
 * Is `value` a zone this runtime can actually format in?
 *
 * `Intl.DateTimeFormat` **throws a `RangeError`** on an unknown `timeZone`, and
 * the value we are asked about arrives in a **cookie** — attacker-controlled
 * input. An unguarded pass-through would turn a hand-edited cookie into a 500 on
 * the dashboard, so the throw is caught here and nowhere else (Spec 24 §2.1).
 */
function isUsableTimeZone(value: string): boolean {
  if (value.length === 0 || value.length > MAX_LENGTH || !SHAPE.test(value)) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/**
 * Resolve arbitrary input (a cookie value, a browser-reported zone) to a zone
 * that can be formatted with, defaulting to UTC. **Never throws** — that is the
 * point of it existing.
 */
export function resolveTimeZone(value: string | undefined | null): string {
  if (typeof value !== 'string') return defaultTimeZone;
  const trimmed = value.trim();
  return isUsableTimeZone(trimmed) ? trimmed : defaultTimeZone;
}

/**
 * Formatters are expensive to construct and this is called once per record per
 * render, so they are memoized per zone. The map is keyed by an already-resolved
 * zone, so it can only ever hold values that constructed successfully.
 */
const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  const cached = formatters.get(timeZone);
  if (cached) return cached;
  // `en-CA` formats as YYYY-MM-DD, so the key is lexicographically sortable and
  // directly comparable — no manual offset arithmetic, which is where DST bugs
  // come from (Spec 24 §2.2).
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  formatters.set(timeZone, formatter);
  return formatter;
}

/**
 * The calendar day an instant falls on **in `timeZone`**, as `YYYY-MM-DD`.
 *
 * A day key is a *string*, not a millisecond range, precisely so that "the same
 * day" is a string comparison rather than a range check that would have to know
 * how long that particular day was — 23 and 25 hour days included.
 *
 * An unparseable instant yields `''`, which matches no real key and so is
 * counted nowhere, rather than throwing inside a render.
 */
export function dayKey(instant: string | number | Date, timeZone: string): string {
  const ms = instant instanceof Date ? instant.getTime() : typeof instant === 'number' ? instant : Date.parse(instant);
  if (!Number.isFinite(ms)) return '';
  return formatterFor(timeZone).format(new Date(ms));
}

/**
 * The day key `offset` days before `key` (negative offsets move forward).
 *
 * Walks in **UTC on the key itself** rather than on the underlying instant: the
 * key is already a calendar date in the viewer's zone, so `2026-03-29` minus one
 * day is `2026-03-28` regardless of how many hours that day held. Doing the same
 * arithmetic on the instant is exactly the DST bug this avoids.
 */
export function shiftDayKey(key: string, offset: number): string {
  const ms = Date.parse(`${key}T00:00:00Z`);
  if (!Number.isFinite(ms)) return '';
  return new Date(ms - offset * 86_400_000).toISOString().slice(0, 10);
}
