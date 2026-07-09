/**
 * Chrome messaging glue (Spec 03 §3). Thin wrappers over `chrome.runtime` /
 * `chrome.tabs`; excluded from the coverage gate. All payloads are typed via the
 * unions in `messages.ts`.
 */

import type { InboundMessage, OutboundMessage } from './messages';

/** Popup/content → background request, typed. */
export async function sendMessage<R extends InboundMessage = InboundMessage>(
  message: OutboundMessage,
): Promise<R> {
  return (await chrome.runtime.sendMessage(message)) as R;
}

/** Send an inbound message to a specific tab's content script. */
export async function sendToTab(tabId: number, message: InboundMessage): Promise<void> {
  await chrome.tabs.sendMessage(tabId, message).catch(() => undefined);
}

/** Broadcast an inbound message to every content script across all tabs. */
export async function broadcast(message: InboundMessage): Promise<void> {
  const tabs = await chrome.tabs.query({});
  await Promise.all(
    tabs.map((tab) => (tab.id != null ? sendToTab(tab.id, message) : Promise.resolve())),
  );
}
