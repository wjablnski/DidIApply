/**
 * Pure recorder for observability diagnostics (Spec 20 §2, §4).
 *
 * This module holds the two decisions the spec cares about — the `sourceUrl → host`
 * reduction and the field selection — with **no I/O**, so the PII discipline of §2
 * is unit-tested. The thin wrapper that calls the RPC and swallows its error
 * (`record-failure.ts`) is glue, outside the gate.
 *
 * The governing rule (§2): **record diagnostics, never content, never identity.**
 * The full URL is reduced to its registrable host *here*, in the pure builder, so a
 * posting path cannot leak through a code path that forgot to trim it.
 */

import type { ApiErrorCode } from '@/types/parse-job';

/** Codes stored in `parse_failures.code`: the API error classes + the fail-open marker. */
export type ObservabilityCode = ApiErrorCode | 'rate_limit_store_unavailable';

/** The arguments passed to `record_parse_failure` — one row's worth of diagnostics. */
export interface ParseFailureRecord {
  code: ObservabilityCode;
  /** Registrable host only, never a full URL (§2). Null when there is no usable URL. */
  board_host: string | null;
  /** Extraction path for a parse failure; the limiter policy name for a fail-open row. */
  extractor: string | null;
  completeness: number | null;
  ext_version: string | null;
}

export interface ParseFailureInput {
  code: ObservabilityCode;
  /** Anything but a valid URL string reduces to `null` — never throws (§9). */
  sourceUrl?: unknown;
  extractor?: string | null;
  completeness?: number | null;
  /** Spec 21's optional ingress field; `undefined` becomes `null`. */
  extVersion?: string | null;
}

/**
 * Second-level labels that are themselves public suffixes. For a host ending in
 * one of these we keep three labels (`foo.co.uk`, `firma.com.pl`) instead of
 * collapsing to the bare suffix. Not a full public-suffix list — a bounded,
 * dependency-free guard that covers the shapes a job URL realistically takes,
 * and errs toward keeping a label rather than over-collapsing.
 */
const MULTI_PART_SLD = new Set(['co', 'com', 'org', 'net', 'gov', 'edu', 'ac']);

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

/**
 * Reduce a hostname to its registrable domain, so `www.pracuj.pl`,
 * `it.pracuj.pl` and `pracuj.pl` all group under one board (`pracuj.pl`) in the
 * by-board query. This is *which adapter*, not *which posting* — the point of
 * §2's "host only". An IPv4 literal is returned whole (collapsing its octets
 * would be nonsense), and a one/two-label host is already registrable.
 */
function registrableHost(hostname: string): string {
  if (IPV4.test(hostname)) return hostname;
  const labels = hostname.split('.').filter(Boolean);
  if (labels.length <= 2) return labels.join('.');
  const secondToLast = labels[labels.length - 2];
  const keep = MULTI_PART_SLD.has(secondToLast) ? 3 : 2;
  return labels.slice(-keep).join('.');
}

/**
 * The registrable host of `sourceUrl`, or `null` for anything that is not a
 * parseable URL string. The full path is discarded here and never appears in the
 * built record (§2, §9).
 */
export function boardHostFromUrl(sourceUrl: unknown): string | null {
  if (typeof sourceUrl !== 'string' || sourceUrl.trim() === '') return null;
  let hostname: string;
  try {
    hostname = new URL(sourceUrl).hostname;
  } catch {
    return null;
  }
  if (!hostname) return null;
  return registrableHost(hostname.toLowerCase());
}

/** Safely read `.sourceUrl` off an untrusted (Zod-rejected) request body. */
export function sourceUrlFromBody(body: unknown): unknown {
  if (typeof body !== 'object' || body === null) return undefined;
  return (body as Record<string, unknown>).sourceUrl;
}

/**
 * Build the `record_parse_failure` arguments from a failure context. Pure: it
 * trims the URL to a host and normalises every optional to `null`, so what the
 * wrapper sends the RPC is exactly what §2 permits and nothing more.
 */
export function buildParseFailureRecord(input: ParseFailureInput): ParseFailureRecord {
  return {
    code: input.code,
    board_host: boardHostFromUrl(input.sourceUrl),
    extractor: input.extractor ?? null,
    completeness: input.completeness ?? null,
    ext_version: input.extVersion ?? null,
  };
}
