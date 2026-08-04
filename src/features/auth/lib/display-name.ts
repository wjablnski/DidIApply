/**
 * Resolves a display name from an OAuth identity's user metadata (Spec 31 §4.1).
 *
 * Providers disagree on where a name lives: Google returns both `full_name` and
 * `name`; GitHub returns `name` (which can be `null` for an account that never
 * set one) plus `user_name`; Facebook returns only `name`. Rather than branch
 * per provider, every shape funnels through one priority order, with the
 * account's own email local-part as the last resort — the one case a lookup
 * table could silently satisfy with `undefined` and leave the dashboard header
 * blank.
 */
function firstNonEmptyString(...values: unknown[]): string | undefined {
  for (const value of values) {
    if (typeof value === 'string' && value.trim().length > 0) return value.trim();
  }
  return undefined;
}

export function resolveDisplayName(
  metadata: Record<string, unknown> | null | undefined,
  email: string,
): string {
  const meta = metadata ?? {};
  const fromMetadata = firstNonEmptyString(meta.full_name, meta.name, meta.user_name);
  if (fromMetadata) return fromMetadata;

  const localPart = firstNonEmptyString(email.split('@')[0]);
  return localPart ?? email;
}
