import fs from 'node:fs';
import path from 'node:path';

import { test as base, chromium, expect, type BrowserContext, type Worker } from '@playwright/test';

/**
 * The MV3 extension harness (Spec 22 §4.2).
 *
 * Everything the extension does end-to-end — the manifest Chrome actually
 * accepts, the popup surviving its own CSP, a content script firing on a real
 * page, a message crossing into the service worker, the queue outliving the
 * failure — is glue between the browser and code that is already unit-tested.
 * The unit tests cannot see any of it, which is why this file exists and why it
 * loads the **built** `extension/dist` rather than mocking `chrome.*`. A harness
 * that stubs the browser is a unit test with extra steps.
 *
 * Two facts shape it, and both are the reason this cannot share the default
 * project's fixtures:
 *
 * 1. **An extension needs a persistent context.** `--load-extension` is a
 *    launch flag, so there is no `browser.newContext()` path — the whole
 *    context has to be launched per test. Hence the `context` override below.
 * 2. **`channel: 'chromium'`** selects the full Chromium build. The default
 *    headless shell has no extension support at all; the full build's new
 *    headless mode does, so CI needs no xvfb and no `headless: false`.
 *
 * The extension id is never hardcoded. It is read from the registered service
 * worker's URL, which doubles as the first assertion in `popup.spec.ts`.
 *
 * The built extension calls `VITE_API_BASE ?? http://localhost:3000`, so this
 * project uses the config's `webServer` like every other spec — the real route
 * handler, answering `401` because there is no session (§4.4). That is load
 * bearing rather than incidental: with no server the same capture would fail as
 * a `network_error`, which Spec 17 §3 *retries*, and the queue assertions below
 * would be reading a different code path.
 */

/** Where `chrome.storage.local` holds the retry queue (mirrors `service-worker.ts`). */
export const QUEUE_KEY = 'didiapply.queue';

interface ExtensionFixtures {
  /** The extension's background service worker, once it has registered. */
  serviceWorker: Worker;
  /** The runtime id Chrome assigned to the loaded build. */
  extensionId: string;
  /** Absolute `chrome-extension://` URL of the popup, read from the built manifest. */
  popupUrl: string;
}

export const test = base.extend<ExtensionFixtures>({
  context: async ({ colorScheme }, use, testInfo) => {
    // Anchored on the config file, not on `rootDir` (which Playwright resolves to
    // the projects' common test directory — `e2e/extension` here) and not on
    // `__dirname` (which the CJS/ESM transpile decides). `configFile` is the one
    // path that means "the repo root" whatever directory the runner was invoked
    // from.
    const repoRoot = testInfo.config.configFile
      ? path.dirname(testInfo.config.configFile)
      : process.cwd();
    const dist = path.join(repoRoot, 'extension', 'dist');
    if (!fs.existsSync(path.join(dist, 'manifest.json'))) {
      throw new Error(
        `No built extension at ${dist}. Run \`npm run build:ext\` before \`npm run test:e2e\`.`,
      );
    }

    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      args: [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`],
      // The popup follows the OS preference (`popup/main.tsx` toggles `.dark`
      // off `prefers-color-scheme`), so emulating the scheme at the context is
      // what makes the both-themes audit real rather than nominal.
      colorScheme: colorScheme ?? undefined,
      reducedMotion: 'reduce',
    });

    await use(context);
    await context.close();
  },

  serviceWorker: async ({ context }, use) => {
    // MV3 registers the worker on load, but "already there" and "about to
    // arrive" are both normal — take whichever happens.
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
    await use(worker);
  },

  extensionId: async ({ serviceWorker }, use) => {
    await use(new URL(serviceWorker.url()).host);
  },

  popupUrl: async ({ serviceWorker, extensionId }, use) => {
    // Read the path out of the built manifest rather than assuming @crxjs's
    // output layout: the popup moving is a build change, not a test failure.
    const popupPath = await serviceWorker.evaluate(
      () => chrome.runtime.getManifest().action?.default_popup,
    );
    expect(popupPath, 'the built manifest declares no action.default_popup').toBeTruthy();
    await use(`chrome-extension://${extensionId}/${popupPath}`);
  },
});

export { expect };

/** The posting the capture test drives. Its host matches a manifest `matches` pattern. */
export const JOB_URL = 'https://justjoin.it/job-offer/didiapply-e2e-capture';
export const JOB_TITLE = 'Senior Platform Engineer';
export const JOB_COMPANY = 'DidIApply E2E';

/**
 * Serve a synthetic posting at `JOB_URL`, intercepted rather than fetched.
 *
 * Deliberately **not** one of the recorded board fixtures under
 * `extractors/adapters/__fixtures__/`: those exist to pin selectors and are
 * re-verified against live markup (Spec 16 §9). Reusing one here would make an
 * unrelated board redesign fail the wiring test, which is the opposite of what
 * this file is for. What it needs is the smallest page the pipeline accepts.
 *
 * The rendered `<h1>` repeats the JSON-LD title on purpose. This page carries
 * nothing a board adapter can read as a company, so `extract()` passes no
 * `renderedTitle` and the stale-block veto never runs today — the identity keeps
 * it that way if an adapter ever learns to read this shape.
 */
export async function serveJobPage(context: BrowserContext): Promise<void> {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'JobPosting',
    title: JOB_TITLE,
    hiringOrganization: { '@type': 'Organization', name: JOB_COMPANY },
    url: JOB_URL,
    datePosted: '2026-07-20',
  };

  const html = `<!doctype html>
<html lang="pl">
  <head>
    <meta charset="utf-8" />
    <title>${JOB_TITLE} — ${JOB_COMPANY}</title>
    <script type="application/ld+json">${JSON.stringify(jsonLd)}</script>
  </head>
  <body>
    <h1>${JOB_TITLE}</h1>
    <p>${JOB_COMPANY}</p>
    <button type="button">Aplikuj</button>
  </body>
</html>`;

  await context.route(`${JOB_URL}**`, (route) =>
    route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: html }),
  );
}
