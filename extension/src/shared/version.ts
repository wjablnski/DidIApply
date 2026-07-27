/**
 * The extension's own version — deliberately NOT package.json's (Spec 21 §2).
 * The web app and the extension release on different cadences, and the Chrome
 * Web Store enforces a monotonic version on THIS artifact alone. Bump this in
 * the release that ships the extension, and nowhere else.
 *
 * Format: MAJOR.MINOR.PATCH, integers only. Chrome allows 1–4 dot-separated
 * integers 0–65535; no pre-release tags (`-beta`) or the manifest is rejected.
 *
 * First published version is `1.0.0` (Spec 21 §5) — it replaces the inherited
 * `0.1.0` that was package.json bleeding through, and it is the one number that
 * cannot be renumbered once the store has it.
 */
export const EXTENSION_VERSION = '1.0.0';
