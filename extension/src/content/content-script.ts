/**
 * Content script entry (Spec 03 §2, §4.2) — thin orchestrator over the pure
 * scan/inject/state helpers. Never calls the network; asks the background to.
 * Excluded from the coverage gate.
 */

import type { GhostBand, GhostReason } from '@/types/job';
import type { ParseJobRequest } from '@/types/parse-job';
import { findTitleElement, scanPage } from './domScanner';
import { extract } from './extractors/extract';
import { injectOverlay, removeAllOverlays } from './badgeInjector';
import { OverlayRegistry } from './overlayState';
import { shouldInject } from './styles';
import { isInboundMessage, isOutboundMessage } from '../shared/messages';
import { sendMessage } from '../shared/messaging';
import { getSettings } from '../shared/settings-store';

const registry = new OverlayRegistry();
let lastResult: { score: number; band: GhostBand; reasons: GhostReason[] } | null = null;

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

async function passiveScan(): Promise<void> {
  const settings = await getSettings();
  if (!settings.autoScan) return;
  const request = buildRequest();
  if (!request) return;
  const reply = await sendMessage({ type: 'PARSE_JOB', payload: request });
  if (reply.type !== 'PARSE_RESULT') return;
  lastResult = {
    score: reply.payload.ghost.score,
    band: reply.payload.ghost.band,
    reasons: reply.payload.ghost.reasons,
  };
  render(settings.showGhostIndicators);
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
    render(message.payload.showGhostIndicators);
  }
  return undefined;
});

void passiveScan();
