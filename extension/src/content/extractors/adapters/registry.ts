/**
 * Site-adapter registry (Spec 02 §5.2): hostname → adapter. Keeping the mapping
 * in one place means adding a board is a one-line change.
 */

import type { ExtractedJobDraft } from '@/types/parse-job';
import { bulldogjobAdapter } from './bulldogjob';
import { indeedAdapter } from './indeed';
import { justJoinItAdapter } from './justjoinit';
import { linkedInAdapter } from './linkedin';
import { noFluffJobsAdapter } from './nofluffjobs';
import { pracujPlAdapter } from './pracujpl';
import { rocketJobsAdapter } from './rocketjobs';
import { theProtocolAdapter } from './theprotocol';

/**
 * An adapter also receives the page URL: some boards (LinkedIn) identify the
 * posting currently open through a query parameter rather than the DOM.
 */
export type SiteAdapter = (doc: Document, url: string) => Partial<ExtractedJobDraft>;

const ADAPTERS: Array<{ matches: (host: string) => boolean; adapter: SiteAdapter }> = [
  { matches: (host) => host === 'justjoin.it' || host.endsWith('.justjoin.it'), adapter: justJoinItAdapter },
  { matches: (host) => host === 'pracuj.pl' || host.endsWith('.pracuj.pl'), adapter: pracujPlAdapter },
  { matches: (host) => host === 'linkedin.com' || host.endsWith('.linkedin.com'), adapter: linkedInAdapter },
  { matches: (host) => host === 'nofluffjobs.com' || host.endsWith('.nofluffjobs.com'), adapter: noFluffJobsAdapter },
  { matches: (host) => host === 'theprotocol.it' || host.endsWith('.theprotocol.it'), adapter: theProtocolAdapter },
  // One board on two domains: bulldogjob.pl serves it in Polish, bulldogjob.com
  // in English, same paths and same markup (they declare each other as hreflang
  // alternates). Registering only the .pl would leave every English posting —
  // and every link the board's own JSON-LD `@id` points at — uncovered.
  {
    matches: (host) => /^(.+\.)?bulldogjob\.(pl|com)$/.test(host),
    adapter: bulldogjobAdapter,
  },
  // RocketJobs is justjoin.it's sibling board (same company, same MUI skeleton)
  // but a different vocabulary, so it gets its own module rather than a second
  // host match on `justJoinItAdapter` — Spec 16 §6 row 4.
  { matches: (host) => host === 'rocketjobs.pl' || host.endsWith('.rocketjobs.pl'), adapter: rocketJobsAdapter },
  // Indeed runs one board per country on a subdomain (`pl.`, `uk.`, `de.`, …)
  // plus the bare `indeed.com`, all on the same markup, so the match is the whole
  // family. The manifest only claims `/viewjob*` — see the adapter header — and
  // the adapter re-checks that route itself, since this registry sees the host
  // alone.
  { matches: (host) => host === 'indeed.com' || host.endsWith('.indeed.com'), adapter: indeedAdapter },
];

/** The adapter registered for a hostname, or null. */
export function adapterForHost(host: string): SiteAdapter | null {
  const entry = ADAPTERS.find((a) => a.matches(host.toLowerCase()));
  return entry ? entry.adapter : null;
}
