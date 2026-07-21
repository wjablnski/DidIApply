'use client';

import { useTranslations } from 'next-intl';

import { isGhostRuleCode } from '../rules';

/**
 * A ghost reason, in the reader's language.
 *
 * Reasons are scored server-side and **persisted with an English `label`** — that
 * label is a record of why the score came out as it did, not display copy. Every
 * call site was rendering it raw, so a Polish user read "No salary disclosed" on
 * an otherwise Polish page.
 *
 * The code is the stable identity, so translation happens by code at render time.
 * A code this build does not recognise (a row written by an older or newer
 * deployment) falls back to the stored label — stale English beats a raw key.
 */
export function GhostReasonText({ reason }: { reason: { code: string; label: string } }) {
  const t = useTranslations('job.ghostReason');
  return <>{isGhostRuleCode(reason.code) ? t(reason.code) : reason.label}</>;
}
