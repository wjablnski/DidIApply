import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getOpenAIApiKey, getSupabaseEnv } from './env';

const SUPABASE_KEYS = ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY'] as const;

describe('getSupabaseEnv', () => {
  const original: Record<string, string | undefined> = {};

  beforeEach(() => {
    for (const key of SUPABASE_KEYS) original[key] = process.env[key];
  });
  afterEach(() => {
    for (const key of SUPABASE_KEYS) {
      if (original[key] === undefined) delete process.env[key];
      else process.env[key] = original[key];
    }
  });

  it('returns url and anonKey when both are set', () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://proj.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';
    expect(getSupabaseEnv()).toEqual({ url: 'https://proj.supabase.co', anonKey: 'anon-key' });
  });

  it('throws when url is missing', () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';
    expect(() => getSupabaseEnv()).toThrow(/Missing Supabase env/);
  });

  it('throws when anon key is missing', () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://proj.supabase.co';
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    expect(() => getSupabaseEnv()).toThrow(/Missing Supabase env/);
  });
});

describe('getOpenAIApiKey', () => {
  const original = process.env.OPENAI_API_KEY;
  afterEach(() => {
    if (original === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = original;
  });

  it('returns the key when set', () => {
    process.env.OPENAI_API_KEY = 'sk-test';
    expect(getOpenAIApiKey()).toBe('sk-test');
  });

  it('throws when missing', () => {
    delete process.env.OPENAI_API_KEY;
    expect(() => getOpenAIApiKey()).toThrow(/Missing OPENAI_API_KEY/);
  });
});

describe('OPENAI_MODEL', () => {
  const original = process.env.OPENAI_MODEL;
  afterEach(() => {
    vi.resetModules();
    if (original === undefined) delete process.env.OPENAI_MODEL;
    else process.env.OPENAI_MODEL = original;
  });

  it('falls back to the default when unset', async () => {
    vi.resetModules();
    delete process.env.OPENAI_MODEL;
    const mod = await import('./env');
    expect(mod.OPENAI_MODEL).toBe('gpt-4o-mini');
  });

  it('honors an env override', async () => {
    vi.resetModules();
    process.env.OPENAI_MODEL = 'gpt-5-custom';
    const mod = await import('./env');
    expect(mod.OPENAI_MODEL).toBe('gpt-5-custom');
  });
});
