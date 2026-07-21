#!/usr/bin/env node
/**
 * Apply pending migrations in `supabase/migrations` to the remote database.
 *
 * Prefers the **linked** project (`supabase login` + `supabase link`), which needs
 * no database password. Falls back to a `SUPABASE_DB_URL` connection string from
 * the environment or the gitignored `.env.local`.
 *
 * A wrapper rather than a plain npm script because `$VAR` does not expand in npm
 * scripts on Windows, and because it keeps any password out of shell history.
 *
 *   npm run db:push                apply pending migrations
 *   npm run db:push -- --dry-run   show what would be applied
 *
 * If the remote schema was ever changed outside the CLI, its migration history
 * will be missing those entries and a push would try to re-run them. Record them
 * as applied without executing:  npx supabase migration repair --status applied <version>
 */

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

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
const isLinked = existsSync('supabase/.temp/project-ref');

if (!dbUrl && !isLinked) {
  console.error(
    `\nNo way to reach the database.\n\n` +
      `Either link the project (no password needed):\n\n` +
      `  npx supabase login\n` +
      `  npx supabase link --project-ref <project-ref>\n\n` +
      `or add a connection string to ${ENV_FILE} (gitignored):\n\n` +
      `  ${VAR}=postgresql://postgres:PASSWORD@db.<project-ref>.supabase.co:5432/postgres\n\n` +
      `Supabase dashboard → Project Settings → Database → Connection string → URI.\n` +
      `If the direct connection fails (it is IPv6-only on some projects), use the\n` +
      `Session pooler string instead. Percent-encode special characters in the password.\n`,
  );
  process.exit(1);
}

if (dbUrl) {
  try {
    // Fail fast with a clear message rather than a confusing CLI parse error.
    new URL(dbUrl);
  } catch {
    console.error(`\n${VAR} is not a valid connection string. Expected postgresql://…\n`);
    process.exit(1);
  }
}

const target = dbUrl ? ['--db-url', dbUrl] : ['--linked'];
const args = ['supabase', 'db', 'push', ...target, ...process.argv.slice(2)];
const result = spawnSync('npx', args, { stdio: 'inherit', shell: process.platform === 'win32' });
process.exit(result.status ?? 1);
