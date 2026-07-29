# Fix — the extension's API origin is a build-time input, not a literal

**Date:** 2026-07-29
**Scope:** `extension/` only — no migration, no dependency, no change to the web app or any API.

## The report

The app was deployed to Vercel, and the extension "tries to login on localhost". It did, and it
would have kept doing so no matter how the app was hosted.

## Why

The origin the extension talks to was written down **three times**, as three literals:

| Where | What it said |
| --- | --- |
| `manifest.config.ts` | `host_permissions: ['http://localhost:3000/*']` |
| `background/service-worker.ts` | `import.meta.env.VITE_API_BASE ?? 'http://localhost:3000'` |
| `popup/App.tsx` | the same `??` fallback, used for `/api/auth-state`, `/login` and `/dashboard` |

Two of the three were overridable and the third was not, which is the part that matters: even a build
made with `VITE_API_BASE` set would have shipped a manifest claiming **localhost**, and Chrome blocks
every request to an origin outside `host_permissions` — so the fix "just set the env var" was not
available. And `VITE_API_BASE` was documented nowhere, so nothing said the variable existed.

There is a second, quieter failure in that table: the fallback. `?? 'http://localhost:3000'` is right
for *unset* (a local dev build) and is a trap for *set but wrong*, where it silently produces a build
pointed at the developer's own machine — the exact symptom reported here, and one that survives a
store submission.

## The change

One resolved value, used everywhere.

- **[`extension/src/shared/api-base.ts`](../../extension/src/shared/api-base.ts)** (pure, colocated
  tests): `resolveApiBase` normalises `VITE_API_BASE` to a bare origin — trailing slash stripped so
  every `${base}/api/…` concatenates cleanly — falling back to `http://localhost:3000` **only when
  the value is absent**, and **throwing** on a malformed one (not a URL, not http(s), or carrying a
  path/query/fragment that would corrupt both the request URLs and the match pattern). The manifest
  calls it at build time, so a bad value fails `npm run build:ext` rather than failing later, in a
  user's browser, with no message. `apiHostPermission` derives the match pattern from the same origin.
- **[`manifest.config.ts`](../../extension/manifest.config.ts)** exports `buildManifest(apiBase)`
  instead of a constant. `host_permissions` and the origin the bundle fetches are one fact, and
  Chrome enforces it; a factory is what makes them impossible to state separately.
- **[`vite.config.ts`](../../extension/vite.config.ts)** resolves the origin **once** and hands it to
  both halves — the manifest, and the bundle via Vite's inlining. Its `envDir` is now the **repo
  root**: the extension has no env file of its own, and `VITE_API_BASE` belongs beside the Next app's
  `NEXT_PUBLIC_*` in the one `.env.local` (before this, a root `.env.local` was not read at all).
- **`.env.example`** documents the variable, with the reason it has to be set *before* building an
  extension installed anywhere but the developer's machine.

Nothing else moved: the fallback still makes an unset local build behave exactly as before, the
match patterns, permissions and CSP are untouched, and the extension still holds no secrets and
talks to no third party.

## Building for the deployed app

```bash
VITE_API_BASE=https://your-app.vercel.app npm run build:ext   # or set it in .env.local
```

Then reload the unpacked extension — a rebuild changes the **manifest**, so an existing install must
be reloaded rather than merely refreshed, and Chrome will re-prompt for the new host permission.

Verified: typecheck ✅, lint ✅, coverage ✅ (99.01%), build ✅, `build:ext` ✅ with the origin
appearing in `manifest.json`, the service worker bundle and the popup bundle — and falling back to
`http://localhost:3000/*` with the variable unset.
