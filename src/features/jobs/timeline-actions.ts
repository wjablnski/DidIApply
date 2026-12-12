'use server';

import { revalidatePath } from 'next/cache';

import { createSupabaseServerClient } from '@/lib/supabase/server';
import { JobEvent, JobNote, NoteInput } from '@/types/timeline';

/**
 * Timeline reads and note mutations (Spec 13).
 *
 * Everything runs on the **user-scoped** client so RLS applies — `job_events` is
 * select-only to clients by policy, and notes are readable/writable only by their
 * author. Excluded from the unit gate (needs a live session); the judgement lives
 * in `lib/timeline.ts`.
 */

export interface TimelineResult {
  events?: JobEvent[];
  notes?: JobNote[];
  error?: string;
}

export interface NoteResult {
  error?: string;
}

/** One job's history and notes, oldest-first from the DB; the view sorts. */
export async function loadTimeline(jobId: string): Promise<TimelineResult> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'Not authenticated.' };

  const [events, notes] = await Promise.all([
    supabase
      .from('job_events')
      .select('id, job_id, type, from_status, to_status, automatic, created_at')
      .eq('job_id', jobId)
      .order('created_at', { ascending: true }),
    supabase
      .from('job_notes')
      .select('id, job_id, body, created_at, updated_at')
      .eq('job_id', jobId)
      .order('created_at', { ascending: false }),
  ]);

  if (events.error || notes.error) {
    return { error: events.error?.message ?? notes.error?.message };
  }

  // Validated at the DB egress boundary like every other read (Spec 04 §7).
  return {
    events: JobEvent.array().parse(events.data ?? []),
    notes: JobNote.array().parse(notes.data ?? []),
  };
}

export async function addNote(jobId: string, body: unknown): Promise<NoteResult> {
  const parsed = NoteInput.safeParse({ body });
  if (!parsed.success) return { error: 'Invalid note.' };

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'Not authenticated.' };

  // `user_id` is set from the session, never from the client — the insert policy
  // checks it, so a forged value would be rejected, but not sending one at all is
  // the clearer contract.
  const { error } = await supabase
    .from('job_notes')
    .insert({ job_id: jobId, user_id: user.id, body: parsed.data.body });
  if (error) return { error: error.message };

  revalidatePath('/dashboard');
  return {};
}

export async function updateNote(id: string, body: unknown): Promise<NoteResult> {
  const parsed = NoteInput.safeParse({ body });
  if (!parsed.success) return { error: 'Invalid note.' };

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'Not authenticated.' };

  const { error } = await supabase
    .from('job_notes')
    .update({ body: parsed.data.body, updated_at: new Date().toISOString() })
    .eq('id', id)
    .eq('user_id', user.id);
  if (error) return { error: error.message };

  revalidatePath('/dashboard');
  return {};
}

export async function deleteNote(id: string): Promise<NoteResult> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'Not authenticated.' };

  const { error } = await supabase.from('job_notes').delete().eq('id', id).eq('user_id', user.id);
  if (error) return { error: error.message };

  revalidatePath('/dashboard');
  return {};
}
