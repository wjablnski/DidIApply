'use server';

import { revalidatePath } from 'next/cache';

import { createSupabaseServerClient } from '@/lib/supabase/server';
import { JobEventType } from '@/types/timeline';
import {
  dismissPatch,
  isDuplicateVerdict,
  MERGE_BLOCKED,
  planMerge,
  type DuplicateVerdict,
} from '@/features/jobs/lib/duplicate-resolve';

/**
 * Resolving a duplicate suspicion (Spec 18 §4).
 *
 * Runs on the **user-scoped** client so RLS applies to every row touched — the
 * winner it patches, the loser it deletes, and the events it reads to decide
 * whether deleting is honest. Excluded from the unit gate (needs a live session);
 * the judgement lives in `lib/duplicate-resolve.ts`.
 */

export interface ResolveResult {
  error?: string;
}

/**
 * Apply the user's verdict to a flagged card.
 *
 * `jobId` is always the **newer**, flagged card — the one carrying `duplicate_of`.
 * Merge therefore keeps the older card (Spec 18 §4: it holds the Phase 17
 * timeline) and deletes this one.
 */
export async function resolveDuplicate(
  jobId: string,
  verdict: unknown,
): Promise<ResolveResult> {
  if (!isDuplicateVerdict(verdict)) return { error: 'Invalid verdict.' };

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'Not authenticated.' };

  const { data: flagged } = await supabase
    .from('jobs')
    .select('id, url, alternate_urls, duplicate_of, duplicate_status')
    .eq('id', jobId)
    .eq('user_id', user.id)
    .maybeSingle();
  if (!flagged) return { error: 'Job not found.' };

  // Already answered — a second click on a slow connection, or a stale panel in
  // another tab. Silently a no-op: the user's intent is already the truth in the
  // database, and an error here would describe a problem they do not have.
  if (flagged.duplicate_status !== 'suspected' || !flagged.duplicate_of) return {};

  return verdict === 'merge'
    ? mergeInto(supabase, user.id, flagged)
    : dismiss(supabase, user.id, jobId, verdict);
}

type Supabase = Awaited<ReturnType<typeof createSupabaseServerClient>>;

interface FlaggedRow {
  id: string;
  url: string | null;
  alternate_urls: string[] | null;
  duplicate_of: string | null;
}

async function dismiss(
  supabase: Supabase,
  userId: string,
  jobId: string,
  verdict: Exclude<DuplicateVerdict, 'merge'>,
): Promise<ResolveResult> {
  const { error } = await supabase
    .from('jobs')
    .update(dismissPatch(verdict))
    .eq('id', jobId)
    .eq('user_id', userId);
  if (error) return { error: error.message };

  revalidatePath('/dashboard');
  return {};
}

async function mergeInto(
  supabase: Supabase,
  userId: string,
  loser: FlaggedRow,
): Promise<ResolveResult> {
  const [winner, events] = await Promise.all([
    supabase
      .from('jobs')
      .select('id, url, alternate_urls')
      .eq('id', loser.duplicate_of)
      .eq('user_id', userId)
      .maybeSingle(),
    supabase.from('job_events').select('type').eq('job_id', loser.id),
  ]);

  // The earlier card is gone (deleted between the board load and this click).
  // There is nothing to merge into, so the honest outcome is to just clear the
  // suspicion and cut the dangling link.
  if (!winner.data) return dismiss(supabase, userId, loser.id, 'not_duplicate');
  if (events.error) return { error: events.error.message };

  const plan = planMerge({
    winner: winner.data,
    loser: {
      ...loser,
      // Parsed at the DB boundary like every other read: an unknown event type
      // must not be silently miscounted as `created` and cost the user history.
      events: JobEventType.array().parse((events.data ?? []).map((row) => row.type)).map(
        (type) => ({ type }),
      ),
    },
  });
  if (!plan.ok) return { error: plan.reason === 'has_history' ? MERGE_BLOCKED : 'Invalid merge.' };

  // Winner first, deliberately. If the second write fails the user sees two cards
  // where the older one already remembers the newer one's URL — untidy, and
  // fixable by clicking merge again. The other order loses the URL for good.
  const patched = await supabase
    .from('jobs')
    .update(plan.winnerPatch)
    .eq('id', winner.data.id)
    .eq('user_id', userId);
  if (patched.error) return { error: patched.error.message };

  const removed = await supabase
    .from('jobs')
    .delete()
    .eq('id', plan.deleteId)
    .eq('user_id', userId);
  if (removed.error) return { error: removed.error.message };

  revalidatePath('/dashboard');
  return {};
}
