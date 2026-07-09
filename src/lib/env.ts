/**
 * Runtime environment access.
 *
 * Getters throw only when CALLED (i.e. at request time), never at module import,
 * so `next build` succeeds without secrets present. Never expose the service-role
 * key or the OpenAI key to any client bundle — those are read server-side only.
 */

// --- Deployment tier (test / staging / production) --------------------------
// The canonical environment switch. Do NOT overload NODE_ENV (it only knows
// development/production/test). See docs/specs/06-environments.md.

export const APP_ENVS = ['development', 'test', 'staging', 'production'] as const;
export type AppEnv = (typeof APP_ENVS)[number];

/**
 * The current deployment tier. Reads `NEXT_PUBLIC_APP_ENV` (available on both
 * server and client) first, then the server-only `APP_ENV`, defaulting to
 * `development`. Throws if an explicit value is not a known tier.
 */
export function getAppEnv(): AppEnv {
  const raw = process.env.NEXT_PUBLIC_APP_ENV ?? process.env.APP_ENV;
  if (raw === undefined || raw === '') return 'development';
  if (!(APP_ENVS as readonly string[]).includes(raw)) {
    throw new Error(`Invalid APP_ENV "${raw}". Expected one of: ${APP_ENVS.join(', ')}.`);
  }
  return raw as AppEnv;
}

export function isProduction(): boolean {
  return getAppEnv() === 'production';
}

// --- Supabase / OpenAI ------------------------------------------------------

export interface SupabaseEnv {
  url: string;
  anonKey: string;
}

export function getSupabaseEnv(): SupabaseEnv {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error(
      'Missing Supabase env. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY (see .env.example).',
    );
  }
  return { url, anonKey };
}

export function getOpenAIApiKey(): string {
  const key = process.env.OPENAI_API_KEY;
  if (!key) {
    throw new Error('Missing OPENAI_API_KEY (server-side only, see .env.example).');
  }
  return key;
}

/** Model id used for parse-job structured output; overridable via env. */
export const OPENAI_MODEL = process.env.OPENAI_MODEL ?? 'gpt-4o-mini';
