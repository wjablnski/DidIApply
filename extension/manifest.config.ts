import { defineManifest } from '@crxjs/vite-plugin';

import { apiHostPermission, DEFAULT_API_BASE } from './src/shared/api-base';
import { EXTENSION_VERSION } from './src/shared/version';

/**
 * MV3 manifest (Spec 03). Scoped host permissions (the API origin only), no
 * remote code (CSP), and the three entrypoints: popup, background SW, content
 * script. Job-board match patterns are intentionally conservative.
 *
 * `version` is EXTENSION_VERSION, NOT package.json's — the store versions this
 * artifact on its own cadence (Spec 21 §2). Bump it in `src/shared/version.ts`.
 *
 * `host_permissions` is filled in by `buildManifest` below rather than written
 * here, because it must be the SAME origin the bundled code fetches — see the
 * note there.
 */
const manifest = defineManifest({
  manifest_version: 3,
  name: 'DidIApply',
  version: EXTENSION_VERSION,
  description: 'Capture jobs and detect ghost postings.',
  action: {
    default_popup: 'src/popup/index.html',
    default_title: 'DidIApply',
  },
  background: {
    // Distinct basename from the content entry: @crxjs mis-wires the SW loader
    // when two entrypoints share a basename (both were `index.ts`).
    service_worker: 'src/background/service-worker.ts',
    type: 'module',
  },
  content_scripts: [
    {
      matches: [
        'https://*.linkedin.com/jobs/*',
        // Narrowed from `https://*.indeed.com/*` when the adapter landed (Spec 16
        // §5). `/viewjob` is the route that was verified; the board's other
        // posting surface — the side pane at `/jobs?vjk=<id>`, which swaps
        // postings client-side — is deliberately dropped rather than claimed
        // unverified: Indeed's JSON-LD carries no `url`, so a stale block there
        // can only be caught by a rendered title no adapter has been checked
        // against. It costs a capture surface; capturing the wrong job silently
        // costs more. Restore the pattern when the pane can be sampled.
        'https://*.indeed.com/viewjob*',
        // Glassdoor is deliberately absent — do not re-add it. It carried
        // `https://*.glassdoor.com/*` from Phase 5 with no adapter behind it, and
        // Spec 16 §6.3 pre-authorised dropping it. Two independent blockers: the
        // markup cannot be sampled (every route answers a non-browser client with
        // a 403 wall, and robots.txt disallows the posting paths), and the board
        // re-renders postings **without changing the URL** — which `jobs.url`,
        // the per-user uniqueness key, cannot represent at all. The second one
        // holds even with a perfect adapter.
        'https://*.pracuj.pl/*',
        'https://*.justjoin.it/*',
        // NoFluffJobs serves postings at /job/<slug> and, once a locale is
        // chosen, /<locale>/job/<slug>. Scoped to those rather than the whole
        // origin (Spec 16 §5) so the install prompt does not claim the board's
        // browsing and profile pages too.
        'https://*.nofluffjobs.com/job/*',
        'https://*.nofluffjobs.com/*/job/*',
        // theprotocol.it serves the SAME posting under two path shapes: the
        // one its own listings link to (/szczegoly/praca/<slug>) and a shorter
        // /praca/<slug> that shared and externally-referred links use. Both are
        // real routes — neither redirects to the other — so a pattern for only
        // the first silently ignores every link a user was sent.
        // The second is scoped by the board's posting-URL grammar (`,oferta,<id>`)
        // rather than by /praca/*, which would also claim its city listings
        // (Spec 16 §5).
        'https://*.theprotocol.it/szczegoly/praca/*',
        'https://*.theprotocol.it/praca/*,oferta,*',
        // Bulldogjob is one board on two domains — .pl in Polish, .com in
        // English, identical paths — so covering only one leaves half its
        // postings (and every link its own JSON-LD points at) uncovered.
        // `/companies/jobs/*` is the narrowest pattern that claims every
        // posting; it also claims the board's filtered listings at
        // `/companies/jobs/s/*`, which no `matches` wildcard can exclude, so the
        // adapter enforces the posting-URL grammar itself (Spec 16 §5).
        'https://*.bulldogjob.pl/companies/jobs/*',
        'https://*.bulldogjob.com/companies/jobs/*',
        // RocketJobs postings are `/oferta-pracy/<slug>`; its listings are one
        // letter away at `/oferty-pracy/<...>`, which this pattern already
        // excludes. The adapter re-checks the grammar anyway, because the
        // registry dispatches on hostname alone (Spec 16 §5).
        'https://*.rocketjobs.pl/oferta-pracy/*',
      ],
      js: ['src/content/content-script.ts'],
      run_at: 'document_idle',
    },
  ],
  // `alarms` wakes the service worker to drain the retry queue (Spec 17 §5).
  // It is not a host permission, so the install prompt says nothing new about
  // site access.
  permissions: ['storage', 'activeTab', 'scripting', 'alarms'],
  // The only network target. Replaced per build — see `buildManifest`.
  host_permissions: [apiHostPermission(DEFAULT_API_BASE)],
  content_security_policy: {
    extension_pages: "script-src 'self'; object-src 'self'",
  },
});

/**
 * The manifest for one API origin.
 *
 * `host_permissions` and the origin the bundled code fetches are the same fact,
 * and Chrome enforces it: a build whose code calls `https://…vercel.app` while
 * the manifest claims `http://localhost:3000/*` is blocked at every request with
 * no useful error. So the origin is resolved once in vite.config and handed to
 * both the manifest (here) and the bundle (`import.meta.env.VITE_API_BASE`).
 */
export default function buildManifest(apiBase: string) {
  return { ...manifest, host_permissions: [apiHostPermission(apiBase)] };
}
