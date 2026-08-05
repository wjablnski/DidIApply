import { NextResponse } from 'next/server';

import { createSupabaseServerClient } from '@/lib/supabase/server';
import { ParseJobRequest, ParseJobResponse, type ApiErrorCode } from '@/types/parse-job';
import { ApiPipelineError, errorBody, statusForCode } from '@/features/jobs/lib/api-error';
import { clientIpFrom } from '@/features/security/client-ip';
import { POLICIES, subjectForIp, subjectForUser } from '@/features/security/policies';
import { enforce } from '@/features/security/rate-limit';
import { supabaseRateLimitStore } from '@/features/security/store';
import {
  recordParseFailure,
  recordRateLimitFailOpen,
} from '@/features/observability/record-failure';
import { sourceUrlFromBody } from '@/features/observability/lib/record';
import { runHeuristics } from '@/features/ghostbuster/heuristics';
import { lookupEmployerStats } from '@/features/ghostbuster/employer-lookup';
import type { EmployerResponseStats } from '@/features/ghostbuster/employer-response';
import { assembleParsedJob, resolveJobUrl, toJobInsert } from '@/features/jobs/assemble';
import {
  detectDuplicate,
  duplicateColumns,
  DUPLICATE_CANDIDATE_COLUMNS,
} from '@/features/jobs/lib/duplicate-lookup';
import { priorPostingFrom, normalizeCompany } from '@/features/jobs/lib/duplicates';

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

/**
 * Fire-and-forget bridge from the pure limiter (Spec 09) to the best-effort
 * observability recorder (Spec 20 §4). `recordRateLimitFailOpen` swallows its own
 * errors, so this can never reject; the request continues awaiting other work, so
 * the microtask lands before the instance freezes. It never changes the response.
 */
const reportFailOpen = (policyName: string) => {
  void recordRateLimitFailOpen(policyName);
};

export async function POST(request: Request) {
  // 1. Rate-limit by IP BEFORE auth (Spec 09 §5) — an unauthenticated flood must
  //    not cost a Supabase Auth round trip per request.
  const ip = subjectForIp(clientIpFrom(request.headers));
  const byIp = await enforce(POLICIES.parseJobIp, ip, supabaseRateLimitStore, reportFailOpen);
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
    // Failure exit 1 of 3 (Spec 20 §5): a draft that no longer validates is the
    // adapter-broke fingerprint. Host only — the body is untrusted, so read it
    // through the pure `sourceUrlFromBody`. Best-effort; the 400 is unchanged.
    await recordParseFailure({ code: 'invalid_request', sourceUrl: sourceUrlFromBody(body) });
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
  const byUser = await enforce(
    POLICIES.parseJobUser,
    subjectForUser(user.id),
    supabaseRateLimitStore,
    reportFailOpen,
  );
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

    // 6.5. Cross-user employer response signal (Spec 33 §4, §6) — advisory like
    //      the duplicate scan above, and runs on both persist and preview
    //      (`persist: false`) paths, since a scan should see the same score a
    //      save would produce. Never the service-role client: the k-anonymity
    //      and withholding gates live inside the `security definer` RPC itself.
    const employerStats = await lookupEmployerStats(async () => {
      const { data, error } = await supabase.rpc('company_response_stats', {
        p_company_key: normalizeCompany(extracted.company),
      });
      if (error) throw error;
      const row = data?.[0];
      if (!row) return null;
      const stats: EmployerResponseStats = {
        decided: Number(row.decided),
        unanswered: Number(row.unanswered),
        users: Number(row.users),
      };
      return stats;
    });

    // 7. Deterministic ghost heuristics + score.
    const heuristicReasons = runHeuristics({
      extracted,
      signals: req.signals,
      sourceUrl: req.sourceUrl,
      priorPosting: priorPostingFrom(match),
      employerStats,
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
    // Failure exits 2 & 3 of 3 (Spec 20 §5): `unparseable_content` (missing
    // title/company — the adapter read nothing) and `internal_error` (a save that
    // failed) both land here. `duplicate_job` is skipped — it is not a failure
    // (Spec 17 §4 counts it as success) and a healthy board produces it constantly.
    // Best-effort; the response below is unchanged.
    const code = err instanceof ApiPipelineError ? err.code : 'internal_error';
    if (code !== 'duplicate_job') {
      await recordParseFailure({
        code,
        sourceUrl: req.sourceUrl,
        extractor: req.extractor,
        completeness: req.completeness,
        extVersion: req.extensionVersion ?? null,
      });
    }
    if (err instanceof ApiPipelineError) {
      return fail(err.code, err.message, err.details);
    }
    return fail('internal_error', 'Unexpected error while parsing the job.');
  }
}
