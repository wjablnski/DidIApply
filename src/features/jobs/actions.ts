'use server';

import { revalidatePath } from 'next/cache';

import { createSupabaseServerClient } from '@/lib/supabase/server';
import { JobCreate, JobSource, JobStatus, updateSchemaForSource } from '@/types/job';
import { DUPLICATE_URL, toCreateInsert } from '@/features/jobs/lib/create';
import {
  detectDuplicate,
  duplicateColumns,
  DUPLICATE_CANDIDATE_COLUMNS,
} from '@/features/jobs/lib/duplicate-lookup';

/**
 * Job mutations for the dashboard (Spec 04 §7). Writes go only through these
 * Server Actions — never client→DB. Each validates its input with the shared Zod
 * schema and runs under the user's RLS-scoped session. Excluded from the unit
 * coverage gate (needs a live session); covered by integration/e2e.
 */

export interface ActionResult {
  error?: string;
}

/**
 * The earlier card a just-created job looks like, returned so the manual-entry
 * dialog can name it without a round trip (Spec 18 §6). Not an error — the job
 * was saved.
 */
export interface DuplicateNotice {
  id: string;
  title: string;
  company: string;
}

/**
 * Move a job to a new Kanban column, and optionally to a spot within it.
 *
 * `position` is the manual board order (Spec 04 §3.4). It is fractional, so a
 * drop between two cards writes this one row rather than renumbering the column.
 */
export async function updateJobStatus(
  id: string,
  status: string,
  position?: number,
): Promise<ActionResult> {
  const parsed = JobStatus.safeParse(status);
  if (!parsed.success) return { error: 'Invalid status.' };
  if (position !== undefined && !Number.isFinite(position)) {
    return { error: 'Invalid position.' };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'Not authenticated.' };

  const { error } = await supabase
    .from('jobs')
    .update({ status: parsed.data, ...(position === undefined ? {} : { position }) })
    .eq('id', id)
    .eq('user_id', user.id);
  if (error) return { error: error.message };

  // Stamp the first time a job enters `applied`. The `is null` filter makes this
  // idempotent: bouncing applied → interviewing → applied keeps the original date.
  if (parsed.data === 'applied') {
    await supabase
      .from('jobs')
      .update({ applied_at: new Date().toISOString() })
      .eq('id', id)
      .eq('user_id', user.id)
      .is('applied_at', null);
  }

  revalidatePath('/dashboard');
  return {};
}

/**
 * Edit a job's fields from the detail dialog.
 *
 * Which fields are editable depends on **where the row came from** (Spec 11 §3.2):
 * an extracted job is a record of what was published and stays narrow, while a
 * job the user typed is theirs to correct. The discriminator is read from the
 * **database**, never from the payload — otherwise a crafted request could
 * declare itself `manual` and widen its own permissions.
 */
export async function updateJob(id: string, patch: unknown): Promise<ActionResult> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'Not authenticated.' };

  const { data: row } = await supabase
    .from('jobs')
    .select('source')
    .eq('id', id)
    .eq('user_id', user.id)
    .maybeSingle();
  if (!row) return { error: 'Job not found.' };

  const source = JobSource.catch('extension').parse(row.source);
  const parsed = updateSchemaForSource(source).safeParse(patch);
  if (!parsed.success) return { error: 'Invalid job update.' };

  const { error } = await supabase
    .from('jobs')
    .update(parsed.data)
    .eq('id', id)
    .eq('user_id', user.id);
  if (error) return { error: error.message };

  revalidatePath('/dashboard');
  return {};
}

/**
 * Read one job's posting text on demand (Spec 23 §3.3).
 *
 * The board fetch deliberately omits `description` — it is by far the largest
 * column and the only surface that renders it is this dialog, for one job, after
 * a click. So the detail dialog asks for it here when it opens.
 *
 * Scoped by `user.id` from the verified session on the user's own RLS client, in
 * the same shape as every other read here: an id-taking read that skipped the
 * scope would return any user's posting text to anyone who could guess a uuid.
 *
 * `description` is nullable, so `null` is a legitimate answer and cannot double
 * as "failed" — hence a result object rather than `string | null`.
 */
