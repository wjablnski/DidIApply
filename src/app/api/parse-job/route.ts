import { NextResponse } from 'next/server';

import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getOpenAIClient } from '@/lib/openai';
import { OPENAI_MODEL } from '@/lib/env';
import { ParseJobRequest, ParseJobResponse, type ApiErrorCode } from '@/types/parse-job';
import { ApiPipelineError, errorBody, statusForCode } from '@/features/jobs/lib/api-error';
import { resolveContent } from '@/features/jobs/lib/content';
import { perMinuteLimiter } from '@/features/jobs/lib/rate-limit';
import { runHeuristics } from '@/features/ghostbuster/heuristics';
import { MIN_EXTRACTION_CONFIDENCE, runExtraction, type ChatClient } from '@/features/jobs/extraction';
import { assembleParsedJob, toJobInsert } from '@/features/jobs/assemble';

/**
 * POST /api/parse-job — Spec 02. Thin orchestration: every step below is a pure,
 * unit-tested function from `features/**`; this handler only wires them to the
 * session, the (server-only) OpenAI client, and the RLS-scoped DB write.
 */

const PARSES_PER_MINUTE = 10;
const limiter = perMinuteLimiter(PARSES_PER_MINUTE);

function fail(code: ApiErrorCode, message: string, details?: unknown) {
  return NextResponse.json(errorBody(code, message, details), { status: statusForCode(code) });
}

export async function POST(request: Request) {
  // 1. Parse + validate the request (before auth, per §6).
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return fail('invalid_request', 'Request body must be valid JSON.');
  }

  const parsed = ParseJobRequest.safeParse(body);
  if (!parsed.success) {
    return fail('invalid_request', 'Invalid parse-job request.', parsed.error.flatten());
  }
  const req = parsed.data;

  // 2. Authenticate against the Supabase session (RLS applies to all DB access).
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return fail('unauthenticated', 'Sign in on the DidIApply dashboard first.');
  }

  // 3. Per-user rate limit.
  if (!limiter.consume(user.id).allowed) {
    return fail('rate_limited', 'Too many parse requests. Please slow down.');
  }

  try {
    // 4. Normalize content for the LLM.
    const content = resolveContent(req);
    if (!content) {
      throw new ApiPipelineError('unparseable_content', 'No readable content in the request.');
    }

    // 5. LLM structured extraction (validated + retried inside runExtraction).
    const openai = getOpenAIClient();
    let extraction;
    try {
      extraction = await runExtraction(openai as unknown as ChatClient, {
        content,
        sourceUrl: req.sourceUrl,
        pageTitle: req.pageTitle,
        signals: req.signals,
      });
    } catch (err) {
      if (err instanceof ApiPipelineError) throw err; // unparseable after retry
      // Log the real upstream cause (status/code) so it's diagnosable server-side;
      // the client-facing message stays generic and secret-free.
      const e = err as { status?: number; code?: string; message?: string };
      console.error(
        `[parse-job] extraction call failed: status=${e.status ?? '?'} code=${e.code ?? '?'} — ${e.message ?? String(err)}`,
      );
      throw new ApiPipelineError('llm_upstream_error', 'The extraction service is unavailable.');
    }
    if (extraction.confidence < MIN_EXTRACTION_CONFIDENCE) {
      throw new ApiPipelineError('unparseable_content', 'Extraction confidence was too low.');
    }

    // 6. Deterministic heuristics + merge/score.
    const heuristicReasons = runHeuristics({
      signals: req.signals,
      hasSalaryFigure: extraction.salary_min !== null || extraction.salary_max !== null,
      text: content,
    });
    const assembled = assembleParsedJob({ extraction, heuristicReasons, sourceUrl: req.sourceUrl });

    // 7. Persist (RLS-scoped) unless this is a preview.
    let job = assembled.payload;
    if (req.persist) {
      const { data, error } = await supabase
        .from('jobs')
        .insert(toJobInsert(assembled.payload, user.id))
        .select('id, user_id, created_at, updated_at')
        .single();

      if (error) {
        if (error.code === '23505') {
          throw new ApiPipelineError('duplicate_job', 'You have already saved this job.');
        }
        throw new ApiPipelineError('internal_error', 'Could not save the job.');
      }

      job = {
        ...assembled.payload,
        id: data.id,
        user_id: data.user_id,
        created_at: data.created_at,
        updated_at: data.updated_at,
      };
    }

    // 8. Validate egress and respond.
    const response = ParseJobResponse.parse({
      job,
      parsing: {
        model: OPENAI_MODEL,
        confidence: assembled.parsing.confidence,
        warnings: assembled.parsing.warnings,
      },
      ghost: { score: assembled.ghost.score, band: assembled.ghost.band, reasons: assembled.ghost.reasons },
    });
    return NextResponse.json(response, { status: 200 });
  } catch (err) {
    if (err instanceof ApiPipelineError) {
      return fail(err.code, err.message, err.details);
    }
    return fail('internal_error', 'Unexpected error while parsing the job.');
  }
}
