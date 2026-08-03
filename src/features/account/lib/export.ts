import type { Job } from '@/types/job';
import type { JobEvent, JobNote } from '@/types/timeline';

/**
 * Data-export shaping (Spec 19 §3) — the pure half of the export flow.
 *
 * The *fetch* (four RLS-scoped selects through the user's own session) is
 * untestable glue in `actions.ts`. The *judgement* lives here and is gated:
 * which fields leave the system, how a `null` renders, and how a comma, a quote
 * or a newline inside a job title is escaped so the CSV does not silently
 * corrupt a spreadsheet's columns. A hand-rolled CSV writer with an unescaped
 * `"` is a real bug (Spec 19 §3.2), so it is tested, not trusted.
 */

/**
 * Stamped into every export so a future shape change is legible to anyone
 * re-importing an old file. Bump only on a breaking change to the document.
 */
export const EXPORT_FORMAT_VERSION = 1 as const;

/** The `public.users` profile row — the account's own data (Spec 19 §2). */
export interface ExportProfile {
  id: string;
  email: string;
  display_name: string | null;
  /**
   * The weekly application target (Spec 24 §4). It is the user's own data held on
   * their profile row, so an export that omitted it would be an incomplete Art. 15
   * copy — a column added to `public.users` joins this interface or the export
   * silently stops being complete.
   */
  weekly_application_target: number | null;
  created_at: string;
}

export interface ExportInput {
  profile: ExportProfile;
  jobs: Job[];
  events: JobEvent[];
  notes: JobNote[];
  /** Injected, not read from the clock, so the document is a pure function of its input. */
  now: Date;
}

/**
 * The complete, machine-readable copy (Art. 20 portability). The JSON is the
 * source of truth; the CSV (`jobsToCsv`) is a convenience view of `jobs` only.
 */
export interface ExportDocument {
  exported_at: string;
  format_version: typeof EXPORT_FORMAT_VERSION;
  profile: ExportProfile;
  jobs: Job[];
  events: JobEvent[];
  notes: JobNote[];
}

export function buildExportDocument({ profile, jobs, events, notes, now }: ExportInput): ExportDocument {
  return {
    exported_at: now.toISOString(),
    format_version: EXPORT_FORMAT_VERSION,
    profile,
    // Passed through verbatim: `Job` mirrors `public.jobs` 1:1, so every column
    // (incl. ghost_reasons, alternate_urls, duplicate_*) is already present.
    jobs,
    events,
    notes,
  };
}

/**
 * The flat, spreadsheet-friendly columns of a job. Deliberately not *every*
 * column — the JSON document above is the complete record. Structured fields
 * (`ghost_reasons`) live there; `alternate_urls` is flattened to a space-joined
 * cell here because a job seeker opening this in Excel wants rows they can read,
 * not nested JSON in a cell.
 */
export const JOBS_CSV_COLUMNS = [
  'id',
  'title',
  'company',
  'status',
  'url',
  'source',
  'salary_min',
  'salary_max',
  'currency',
  'work_mode',
  'contract_type',
  'seniority',
  'ghost_score',
  'applied_at',
  'status_changed_at',
  'created_at',
  'updated_at',
  'source_url',
  'alternate_urls',
  'duplicate_of',
  'duplicate_status',
  'next_action_at',
  'archived_at',
  'description',
] as const;

/**
 * RFC 4180 field escaping. A `null`/`undefined` renders **empty**, never the
 * string `"null"`; an array is space-joined; anything containing a comma, a
 * double-quote, a CR or an LF is wrapped in quotes with internal `"` doubled.
 */
export function csvField(value: unknown): string {
  if (value == null) return '';
  const raw = Array.isArray(value) ? value.join(' ') : String(value);
  if (/[",\r\n]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

/**
 * The `jobs` table as CSV. Records are separated by CRLF (RFC 4180); a field
 * that itself contains a newline is quoted, so a description spanning lines
 * stays inside one cell rather than fracturing the row.
 */
export function jobsToCsv(jobs: Job[]): string {
  const header = JOBS_CSV_COLUMNS.join(',');
  const rows = jobs.map((job) =>
    JOBS_CSV_COLUMNS.map((col) => csvField((job as Record<string, unknown>)[col])).join(','),
  );
  return [header, ...rows].join('\r\n');
}
