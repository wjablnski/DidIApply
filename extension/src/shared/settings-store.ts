/**
 * chrome.storage.local wrapper for settings (Spec 03 §5). Glue only — the pure
 * normalization is in `settings.ts`; excluded from the coverage gate.
 */

import { type ExtensionSettings, mergeSettings, SETTINGS_KEY } from './settings';

export async function getSettings(): Promise<ExtensionSettings> {
  const stored = await chrome.storage.local.get(SETTINGS_KEY);
  return mergeSettings(stored[SETTINGS_KEY]);
}

export async function setSettings(patch: Partial<ExtensionSettings>): Promise<ExtensionSettings> {
  const next = mergeSettings({ ...(await getSettings()), ...patch });
  await chrome.storage.local.set({ [SETTINGS_KEY]: next });
  return next;
}

/** Subscribe to settings changes (returns an unsubscribe). */
export function subscribeSettings(listener: (settings: ExtensionSettings) => void): () => void {
  const handler = (
    changes: Record<string, chrome.storage.StorageChange>,
    area: string,
  ) => {
    if (area === 'local' && changes[SETTINGS_KEY]) {
      listener(mergeSettings(changes[SETTINGS_KEY].newValue));
    }
  };
  chrome.storage.onChanged.addListener(handler);
  return () => chrome.storage.onChanged.removeListener(handler);
}
