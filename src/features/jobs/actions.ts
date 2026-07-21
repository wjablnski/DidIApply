'use server';

import { revalidatePath } from 'next/cache';

import { createSupabaseServerClient } from '@/lib/supabase/server';
import { JobStatus, JobUpdate } from '@/types/job';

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

/** Edit a job's fields from the detail dialog. */
export async function updateJob(id: string, patch: unknown): Promise<ActionResult> {
  const parsed = JobUpdate.safeParse(patch);
  if (!parsed.success) return { error: 'Invalid job update.' };

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'Not authenticated.' };

  const { error } = await supabase
    .from('jobs')
    .update(parsed.data)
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
