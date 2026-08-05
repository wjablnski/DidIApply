#!/usr/bin/env node
/**
 * One-off backfill: populate `jobs.company_key` for rows written before
 * migration `0017_employer_response_signal.sql` (Spec 33 §5).
 *
 * The migration adds the column and a trigger/default so every *new* write goes
 * through `normalizeCompany` from now on — but it cannot retroactively fill rows
 * that already exist, and the aggregate RPC groups by `company_key`, so an
 * un-backfilled row is invisible to every other user's employer-response signal
 * until its owner happens to edit the company field.
 *
 * This is a **maintenance script run once by an operator**, not application code
 * on a request path — the same category as `db-push.mjs`, which already reaches
 * the database directly with a raw connection string rather than through the
 * app's request-scoped Supabase clients. `src/lib/supabase/service-role.ts`
 * documents its sanctioned callers as the two *runtime* surfaces (observability
 * read, account erasure); this script never imports that module or runs inside
 * the deployed app, so it isn't a third runtime caller of it — it constructs its
 * own client from env, exactly as `db-push.mjs` builds its own connection.
 *
 * The normalization logic below is a **verbatim, frozen copy** of
 * `normalizeCompany` in `src/features/jobs/lib/duplicates.ts` (which itself
 * builds on `normalizeForSearch` in `src/features/jobs/lib/search.ts`). There is
 * no TypeScript execution runtime in this repo (no `tsx`/`ts-node`, no `pg`
 * driver — see `package.json`), so the alternative to copying it here is a
 * second permanently-drifting implementation in SQL, which Spec 23 already
 * rejected for exactly this normalizer. A copy that runs once and is deleted
 * carries none of that risk: every write from this point on goes through the
 * one TypeScript implementation, and this file's only job is to catch up rows
 * that predate it. If `normalizeCompany` ever changes, this script is stale for
 * re-runs — it is not meant to be re-run except against rows still `NULL`.
 *
 * Usage:
 *   node scripts/backfill-company-key.mjs           apply
 *   node scripts/backfill-company-key.mjs --dry-run  report only, no writes
 */

import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';

const ENV_FILE = '.env.local';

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

function requireEnv(key) {
  const value = process.env[key] ?? fromEnvFile(ENV_FILE, key);
  if (!value) {
    console.error(`\nMissing ${key}. Set it in the environment or in ${ENV_FILE} (gitignored).\n`);
    process.exit(1);
  }
  return value;
}

// --- normalizeCompany, frozen copy of src/features/jobs/lib/duplicates.ts ---

const COMPANY_SUFFIXES = [
  /\bsp(?:o|ó)(?:ł|l)ka\s+z\s+o\.?\s*o\.?$/,
  /\bsp\.?\s*z\s*o\.?\s*o\.?$/,
  /\bsp\.?\s*(?:k|j)\.?$/,
  /\bs\.?\s*a\.?$/,
  /\bs\.?\s*c\.?$/,
  /\bs\.?\s*r\.?\s*l\.?$/,
  /\b(?:ltd|limited|llc|inc|corp|corporation|gmbh|ag|bv|nv|oy|ab|as|plc|pte)\.?$/,
];

// normalizeForSearch, frozen copy of src/features/jobs/lib/search.ts
function normalizeForSearch(text) {
  return text
    .toLowerCase()
    .replace(/ł/g, 'l')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .trim();
}

function squash(text) {
  return text
    .replace(/[^\p{L}\p{N}\s+#]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeCompany(company) {
  let text = normalizeForSearch(company);
  for (let pass = 0; pass < 3; pass += 1) {
    const before = text;
    for (const suffix of COMPANY_SUFFIXES) {
      text = text.replace(suffix, ' ').trim();
    }
    if (text === before) break;
  }
  return squash(text);
}

// --- driver ---

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const url = requireEnv('NEXT_PUBLIC_SUPABASE_URL');
  const serviceRoleKey = requireEnv('SUPABASE_SERVICE_ROLE_KEY');

  const supabase = createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const PAGE_SIZE = 500;
  let from = 0;
  let scanned = 0;
  let updated = 0;
  let skipped = 0;

  for (;;) {
    const { data, error } = await supabase
      .from('jobs')
      .select('id, company')
      .is('company_key', null)
      .range(from, from + PAGE_SIZE - 1);

    if (error) {
      console.error('\nRead failed:', error.message, '\n');
      process.exit(1);
    }
    if (!data || data.length === 0) break;

    for (const row of data) {
      scanned += 1;
      const key = normalizeCompany(row.company ?? '');
      if (!key) {
        // Empty after normalization (e.g. an empty company string) — nothing
        // useful to group on; leave company_key null rather than store "".
        skipped += 1;
        continue;
      }
      if (dryRun) {
        updated += 1;
        continue;
      }
      const { error: updateError } = await supabase
        .from('jobs')
        .update({ company_key: key })
        .eq('id', row.id);
      if (updateError) {
        console.error(`\nUpdate failed for job ${row.id}:`, updateError.message, '\n');
        process.exit(1);
      }
      updated += 1;
    }

    // Re-query the same window each pass in real (non-dry-run) mode, since
    // rows just updated no longer match `company_key is null` and the next
    // page shifts into their place — so `from` stays put. In dry-run mode
    // nothing was written, so the window must actually advance.
    if (dryRun) from += PAGE_SIZE;
  }

  console.log(
    `\n${dryRun ? '[dry run] ' : ''}Scanned ${scanned} row(s) with a null company_key: ` +
      `${updated} ${dryRun ? 'would be updated' : 'updated'}, ${skipped} skipped (empty key).\n`,
  );
}

main();
