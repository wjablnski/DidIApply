'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';

import { createSupabaseServerClient } from '@/lib/supabase/server';
import { createSupabaseServiceRoleClient } from '@/lib/supabase/service-role';
import { clientIpFrom } from '@/features/security/client-ip';
import { POLICIES, subjectForIp, subjectForUser } from '@/features/security/policies';
import { enforceAll } from '@/features/security/rate-limit';
import { supabaseRateLimitStore } from '@/features/security/store';
import { recordRateLimitFailOpen } from '@/features/observability/record-failure';
import type { Job } from '@/types/job';
import type { JobEvent, JobNote } from '@/types/timeline';
import {
  buildExportDocument,
  jobsToCsv,
  type ExportProfile,
} from './lib/export';
import { emailConfirmationMatches } from './lib/delete-confirm';

/**
 * Data-rights Server Actions (Spec 19) — export and account deletion.
 *
 * These are the untestable glue (§3.2): the fetch, the privileged delete, the
 * redirect. The *judgement* — how the export is shaped and escaped, and whether a
 * typed value authorises the delete — lives in the gated `lib/` modules they call.
 */

// --- Export (Arts. 15 & 20) --------------------------------------------------

export type ExportResult =
  | { ok: true; json: string; csv: string; filename: string }
  | { ok: false; error: string };

/**
 * Assemble the user's complete, portable copy (Spec 19 §3).
 *
 * Every read goes through the **user's own** authenticated client, so RLS
 * (`user_id = auth.uid()`) is the boundary — the assembler never sees a row that
 * is not the caller's, because the query never returns one. No `user_id` is taken
 * from the request; the session is the identity, as everywhere else.
 *
 * Nothing is persisted to produce the export: it is a one-shot response, so an
 * export never itself becomes data we hold.
 */
export async function exportUserData(): Promise<ExportResult> {
  const t = await getTranslations('settings');
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: t('export.error') };

  const [profileRes, jobsRes, eventsRes, notesRes] = await Promise.all([
    supabase
      .from('users')
      .select('id, email, display_name, weekly_application_target, created_at')
      .eq('id', user.id)
      .single(),
    supabase.from('jobs').select('*').eq('user_id', user.id).order('created_at', { ascending: true }),
    supabase
      .from('job_events')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: true }),
    supabase
      .from('job_notes')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: true }),
  ]);

  // The profile row should always exist (the auth trigger writes it), but if a
  // read hiccups, synthesise from the verified session rather than fail the export.
  const profile: ExportProfile = profileRes.data ?? {
    id: user.id,
    email: user.email ?? '',
    display_name: null,
    weekly_application_target: null,
    created_at: user.created_at,
  };

  const jobs = (jobsRes.data ?? []) as Job[];
  const now = new Date();
  const document = buildExportDocument({
    profile,
    jobs,
    events: (eventsRes.data ?? []) as JobEvent[],
    notes: (notesRes.data ?? []) as JobNote[],
    now,
  });

  const stamp = now.toISOString().slice(0, 10);
  return {
    ok: true,
    json: JSON.stringify(document, null, 2),
    csv: jobsToCsv(jobs),
    filename: `didiapply-export-${stamp}`,
  };
}

// --- Deletion (Art. 17) ------------------------------------------------------

export interface DeleteAccountState {
  error?: string;
}

/**
 * Irreversibly delete the account and everything that belongs to it (Spec 19 §4).
 *
 * The id deleted is **always** `auth.getUser().id` from the verified session —
 * **never** a value from the request body. An action that accepted an id would be
 * an account-deletion oracle for the whole user table (§4.1). The typed-email
 * confirmation is a deliberate-intent gate, not the security boundary; the session
 * is.
 *
 * Deletion cascades from `auth.users` down through `public.users` → `jobs` →
 * `job_events` + `job_notes` in one transaction (the FKs are `on delete cascade`),
 * so this never hand-deletes child rows — a second write path that could orphan.
 */
export async function deleteAccount(
  _prev: DeleteAccountState,
  formData: FormData,
): Promise<DeleteAccountState> {
  const t = await getTranslations('settings');
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  // An authenticated destructive endpoint, so it is rate-limited like the rest
  // (Spec 19 §4.3): by IP and by user. Fail-open, and the fail-open is recorded.
  const gate = await enforceAll(
    [
      { policy: POLICIES.accountDeleteIp, subject: subjectForIp(clientIpFrom(await headers())) },
      { policy: POLICIES.accountDeleteUser, subject: subjectForUser(user.id) },
    ],
    supabaseRateLimitStore,
    (policyName) => void recordRateLimitFailOpen(policyName),
  );
  if (!gate.allowed) return { error: t('danger.rateLimited') };

  // The typed confirmation must match the session's own email. The account email
  // is the server-verified `user.email`, never anything from the form except the
  // value being checked against it.
  const typed = String(formData.get('confirmEmail') ?? '');
  if (!emailConfirmationMatches(typed, user.email ?? '')) {
    return { error: t('danger.confirmMismatch') };
  }

  // The one sanctioned service-role write in the codebase (Spec 19 §4.1): a single
  // `auth.admin.deleteUser`, id bound to the session. Constructed here, server-side
  // only, never imported anywhere that reaches the browser.
  const admin = createSupabaseServiceRoleClient();
  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) return { error: t('danger.error') };

  // Clear the now-dangling session cookie, then land on the public page. signOut
  // may error against the just-deleted user; the cookie is cleared regardless.
  try {
    await supabase.auth.signOut();
  } catch {
    // ignore — the account is already gone.
  }

  redirect('/?account=deleted');
}
