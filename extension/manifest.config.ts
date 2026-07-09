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
    service_worker: 'src/background/index.ts',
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
      ],
      js: ['src/content/index.ts'],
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
