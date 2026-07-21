/**
 * Extension settings (Spec 03 §5) — pure definitions + normalization. The
 * chrome.storage wrapper lives in `settings-store.ts` (glue); this file stays
 * dependency-free so it's unit-tested under the coverage gate.
 */

export interface ExtensionSettings {
  /** Inject the in-page ghost overlay for high-risk postings. Default true. */
  showGhostIndicators: boolean;
  /** Passively analyze visited job pages. Default true. */
  autoScan: boolean;
  /** Save the posting automatically when the user clicks Apply on the page. Default true. */
  autoCapture: boolean;
}

export const DEFAULT_SETTINGS: ExtensionSettings = {
  showGhostIndicators: true,
  autoScan: true,
  autoCapture: true,
};

export const SETTINGS_KEY = 'didiapply.settings';

/** Coerce arbitrary stored/partial input into a complete, valid settings object. */
export function mergeSettings(raw: unknown): ExtensionSettings {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_SETTINGS };
  const record = raw as Record<string, unknown>;
  return {
    showGhostIndicators:
      typeof record.showGhostIndicators === 'boolean'
        ? record.showGhostIndicators
        : DEFAULT_SETTINGS.showGhostIndicators,
    autoScan: typeof record.autoScan === 'boolean' ? record.autoScan : DEFAULT_SETTINGS.autoScan,
    autoCapture:
      typeof record.autoCapture === 'boolean' ? record.autoCapture : DEFAULT_SETTINGS.autoCapture,
  };
}
