/**
 * Content script entry (Spec 03 §2, §4.2) — thin orchestrator over the pure
 * scan/inject/state helpers. Never calls the network; asks the background to.
 * Excluded from the coverage gate.
 */

import type { GhostBand, GhostReason } from '@/types/job';
import type { ParseJobRequest } from '@/types/parse-job';
import enMessages from '@/i18n/messages/en.json';
import plMessages from '@/i18n/messages/pl.json';
import { findTitleElement, scanPage } from './domScanner';
import { extract } from './extractors/extract';
import { injectOverlay, removeAllOverlays } from './badgeInjector';
import { OverlayRegistry } from './overlayState';
import { shouldInject } from './styles';
import { findApplyAncestor } from './applyControl';
import { injectToast, removeAllToasts } from './toast';
import { isInboundMessage, isOutboundMessage } from '../shared/messages';
import { sendMessage } from '../shared/messaging';
import { DEFAULT_SETTINGS, type ExtensionSettings } from '../shared/settings';
import { getSettings } from '../shared/settings-store';
import { EXTENSION_VERSION } from '../shared/version';

const LOCALE_KEY = 'didiapply.locale';
const TOAST_MS = 3200;

const registry = new OverlayRegistry();
let lastResult: { score: number; band: GhostBand; reasons: GhostReason[] } | null = null;

// Auto-capture state (Spec 03 §12). The click listener is delegated on document
// and attached once at startup, so it can never be skipped by a slow/failed scan;
// this flag is what the setting actually gates. `captured` saves at most once per
// posting, and `lastUrl` lets us reset both when an SPA swaps the open job.
let autoCaptureEnabled = DEFAULT_SETTINGS.autoCapture;
let captured = false;
let lastUrl = location.href;

/**
 * Deterministically extract a structured draft (JSON-LD → adapter) and pair it
 * with the scraped signals. null when the page yields no usable posting.
 */
function buildRequest(): ParseJobRequest | null {
  const result = extract(document, location.href);
  if (!result) return null;
  const scan = scanPage(document);
  return {
    extracted: result.draft,
    extractor: result.extractor,
    completeness: result.completeness,
    sourceUrl: location.href,
    pageTitle: scan.pageTitle,
    capturedAt: new Date().toISOString(),
    signals: scan.signals,
    persist: false,
    applied: false,
    // Stamp the build that extracted this draft (Spec 21 §4). Set at the one
    // assembly point, so it also travels with a queued payload (Phase 20) and a
    // cross-build drain attributes the capture to the build whose adapter ran.
    extensionVersion: EXTENSION_VERSION,
  };
}

function render(show: boolean): void {
  registry.removeAll();
  removeAllOverlays(document); // safety net: no stray nodes remain (Spec 03 §6)
  if (!lastResult || !shouldInject(lastResult.band, show)) return;
  const title = findTitleElement(document);
  if (!title) return;
  registry.register(injectOverlay(document, title, lastResult.score, lastResult.reasons));
}

/** Scan + parse the current page (network via background), caching the result. */
async function runScan(): Promise<void> {
  const request = buildRequest();
  if (!request) {
    lastResult = null;
    return;
  }
  const reply = await sendMessage({ type: 'PARSE_JOB', payload: request });
  if (reply.type !== 'PARSE_RESULT') return;
  lastResult = {
    score: reply.payload.ghost.score,
    band: reply.payload.ghost.band,
    reasons: reply.payload.ghost.reasons,
  };
}

/**
 * Apply settings to the current page — the single entry point for both initial
 * load and live `SETTINGS_CHANGED` toggles. Scans on demand when auto-scan is on
 * and we have no cached result, so flipping either toggle takes effect
 * immediately (no page reload) instead of only re-rendering stale state.
 */
async function applySettings(settings: ExtensionSettings): Promise<void> {
  // Set first and synchronously: auto-capture must never depend on the scan
  // below succeeding (a rejected PARSE_JOB used to abort the whole function and
  // silently leave capture unwired).
  autoCaptureEnabled = settings.autoCapture;
  render(settings.showGhostIndicators);
  if (settings.autoScan && !lastResult) {
    try {
      await runScan();
    } catch {
      return; // a failed scan is not fatal — capture is already armed
    }
    render(settings.showGhostIndicators);
  }
}

type CaptureOutcome = 'saved' | 'queued' | 'failed' | 'no-posting';

