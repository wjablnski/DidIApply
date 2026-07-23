import { NextResponse } from 'next/server';

import { createSupabaseServerClient } from '@/lib/supabase/server';
import { ParseJobRequest, ParseJobResponse, type ApiErrorCode } from '@/types/parse-job';
import { ApiPipelineError, errorBody, statusForCode } from '@/features/jobs/lib/api-error';
import { clientIpFrom } from '@/features/security/client-ip';
import { POLICIES, subjectForIp, subjectForUser } from '@/features/security/policies';
import { enforce } from '@/features/security/rate-limit';
import { supabaseRateLimitStore } from '@/features/security/store';
import { runHeuristics } from '@/features/ghostbuster/heuristics';
import { assembleParsedJob, resolveJobUrl, toJobInsert } from '@/features/jobs/assemble';
import {
  detectDuplicate,
  duplicateColumns,
  DUPLICATE_CANDIDATE_COLUMNS,
} from '@/features/jobs/lib/duplicate-lookup';
import { priorPostingFrom } from '@/features/jobs/lib/duplicates';

/**
 * POST /api/parse-job — Spec 02 (deterministic). Thin orchestration: the
 * extension already extracted a structured draft (JSON-LD → adapter); this
 * handler only validates it, scores it with the pure heuristics from
 * `features/**`, and writes it through the RLS-scoped session. No LLM, no
 * outbound network call.
 */

function fail(code: ApiErrorCode, message: string, details?: unknown) {
  return NextResponse.json(errorBody(code, message, details), { status: statusForCode(code) });
}

/** 429 with the shared envelope plus the header a well-behaved client honours. */
function rateLimited(retryAfter: number) {
  return NextResponse.json(
    errorBody('rate_limited', `Too many requests. Try again in ${retryAfter} s.`),
    { status: statusForCode('rate_limited'), headers: { 'Retry-After': String(retryAfter) } },
  );
}

export async function POST(request: Request) {
  // 1. Rate-limit by IP BEFORE auth (Spec 09 §5) — an unauthenticated flood must
  //    not cost a Supabase Auth round trip per request.
  const ip = subjectForIp(clientIpFrom(request.headers));
  const byIp = await enforce(POLICIES.parseJobIp, ip, supabaseRateLimitStore);
  if (!byIp.allowed) return rateLimited(byIp.retryAfter);

  // 2. Parse + validate the request (before auth, per Spec 02 §6).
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

  // 3. Authenticate against the Supabase session (RLS applies to all DB access).
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return fail('unauthenticated', 'Sign in on the DidIApply dashboard first.');
  }

  // 4. Per-account ceiling on DB writes.
  const byUser = await enforce(POLICIES.parseJobUser, subjectForUser(user.id), supabaseRateLimitStore);
  if (!byUser.allowed) return rateLimited(byUser.retryAfter);

  try {
    // 5. Require the meaningful fields (the extension gates on these too).
    const { extracted } = req;
    if (!extracted.title.trim() || !extracted.company.trim()) {
      throw new ApiPipelineError('unparseable_content', 'Could not read a job posting from the page.');
    }

    // 6. Does the user already have this job, under some other URL? (Spec 18.)
    //    Runs BEFORE the heuristics because it feeds them: the user's own board
    //    is a better repost detector than a marker the page chose to publish.
    //    It is advisory — `detectDuplicate` swallows a query failure and returns
    //    null, so a matcher outage costs a flag, never the capture.
    const match = await detectDuplicate(
      {
        title: extracted.title,
        company: extracted.company,
        url: resolveJobUrl(extracted.url, req.sourceUrl),
      },
      async () => {
        const { data, error } = await supabase
          .from('jobs')
          .select(DUPLICATE_CANDIDATE_COLUMNS)
          .eq('user_id', user.id);
        if (error) throw error;
        return data ?? [];
      },
    );

    // 7. Deterministic ghost heuristics + score.
    const heuristicReasons = runHeuristics({
      extracted,
      signals: req.signals,
      sourceUrl: req.sourceUrl,
      priorPosting: priorPostingFrom(match),
    });
    const assembled = assembleParsedJob({
      extracted,
      extractor: req.extractor,
      heuristicReasons,
      sourceUrl: req.sourceUrl,
      applied: req.applied,
    });

    // 8. Persist (RLS-scoped) unless this is a preview.
    let job = assembled.payload;
    if (req.persist) {
      const { data, error } = await supabase
        .from('jobs')
        .insert(toJobInsert(assembled.payload, user.id, duplicateColumns(match)))
        .select('id, user_id, created_at, updated_at')
        .single();

      if (error) {
        // The EXACT-url collision stays a hard reject — it is what makes Spec 17's
        // retry idempotent. The fuzzy match above never gets here: it was recorded
        // on the row and the insert went through (Spec 18 §2).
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

    // 9. Validate egress and respond.
    const response = ParseJobResponse.parse({
      job,
      parsing: {
        extractor: req.extractor,
        completeness: req.completeness,
        warnings: assembled.warnings,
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
