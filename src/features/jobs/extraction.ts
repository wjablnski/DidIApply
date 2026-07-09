/**
 * LLM structured extraction for `/api/parse-job` (Spec 02 §5).
 *
 * The single LLM call: extract normalized job fields as strict JSON plus a
 * bounded set of prose-derived ghost signals. The OpenAI client is injected
 * (structural `ChatClient`), so message building, schema validation, and the
 * one-retry loop are unit-tested without any network — the route supplies the
 * real server-only client from `@/lib/openai`.
 */

import { z } from 'zod';

import { CONTRACT_TYPES, ContractType, WORK_MODES, WorkMode } from '@/types/job';
import { OPENAI_MODEL } from '@/lib/env';
import { LLM_GHOST_CODES } from '@/features/ghostbuster/heuristics';
import { ApiPipelineError } from './lib/api-error';

/** Below this extraction confidence the route returns `422 unparseable_content`. */
export const MIN_EXTRACTION_CONFIDENCE = 0.4;
const MAX_ATTEMPTS = 2; // initial + one retry (Spec 02 §5)
const SCHEMA_NAME = 'job_extraction';

// --- LLM output contract ----------------------------------------------------

export const LlmGhostSignal = z.object({
  code: z.enum(LLM_GHOST_CODES),
  note: z.string(),
});

/** What the model must return. Re-validated with Zod before the route trusts it. */
export const LlmJobExtraction = z.object({
  title: z.string().min(1),
  company: z.string().min(1),
  salary_min: z.number().nonnegative().nullable(),
  salary_max: z.number().nonnegative().nullable(),
  currency: z.string().length(3).nullable(),
  work_mode: WorkMode.nullable(),
  contract_type: ContractType.nullable(),
  description: z.string().nullable(),
  url: z.string().nullable(),
  confidence: z.number().min(0).max(1),
  warnings: z.array(z.string()),
  ghost_signals: z.array(LlmGhostSignal),
});
export type LlmJobExtraction = z.infer<typeof LlmJobExtraction>;

/** Hand-written JSON Schema for OpenAI structured outputs (strict mode). */
export const EXTRACTION_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: [
    'title',
    'company',
    'salary_min',
    'salary_max',
    'currency',
    'work_mode',
    'contract_type',
    'description',
    'url',
    'confidence',
    'warnings',
    'ghost_signals',
  ],
  properties: {
    title: { type: 'string' },
    company: { type: 'string' },
    salary_min: { type: ['number', 'null'] },
    salary_max: { type: ['number', 'null'] },
    currency: { type: ['string', 'null'] },
    work_mode: { type: ['string', 'null'], enum: [...WORK_MODES, null] },
    contract_type: { type: ['string', 'null'], enum: [...CONTRACT_TYPES, null] },
    description: { type: ['string', 'null'] },
    url: { type: ['string', 'null'] },
    confidence: { type: 'number' },
    warnings: { type: 'array', items: { type: 'string' } },
    ghost_signals: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['code', 'note'],
        properties: {
          code: { type: 'string', enum: [...LLM_GHOST_CODES] },
          note: { type: 'string' },
        },
      },
    },
  },
} as const;

// --- Prompt -----------------------------------------------------------------

const SYSTEM_PROMPT = [
  'You extract structured data from a raw job posting and flag "ghost posting" signals.',
  'Rules:',
  '- Extract ONLY what is present. Use null for anything not stated. Never invent a salary.',
  `- Normalize work_mode to exactly one of: ${WORK_MODES.join(', ')}, or null.`,
  `- Normalize contract_type to exactly one of: ${CONTRACT_TYPES.join(', ')}, or null.`,
  '- currency is a 3-letter ISO code (e.g. USD, EUR, PLN) or null.',
  '- confidence is your 0..1 certainty that this page is a real, parseable single job posting.',
  '- warnings lists brief notes about anything inferred or ambiguous.',
  `- ghost_signals: only include codes from [${LLM_GHOST_CODES.join(', ')}] that the PROSE supports,`,
  '  each with a short note. Do not flag staleness, applicant counts, or missing salary — those are',
  '  computed separately. Return an empty array if none apply.',
].join('\n');

export interface ExtractionInput {
  content: string;
  sourceUrl: string;
  pageTitle?: string;
  signals?: { postedDateText?: string; applicantCountText?: string; repostHint?: boolean };
}

export interface ChatMessage {
  role: 'system' | 'user';
  content: string;
}

/** Build the (deterministic) system + user messages for the extraction call. */
export function buildExtractionMessages(input: ExtractionInput): ChatMessage[] {
  const context = [
    `Source URL: ${input.sourceUrl}`,
    input.pageTitle ? `Page title: ${input.pageTitle}` : null,
    input.signals?.postedDateText ? `Posted: ${input.signals.postedDateText}` : null,
    input.signals?.applicantCountText ? `Applicants: ${input.signals.applicantCountText}` : null,
    '',
    'Posting content:',
    input.content,
  ]
    .filter((line) => line !== null)
    .join('\n');

  return [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: context },
  ];
}

// --- Response validation ----------------------------------------------------

/** Parse + validate raw LLM content. Returns null on bad JSON or schema mismatch (→ retry). */
export function parseExtraction(content: string | null | undefined): LlmJobExtraction | null {
  if (!content) return null;
  let json: unknown;
  try {
    json = JSON.parse(content);
  } catch {
    return null;
  }
  const result = LlmJobExtraction.safeParse(json);
  return result.success ? result.data : null;
}

// --- Client call ------------------------------------------------------------

export interface ChatCompletionLike {
  choices: Array<{ message: { content: string | null } }>;
}

export interface ChatClient {
  chat: {
    completions: {
      create(args: Record<string, unknown>): Promise<ChatCompletionLike>;
    };
  };
}

/** Call the model with structured output, validating and retrying once (Spec 02 §5). */
export async function runExtraction(
  client: ChatClient,
  input: ExtractionInput,
): Promise<LlmJobExtraction> {
  const messages = buildExtractionMessages(input);

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const completion = await client.chat.completions.create({
      model: OPENAI_MODEL,
      temperature: 0,
      messages,
      response_format: {
        type: 'json_schema',
        json_schema: { name: SCHEMA_NAME, schema: EXTRACTION_JSON_SCHEMA, strict: true },
      },
    });

    const parsed = parseExtraction(completion.choices[0]?.message?.content);
    if (parsed) return parsed;
  }

  throw new ApiPipelineError('unparseable_content', 'The LLM could not extract a valid job posting.');
}
