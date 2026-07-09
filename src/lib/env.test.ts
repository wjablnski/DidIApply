import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { getSupabaseEnv } from './env';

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