/** Localized toast copy for an auto-capture attempt (shared i18n catalogs). */
async function showCaptureToast(outcome: CaptureOutcome): Promise<void> {
  const stored = await chrome.storage.sync.get(LOCALE_KEY);
  // English unless the user picked Polish (English is the default, Phase 36).
  const { popup } = stored[LOCALE_KEY] === 'pl' ? plMessages : enMessages;
  const text =
    outcome === 'saved'
      ? popup.autoCaptured
      : outcome === 'queued'
        ? popup.queue.queuedForLater
        : outcome === 'failed'
          ? popup.autoCaptureFailed
          : popup.noPosting;
  removeAllToasts(document);
  injectToast(document, text);
  window.setTimeout(() => removeAllToasts(document), TOAST_MS);
}

function currentHost(): string {
  return location.hostname.replace(/^www\./, '');
}

/**
 * Save the posting when the user commits to applying. Fire-and-forget: the
 * message is dispatched to the background SW, which completes the save
 * independently of this content script — so it survives the page navigating away
 * on Apply. Always reports via a toast: silence is indistinguishable from a
 * feature that isn't wired at all.
 */
function captureNow(): void {
  const request = buildRequest();
  if (!request) {
    // Extraction failed (no JSON-LD and no adapter match). Say so: staying silent
    // is indistinguishable from auto-capture not being wired at all.
    void showCaptureToast('no-posting');
    return;
  }
  captured = true;
  // `applied`: this capture was triggered by an Apply click, so the job is
  // recorded as applied (with a timestamp) rather than merely saved.
  void sendMessage({ type: 'SAVE_JOB', payload: { ...request, applied: true } })
    .then((reply) => {
      if (reply.type !== 'SAVE_RESULT') {
        captured = false;
        void showCaptureToast('failed');
        return;
      }
      // A queued capture is not a failed one (Spec 17 §6). The background kept
      // it and will send it, so the page must say so — "couldn't save this job"
      // over a capture that is safely stored is the same silent-loss feeling the
      // queue exists to end, told backwards. It also stays `captured`: a retry
      // click on a posting already in the queue would enqueue it twice.
      if (reply.payload.ok) {
        void showCaptureToast('saved');
        return;
      }
      if (reply.payload.queued) {
        void showCaptureToast('queued');
        return;
      }
      captured = false; // genuinely lost — let a retry try again
      void showCaptureToast('failed');
    })
    .catch(() => {
      captured = false;
      void showCaptureToast('failed');
    });
}

/**
 * Delegated apply-click handler. Bound once on document in the capture phase, so
 * it survives SPA re-renders, late-rendered buttons and pages with several apply
 * controls — none of which single-element binding handled.
 */
function onDocumentClick(event: Event): void {
  if (!autoCaptureEnabled || captured) return;
  const target = event.target;
  if (!(target instanceof Element)) return;
  if (!findApplyAncestor(target, currentHost())) return;
  captureNow();
}

chrome.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
  if (isOutboundMessage(message) && message.type === 'CAPTURE_ACTIVE_PAGE') {
    const request = buildRequest();
    sendResponse(
      request
        ? { type: 'PAGE_CAPTURED', payload: request }
        : { type: 'ERROR', payload: { code: 'no_posting', message: 'Could not read a job posting on this page.' } },
    );
    return true;
  }
  if (isInboundMessage(message) && message.type === 'SETTINGS_CHANGED') {
    void applySettings(message.payload);
  }
  return undefined;
});

/**
 * Re-arm when an SPA swaps the open posting without a navigation (LinkedIn's
 * `/jobs/search/?currentJobId=…` list, justjoin.it's offer list). The content
 * script is only injected once, so without this the cached scan and the
 * one-shot capture guard would still refer to the previous job.
 */
function watchSpaNavigation(): void {
  const onUrlChange = (): void => {
    if (location.href === lastUrl) return;
    lastUrl = location.href;
    lastResult = null;
    captured = false;
    void getSettings().then(applySettings).catch(() => undefined);
  };
  window.addEventListener('popstate', onUrlChange);
  // history.pushState fires no event, and boards re-render constantly, so poll
  // the URL cheaply rather than patching History.
  window.setInterval(onUrlChange, 1000);
}

// Attach before any await: capture must be armed even if settings/scan are slow.
document.addEventListener('click', onDocumentClick, true);
watchSpaNavigation();
void getSettings().then(applySettings).catch(() => undefined);