export async function getJobDescription(
  id: string,
): Promise<ActionResult & { description?: string | null }> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'Not authenticated.' };

  const { data, error } = await supabase
    .from('jobs')
    .select('description')
    .eq('id', id)
    .eq('user_id', user.id)
    .maybeSingle();
  if (error) return { error: error.message };
  if (!data) return { error: 'Job not found.' };

  return { description: typeof data.description === 'string' ? data.description : null };
}

/**
 * Create a job the user typed in themselves (Spec 11).
 *
 * Deliberately **not** `/api/parse-job`: that route is the extension's ingress —
 * it wants a draft scraped from a page and runs fake-posting heuristics over
 * posting signals. Driving it from our own dashboard would mean fabricating a
 * draft to satisfy a schema built for scraped input, and scoring text the user
 * typed themselves.
 *
 * Runs on the user-scoped client so RLS applies (never the service-role key).
 */
export async function createJob(
  input: unknown,
): Promise<ActionResult & { id?: string; duplicateOf?: DuplicateNotice }> {
  const parsed = JobCreate.safeParse(input);
  if (!parsed.success) return { error: 'Invalid job.' };

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'Not authenticated.' };

  // Spec 18 §6: on manual entry a human *is* watching, so the check runs before
  // the write and the dialog says so inline. "Before the write" is about when the
  // check runs, not about withholding the save — §2 is absolute that a fuzzy
  // match never blocks one, and a person mid-form is the worst possible audience
  // for a save that silently did not happen.
  const match = await detectDuplicate(
    { title: parsed.data.title, company: parsed.data.company, url: parsed.data.url },
    async () => {
      const { data, error } = await supabase
        .from('jobs')
        .select(DUPLICATE_CANDIDATE_COLUMNS)
        .eq('user_id', user.id);
      if (error) throw error;
      return data ?? [];
    },
  );

  const { data, error } = await supabase
    .from('jobs')
    .insert(toCreateInsert(parsed.data, user.id, new Date(), duplicateColumns(match)))
    .select('id')
    .single();

  if (error) {
    // `uniq_jobs_user_url` is a partial unique index over (user_id, url). Without
    // this the user would see a raw Postgres constraint string. Still exact, still
    // hard — unrelated to the fuzzy match above.
    if (error.code === '23505') return { error: DUPLICATE_URL };
    return { error: error.message };
  }

  revalidatePath('/dashboard');
  return {
    id: data.id,
    duplicateOf: match
      ? { id: match.job.id, title: match.job.title, company: match.job.company }
      : undefined,
  };
}

/**
 * Archive a job — hide it from the board without deleting it (Spec 30 §4).
 *
 * The update payload is `{ archived_at }` **only**: it must never include
 * `status`, or the `touch_status_changed_at` trigger fires and resets Spec 10's
 * silence clock on a job the user is simply putting away. Archiving is a view
 * over the store, never a delete — every metric still counts this row.
 */
export async function archiveJob(id: string): Promise<ActionResult> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'Not authenticated.' };

  const { error } = await supabase
    .from('jobs')
    .update({ archived_at: new Date().toISOString() })
    .eq('id', id)
    .eq('user_id', user.id);
  if (error) return { error: error.message };

  revalidatePath('/dashboard');
  return {};
}

/** Restore an archived job to the board (Spec 30 §4.3). */
export async function restoreJob(id: string): Promise<ActionResult> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'Not authenticated.' };

  const { error } = await supabase
    .from('jobs')
    .update({ archived_at: null })
    .eq('id', id)
    .eq('user_id', user.id);
  if (error) return { error: error.message };

  revalidatePath('/dashboard');
  return {};
}

/** Delete a job. */
export async function deleteJob(id: string): Promise<ActionResult> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'Not authenticated.' };

  const { error } = await supabase.from('jobs').delete().eq('id', id).eq('user_id', user.id);
  if (error) return { error: error.message };

  revalidatePath('/dashboard');
  return {};
}
