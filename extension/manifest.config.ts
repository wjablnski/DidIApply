import { defineManifest } from '@crxjs/vite-plugin';

import pkg from '../package.json';

/**
 * MV3 manifest (Spec 03). Scoped host permissions (the API origin only), no
 * remote code (CSP), and the three entrypoints: popup, background SW, content
 * script. Job-board match patterns are intentionally conservative.
 */
export default defineManifest({
  manifest_version: 3,
  name: 'DidIApply',
  version: pkg.version,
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
        'https://*.indeed.com/*',
        'https://*.glassdoor.com/*',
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
  permissions: ['storage', 'activeTab', 'scripting'],
  // The only network target; overridable at build time for staging/prod.
  host_permissions: ['http://localhost:3000/*'],
  content_security_policy: {
    extension_pages: "script-src 'self'; object-src 'self'",
  },
});
