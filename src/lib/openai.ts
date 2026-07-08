import 'server-only';
import OpenAI from 'openai';
import { getOpenAIApiKey } from '@/lib/env';

/**
 * Server-only OpenAI client. The `server-only` import makes any accidental
 * import from a client bundle a build error — the extension and browser must
 * never reach OpenAI directly (Spec 02 §1, Spec 03 §8).
 */
let cached: OpenAI | null = null;

export function getOpenAIClient(): OpenAI {
  cached ??= new OpenAI({ apiKey: getOpenAIApiKey() });
  return cached;
}
