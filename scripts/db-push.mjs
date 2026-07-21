#!/usr/bin/env node
/**
 * Apply pending migrations in `supabase/migrations` to the remote database.
 *
 * Reads the connection string from `SUPABASE_DB_URL` (env, or `.env.local` —
 * which is gitignored) and hands it to the Supabase CLI. A wrapper rather than an
 * npm script because `$VAR` does not expand in npm scripts on Windows, and
 * because it keeps the password out of shell history and CI logs.
 *
 *   npm run db:push            apply migrations
 *   npm run db:push -- --dry-run   show what would be applied
 */

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const ENV_FILE = '.env.local';
const VAR = 'SUPABASE_DB_URL';

/** Read a single key from a dotenv file, without pulling in a dotenv dependency. */
function fromEnvFile(file, key) {
  let contents;
  try {
    contents = readFileSync(file, 'utf8');
  } catch {
    return null;
  }
  for (const line of contents.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    if (trimmed.slice(0, eq).trim() !== key) continue;
    return trimmed
      .slice(eq + 1)
      .trim()
      .replace(/^["']|["']$/g, '');
  }
  return null;
}

const dbUrl = process.env[VAR] ?? fromEnvFile(ENV_FILE, VAR);

if (!dbUrl) {
  console.error(
    `\nMissing ${VAR}.\n\n` +
      `Add it to ${ENV_FILE} (gitignored):\n\n` +
      `  ${VAR}=postgresql://postgres:PASSWORD@db.<project-ref>.supabase.co:5432/postgres\n\n` +
      `Supabase dashboard → Project Settings → Database → Connection string → URI.\n` +
      `If the direct connection fails (it is IPv6-only on some projects), use the\n` +
      `Session pooler string instead. Percent-encode any special characters in the password.\n`,
  );
  process.exit(1);
}

try {
  // Fail fast with a clear message rather than a confusing CLI parse error.
  new URL(dbUrl);
} catch {
  console.error(`\n${VAR} is not a valid connection string. Expected postgresql://…\n`);
  process.exit(1);
}

const args = ['supabase', 'db', 'push', '--db-url', dbUrl, ...process.argv.slice(2)];
const result = spawnSync('npx', args, { stdio: 'inherit', shell: process.platform === 'win32' });
process.exit(result.status ?? 1);
