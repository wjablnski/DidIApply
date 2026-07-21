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
import { findApplyControl } from './applyControl';
import { injectToast, removeAllToasts } from './toast';
import { isInboundMessage, isOutboundMessage } from '../shared/messages';
import { sendMessage } from '../shared/messaging';
import type { ExtensionSettings } from '../shared/settings';
import { getSettings } from '../shared/settings-store';

const LOCALE_KEY = 'didiapply.locale';
const TOAST_MS = 3200;

const registry = new OverlayRegistry();
let lastResult: { score: number; band: GhostBand; reasons: GhostReason[] } | null = null;

// Auto-capture state (Spec 03 §12): the bound apply control, its late-render
// observer, and a one-shot guard so a single Apply-click saves at most once.
let boundApplyControl: Element | null = null;
let applyObserver: MutationObserver | null = null;
let captured = false;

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
  if (settings.autoScan && !lastResult) await runScan();
  render(settings.showGhostIndicators);
  setupApplyCapture(settings.autoCapture);
}

/** Localized "saved" copy for the confirmation toast (shared i18n catalogs). */
async function captureLabel(): Promise<string> {
  const stored = await chrome.storage.sync.get(LOCALE_KEY);
  const messages = stored[LOCALE_KEY] === 'en' ? enMessages : plMessages;
  return messages.popup.autoCaptured;
}

/**
 * Save the posting when the user commits to applying. Fire-and-forget: the
 * message is dispatched to the background SW, which completes the save
 * independently of this content script — so it survives the page navigating away
 * on Apply. On success we show a brief in-page toast; on failure we re-arm.
 */
function onApplyClick(): void {
  if (captured) return;
  const request = buildRequest();
  if (!request) return;
  captured = true;
  void sendMessage({ type: 'SAVE_JOB', payload: request }).then(async (reply) => {
    if (reply.type === 'SAVE_RESULT' && reply.payload.ok) {
      removeAllToasts(document);
      injectToast(document, await captureLabel());
      window.setTimeout(() => removeAllToasts(document), TOAST_MS);
    } else {
      captured = false; // let a retry click try again
    }
  });
}

function currentHost(): string {
  return location.hostname.replace(/^www\./, '');
}

/** Attach the one-shot capture listener to the page's apply control (if any). */
function bindApplyCapture(): void {
  const control = findApplyControl(document, currentHost());
  if (!control || control === boundApplyControl) return;
  boundApplyControl?.removeEventListener('click', onApplyClick, true);
  boundApplyControl = control;
  control.addEventListener('click', onApplyClick, { capture: true });
}

function teardownApplyCapture(): void {
  applyObserver?.disconnect();
  applyObserver = null;
  boundApplyControl?.removeEventListener('click', onApplyClick, true);
  boundApplyControl = null;
}

/**
 * Wire (or unwire) auto-capture. The apply button is frequently rendered late on
 * SPA boards, so when it isn't present yet we watch the DOM until it appears,
 * then stop observing.
 */
function setupApplyCapture(enabled: boolean): void {
  if (!enabled) {
    teardownApplyCapture();
    return;
  }
  bindApplyCapture();
  if (!boundApplyControl && !applyObserver && document.body) {
    applyObserver = new MutationObserver(() => {
      bindApplyCapture();
      if (boundApplyControl) {
        applyObserver?.disconnect();
        applyObserver = null;
      }
    });
    applyObserver.observe(document.body, { childList: true, subtree: true });
  }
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

void getSettings().then(applySettings);
