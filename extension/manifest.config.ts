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
        // theprotocol.it serves every posting under /szczegoly/praca/<slug>,
        // so the same §5 scoping applies: the board's search, company and
        // salary-report pages are not part of the install prompt.
        'https://*.theprotocol.it/szczegoly/praca/*',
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
