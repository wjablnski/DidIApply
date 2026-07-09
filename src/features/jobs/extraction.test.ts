import { describe, expect, it, vi } from 'vitest';

import { ApiPipelineError } from './lib/api-error';
import {
  buildExtractionMessages,
  type ChatClient,
  LlmJobExtraction,
  parseExtraction,
  runExtraction,
} from './extraction';

const VALID: LlmJobExtraction = {
  title: 'Senior Engineer',
  company: 'Acme',
  salary_min: 100_000,
  salary_max: 160_000,
  currency: 'USD',
  work_mode: 'remote',
  contract_type: 'full_time',
  description: 'Build things.',
  url: 'https://acme.example/jobs/1',
  confidence: 0.9,
  warnings: [],
  ghost_signals: [{ code: 'vague_description', note: 'boilerplate duties' }],
};

/** Fake OpenAI client returning the given contents in sequence. */
function fakeClient(contents: Array<string | null>) {
  let i = 0;
  const create = vi.fn(async () => ({
    choices: [{ message: { content: contents[i++] ?? null } }],
  }));
  return { client: { chat: { completions: { create } } } as ChatClient, create };
}

describe('buildExtractionMessages', () => {
  it('includes a system prompt and a user message with the context', () => {
    const messages = buildExtractionMessages({
      content: 'Job body',
      sourceUrl: 'https://acme.example/jobs/1',
      pageTitle: 'Senior Engineer',
      signals: { postedDateText: '3 days ago', applicantCountText: '10 applicants' },
    });
    expect(messages[0].role).toBe('system');
    expect(messages[1].role).toBe('user');
    expect(messages[1].content).toContain('https://acme.example/jobs/1');
    expect(messages[1].content).toContain('Senior Engineer');
    expect(messages[1].content).toContain('3 days ago');
    expect(messages[1].content).toContain('Job body');
  });

  it('omits optional lines that are not provided', () => {
    const messages = buildExtractionMessages({ content: 'Body', sourceUrl: 'https://x.example' });
    expect(messages[1].content).not.toContain('Page title:');
    expect(messages[1].content).not.toContain('Applicants:');
  });
});

describe('parseExtraction', () => {
  it('returns data for valid JSON matching the schema', () => {
    expect(parseExtraction(JSON.stringify(VALID))).toEqual(VALID);
  });

  it('returns null for malformed JSON', () => {
    expect(parseExtraction('{not json')).toBeNull();
  });

  it('returns null when the JSON violates the schema', () => {
    const bad = JSON.stringify({ ...VALID, confidence: 2 });
    expect(parseExtraction(bad)).toBeNull();
  });

  it('returns null when a ghost_signals code is not an allowed LLM code', () => {
    const bad = JSON.stringify({ ...VALID, ghost_signals: [{ code: 'stale_posting', note: '' }] });
    expect(parseExtraction(bad)).toBeNull();
  });

  it('returns null for empty / missing content', () => {
    expect(parseExtraction('')).toBeNull();
    expect(parseExtraction(null)).toBeNull();
    expect(parseExtraction(undefined)).toBeNull();
  });
});

describe('runExtraction', () => {
  const input = { content: 'Body', sourceUrl: 'https://x.example' };

  it('returns the parsed extraction on first success', async () => {
    const { client, create } = fakeClient([JSON.stringify(VALID)]);
    await expect(runExtraction(client, input)).resolves.toEqual(VALID);
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('retries once when the first response is unparseable', async () => {
    const { client, create } = fakeClient(['garbage', JSON.stringify(VALID)]);
    await expect(runExtraction(client, input)).resolves.toEqual(VALID);
    expect(create).toHaveBeenCalledTimes(2);
  });

  it('throws unparseable_content after the retry is exhausted', async () => {
    const { client, create } = fakeClient(['garbage', 'still bad']);
    const err = await runExtraction(client, input).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiPipelineError);
    expect((err as ApiPipelineError).code).toBe('unparseable_content');
    expect((err as ApiPipelineError).status).toBe(422);
    expect(create).toHaveBeenCalledTimes(2);
  });
});
