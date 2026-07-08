/**
 * Runtime environment access.
 *
 * Getters throw only when CALLED (i.e. at request time), never at module import,
 * so `next build` succeeds without secrets present. Never expose the service-role
 * key or the OpenAI key to any client bundle — those are read server-side only.
 */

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
