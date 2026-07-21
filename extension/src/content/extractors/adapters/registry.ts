/**
 * Site-adapter registry (Spec 02 §5.2): hostname → adapter. Keeping the mapping
 * in one place means adding a board is a one-line change.
 */

import type { ExtractedJobDraft } from '@/types/parse-job';
import { justJoinItAdapter } from './justjoinit';
import { linkedInAdapter } from './linkedin';
import { pracujPlAdapter } from './pracujpl';

export type SiteAdapter = (doc: Document) => Partial<ExtractedJobDraft>;

const ADAPTERS: Array<{ matches: (host: string) => boolean; adapter: SiteAdapter }> = [
  { matches: (host) => host === 'justjoin.it' || host.endsWith('.justjoin.it'), adapter: justJoinItAdapter },
  { matches: (host) => host === 'pracuj.pl' || host.endsWith('.pracuj.pl'), adapter: pracujPlAdapter },
  { matches: (host) => host === 'linkedin.com' || host.endsWith('.linkedin.com'), adapter: linkedInAdapter },
];

/** The adapter registered for a hostname, or null. */
export function adapterForHost(host: string): SiteAdapter | null {
  const entry = ADAPTERS.find((a) => a.matches(host.toLowerCase()));
  return entry ? entry.adapter : null;
}
