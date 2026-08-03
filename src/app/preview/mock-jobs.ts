import { BoardJob, type GhostReason, type Job, type JobStatus } from '@/types/job';
import type { JobEvent } from '@/types/timeline';

/**
 * Mock jobs for the `/preview` UI playground (dev only). Deliberately spans every
 * scenario: all statuses, all ghost bands, salary variants + currencies, every
 * work mode / contract type / seniority / source (incl. nulls), every duplicate
 * verdict, long titles, and 0..many ghost reasons.
 *
 * That claim used to be a comment. It is now **enforced** by
 * `mock-jobs.test.ts`, which iterates the exported enum arrays in
 * `@/types/job` rather than listing values — so adding a new enum member or a
 * new required column fails the suite here, in this file, instead of silently
 * shrinking what the a11y gate audits (Spec 22 §5).
 */

const r = (code: string, label: string, weight: number, severity: GhostReason['severity']): GhostReason => ({
  code,
  label,
  weight,
  severity,
});

const USER = '00000000-0000-4000-8000-000000000000';
let seq = 0;

/**
 * A mock job's id, derived from its position in `MOCK_JOBS`.
 *
 * Exposed as a function rather than inlined because the duplicate fixtures have
 * to point `duplicate_of` at another row, and a hand-typed uuid there would rot
 * the moment a row is inserted above it.
 */
const jobId = (n: number): string => `11111111-1111-4111-8111-${String(n).padStart(12, '0')}`;

/**
 * A timestamp `days` before now, for the silence timer (Spec 10).
 *
 * Relative rather than fixed so each stage stays pinned as real time passes —
 * a hardcoded date would drift every card into `ghosted_likely` and the a11y
 * gate would stop auditing the `quiet` and `stale` treatments entirely. Only
 * ever evaluated on the server (this module is imported by a Server Component),
 * so it cannot desynchronise hydration.
 */
const daysAgo = (days: number): string =>
  new Date(Date.now() - days * 86_400_000).toISOString();

let eventSeq = 0;
const EVENTS: JobEvent[] = [];
const eventId = (): string => `22222222-2222-4222-8222-${String((eventSeq += 1)).padStart(12, '0')}`;

/**
 * The history the Phase 17 trigger would have written for one application: the
 * move into `applied`, and — when `response` is given — the first move back out
 * of it. Without a `response` the application is still pending, which is what
 * Spec 14 §3 keeps out of the rate's denominator.
 *
 * Given rather than derived, because a card's current status says nothing about
 * *when* it got there — and the whole point of the timeline is that it does.
 */
type MockHistory = {
  appliedDaysAgo: number;
  response?: { daysAgo: number; to: JobStatus };
};

function mock(overrides: Partial<Job>, history?: MockHistory): Job {
  seq += 1;
  const created = new Date(Date.UTC(2026, 6, 9, 12, 0, 0) - seq * 3_600_000).toISOString();
  const job = {
    id: jobId(seq),
    user_id: USER,
    title: 'Software Engineer',
    company: 'Acme Corp',
    salary_min: null,
    salary_max: null,
    currency: null,
    work_mode: null,
    contract_type: null,
    description: null,
    status: 'saved',
    url: null,
    ghost_score: 0,
    ghost_reasons: [],
    duplicate_of: null,
    duplicate_status: null,
    alternate_urls: [],
    next_action_at: null,
    archived_at: null,
    source: 'extension',
    source_url: 'https://boards.example/jobs/mock',
    created_at: created,
    updated_at: created,
    ...overrides,
  } as Job;

  if (history) {
    // The trigger's opening row. Dated a day before the application rather than
    // at `created_at`, which is a fixed instant and would land *after* an
    // application made 70 days ago — an out-of-order timeline in the one place
    // the timeline is on display.
    EVENTS.push({
      id: eventId(),
      job_id: job.id,
      type: 'created',
      from_status: null,
      to_status: 'saved',
      created_at: daysAgo(history.appliedDaysAgo + 1),
    });
    EVENTS.push({
      id: eventId(),
      job_id: job.id,
      type: 'applied',
      from_status: 'saved',
      to_status: 'applied',
      created_at: daysAgo(history.appliedDaysAgo),
    });
    if (history.response) {
      EVENTS.push({
        id: eventId(),
        job_id: job.id,
        type: 'status_changed',
        from_status: 'applied',
        to_status: history.response.to,
        created_at: daysAgo(history.response.daysAgo),
      });
    }
  }

  return job;
}

export const MOCK_JOBS: Job[] = [
  // saved
  mock({
    title: 'Senior Full-Stack Engineer (React / Node) — Platform Team',
    company: 'Northwind Labs',
    status: 'saved',
    seniority: 'senior',
    work_mode: 'remote',
    contract_type: 'full_time',
    salary_min: 120000,
    salary_max: 160000,
    currency: 'USD',
    url: 'https://boards.example/jobs/1',
    description: 'Own the platform APIs end to end.',
    ghost_score: 8,
    ghost_reasons: [r('no_salary_disclosed', 'No salary disclosed', 8, 'low')],
  }),
  mock({
    title: 'Data Analyst',
    company: 'Globex',
    status: 'saved',
    work_mode: 'on_site',
    contract_type: 'contract',
    ghost_score: 22,
  }),
  mock({
    title: 'Backend Engineer',
    company: 'Hooli',
    status: 'saved',
    work_mode: 'hybrid',
    contract_type: 'full_time',
    salary_min: 14000,
    currency: 'PLN',
    ghost_score: 48,
    ghost_reasons: [
      r('stale_posting', 'Posted over 30 days ago', 20, 'medium'),
      r('high_applicant_count', 'Unusually high applicant count', 10, 'low'),
      r('vague_description', 'Vague, boilerplate description', 15, 'medium'),
    ],
  }),

  // applied
  mock(
    {
      title: 'Growth Marketing Lead',
      company: 'Initech',
      status: 'applied',
      seniority: 'mid',
      work_mode: 'remote',
      contract_type: 'full_time',
      salary_min: 90000,
      salary_max: 110000,
      currency: 'EUR',
      url: 'https://boards.example/jobs/4',
      ghost_score: 12,
      // 16 days silent → `quiet` (neutral marker).
      status_changed_at: daysAgo(16),
    },
    { appliedDaysAgo: 16 },
  ),
  mock(
    {
      title: 'ML Engineer (Computer Vision)',
      company: 'Stark Industries',
      status: 'applied',
      work_mode: 'hybrid',
      contract_type: 'internship',
      salary_max: 6000,
      currency: 'USD',
      ghost_score: 72,
      ghost_reasons: [
        r('evergreen_language', 'Evergreen "always hiring" language', 20, 'high'),
        r('reposted_frequently', 'Reposted repeatedly', 25, 'high'),
        r('data_harvest_signals', 'Possible data-harvesting signals', 22, 'high'),
      ],
      // 41 days silent → `ghosted_likely`, so /preview exercises the risk tokens
      // and the "Move to Ghosted" action in the detail dialog.
      status_changed_at: daysAgo(41),
    },
    { appliedDaysAgo: 41 },
  ),

  // manual entry — no posting was scraped, so there is nothing to score. The
  // badge must say "not assessed", never a green "Clear" (Spec 11 §3.1).
  mock(
    {
      title: 'Platform Engineer (referral)',
      company: 'Kettle & Co',
      status: 'applied',
      source: 'manual',
      salary_min: 16000,
      salary_max: 22000,
      currency: 'PLN',
      work_mode: 'remote',
      status_changed_at: daysAgo(4),
    },
    { appliedDaysAgo: 4 },
  ),

  // interviewing
  mock(
    {
      title: 'Product Designer',
      company: 'Wonka Industries',
      status: 'interviewing',
      seniority: 'mid',
      work_mode: 'on_site',
      contract_type: 'full_time',
      salary_min: 11000,
      salary_max: 15000,
      currency: 'PLN',
      url: 'https://boards.example/jobs/6',
      ghost_score: 5,
      // 2 days in — the control case: no marker at all.
      status_changed_at: daysAgo(2),
      // An upcoming interview (Spec 30 §3): a future `next_action_at`, so
      // /preview exercises the "in N days" label, not only "overdue".
      next_action_at: daysAgo(-5),
    },
    // A slow reply (10 days) that still became an interview — the median has to
    // be dragged by something, or the p75 beside it never earns its place.
    { appliedDaysAgo: 12, response: { daysAgo: 2, to: 'interviewing' } },
  ),
  mock(
    {
      title: 'QA Engineer',
      company: 'Umbrella',
      status: 'interviewing',
      seniority: 'mid',
      work_mode: 'hybrid',
      contract_type: 'part_time',
      ghost_score: 38,
      ghost_reasons: [r('stale_posting', 'Posted over 30 days ago', 20, 'medium')],
      // 16 days post-interview → `stale` on the stricter interviewing scale, where
      // the same elapsed time is only `quiet` for an application.
      status_changed_at: daysAgo(16),
      // An overdue next action (Spec 30 §3): the date has already passed, so
      // /preview exercises the "overdue" weight rather than a countdown.
      next_action_at: daysAgo(3),
    },
    { appliedDaysAgo: 20, response: { daysAgo: 16, to: 'interviewing' } },
  ),

  // offer
  mock(
    {
      title: 'Staff Frontend Engineer',
      company: 'Pied Piper',
      status: 'offer',
      seniority: 'senior',
      work_mode: 'remote',
      contract_type: 'full_time',
      salary_min: 150000,
      salary_max: 190000,
      currency: 'USD',
      url: 'https://boards.example/jobs/8',
      ghost_score: 0,
    },
    { appliedDaysAgo: 30, response: { daysAgo: 27, to: 'offer' } },
  ),

  // rejected
  mock(
    {
      title: 'DevOps Specialist',
      company: 'A Very Long Company Name That Should Truncate Nicely Ltd.',
      status: 'rejected',
      seniority: 'senior',
      work_mode: 'remote',
      contract_type: 'temporary',
      salary_min: 80000,
      currency: 'USD',
      ghost_score: 55,
      ghost_reasons: [
        r('mismatched_company', 'Title/company/domain mismatch', 12, 'medium'),
        r('vague_description', 'Vague, boilerplate description', 15, 'medium'),
        r('high_applicant_count', 'Unusually high applicant count', 10, 'low'),
      ],
    },
    { appliedDaysAgo: 25, response: { daysAgo: 24, to: 'rejected' } },
  ),
  mock(
    {
      title: 'Site Reliability Engineer',
      company: 'Cyberdyne Systems',
      status: 'rejected',
      seniority: 'senior',
      work_mode: 'remote',
      contract_type: 'full_time',
      salary_min: 130000,
      salary_max: 165000,
      currency: 'USD',
      ghost_score: 18,
      // A tidied-away rejection (Spec 30 §4): archived, but still counted in
      // every metric and hidden from the board and its column count by default.
      archived_at: daysAgo(10),
    },
    { appliedDaysAgo: 35, response: { daysAgo: 28, to: 'rejected' } },
  ),
  mock(
    {
      title: 'Technical Writer',
      company: 'Soylent',
      status: 'rejected',
      seniority: 'senior',
      work_mode: 'remote',
      contract_type: 'contract',
      ghost_score: 31,
      ghost_reasons: [r('vague_description', 'Vague, boilerplate description', 15, 'medium')],
    },
    { appliedDaysAgo: 18, response: { daysAgo: 16, to: 'rejected' } },
  ),

  // ghosted
  mock(
    {
      title: 'Recruiting Coordinator (URGENT!!! apply now)',
      company: 'Shadow Staffing',
      status: 'ghosted',
      seniority: 'senior',
      work_mode: 'remote',
      contract_type: 'full_time',
      url: 'https://boards.example/jobs/10',
      ghost_score: 90,
      ghost_reasons: [
        r('evergreen_language', 'Evergreen "always hiring" language', 20, 'high'),
        r('data_harvest_signals', 'Possible data-harvesting signals', 22, 'high'),
        r('reposted_frequently', 'Reposted repeatedly', 25, 'high'),
        r('stale_posting', 'Posted over 30 days ago', 20, 'medium'),
        r('no_salary_disclosed', 'No salary disclosed', 8, 'low'),
      ],
    },
    // Marked ghosted by the user 50 days after applying — a silent "no", which
    // counts as resolved without ever producing a response time.
    { appliedDaysAgo: 60, response: { daysAgo: 10, to: 'ghosted' } },
  ),
  mock(
    {
      title: 'Sales Development Rep',
      company: 'Vandelay',
      status: 'ghosted',
      work_mode: 'remote',
      ghost_score: 42,
      ghost_reasons: [r('reposted_frequently', 'Reposted repeatedly', 25, 'high')],
    },
    { appliedDaysAgo: 50, response: { daysAgo: 5, to: 'ghosted' } },
  ),
  mock(
    {
      title: 'Support Engineer',
      company: 'Tyrell Corp',
      status: 'ghosted',
      seniority: 'mid',
      work_mode: 'remote',
      contract_type: 'full_time',
      ghost_score: 64,
      ghost_reasons: [
        r('stale_posting', 'Posted over 30 days ago', 20, 'medium'),
        r('evergreen_language', 'Evergreen "always hiring" language', 20, 'high'),
      ],
    },
    { appliedDaysAgo: 70, response: { daysAgo: 12, to: 'ghosted' } },
  ),

  // one more live application, so the pending count beside the rate is not a
  // rounding artefact of a single card
  mock(
    {
      title: 'Solutions Architect',
      company: 'Massive Dynamic',
      status: 'applied',
      seniority: 'mid',
      work_mode: 'remote',
      contract_type: 'full_time',
      salary_min: 200,
      currency: 'EUR',
      ghost_score: 26,
      status_changed_at: daysAgo(9),
    },
    { appliedDaysAgo: 9 },
  ),

  // --- Duplicates (Spec 18) + the seniorities nothing above reaches -----------
  //
  // All four sit in `saved` with no history on purpose: they exist to render the
  // duplicate panel and the remaining `Seniority` badges, and a status of
  // `applied` without an `applied` event is not an application at all (Spec 14
  // §3) — it would quietly move the metrics this fixture set also has to pin.
  //
  // The pairs read newer → older, which is the direction `duplicate_of` points:
  // `mock()` ages each row by an hour, so a row appended *below* another is the
  // older card.

  // suspected — the only state that renders the panel and its three verdicts.
  mock({
    title: 'Frontend Developer (React)',
    company: 'Netguru',
    status: 'saved',
    seniority: 'junior',
    work_mode: 'remote',
    contract_type: 'full_time',
    salary_min: 12000,
    salary_max: 17000,
    currency: 'PLN',
    url: 'https://boards.example/jobs/17',
    ghost_score: 14,
    duplicate_of: jobId(18),
    duplicate_status: 'suspected',
  }),
  mock({
    title: 'Frontend Developer',
    company: 'Netguru sp. z o.o.',
    status: 'saved',
    seniority: 'intern',
    work_mode: 'hybrid',
    contract_type: 'internship',
    url: 'https://nofluff.example/jobs/17',
    ghost_score: 11,
  }),

  // dismissed, "keep both" — the verdict that clears the suspicion and KEEPS the
  // link, as distinct from "not a duplicate", which also nulls `duplicate_of`.
  mock({
    title: 'Head of Engineering',
    company: 'Comarch',
    status: 'saved',
    seniority: 'lead',
    // Explicitly unknown: the "no work mode" badge treatment had no coverage at
    // all until the drift guard asked for it.
    work_mode: null,
    contract_type: 'full_time',
    salary_min: 30000,
    currency: 'PLN',
    ghost_score: 6,
    duplicate_of: jobId(20),
    duplicate_status: 'dismissed',
  }),

  // merged — the surviving winner, which is the only row that carries a second
  // URL. Without one, nothing in the preview renders `alternate_urls` at all.
  mock({
    title: 'Head of Engineering (Kraków)',
    company: 'Comarch S.A.',
    status: 'saved',
    seniority: 'lead',
    work_mode: 'on_site',
    contract_type: 'full_time',
    url: 'https://boards.example/jobs/20',
    alternate_urls: ['https://theprotocol.example/jobs/20-duplicate'],
    duplicate_status: 'merged',
    ghost_score: 9,
  }),
];

/**
 * The `job_events` rows that go with `MOCK_JOBS`, in the order the trigger would
 * have written them. Exported so `/preview` renders the Spec 14 metrics from a
 * real history — thirteen applications, six replies, three silent noes and four
 * still open, which clears every `MIN_SAMPLE` bar so the panel shows numbers
 * rather than three dashes.
 */
export const MOCK_EVENTS: JobEvent[] = EVENTS;

/* -------------------------------------------------------------------------- */
/* The large-board path (Spec 23 §4.5)                                        */
/* -------------------------------------------------------------------------- */

/**
 * The most cards `?rows=` will build per column.
 *
 * A ceiling rather than a validation error: the knob exists to exercise the
 * virtualized branch, and a mistyped `?rows=999999` should give a big board, not
 * a hung dev server building six million objects.
 */
export const MAX_PREVIEW_ROWS = 500;

/**
 * Read the `?rows=` knob. `null` means "leave the fixtures alone", which is what
 * every other visit to `/preview` gets — including the a11y gate's.
 *
 * `0` is a real value, not an unusable one (Spec 26 §3.5): it is how the empty
 * board reaches the axe gate at all. `/preview` always renders fixtures, so
 * without `?rows=0` the first screen of the product is in no SSR output the gate
 * audits. Negative, blank, non-numeric and repeated values still narrow to
 * `null` — the knob is untrusted input and never throws.
 */
export function clampPreviewRows(raw: string | string[] | undefined): number | null {
  if (typeof raw !== 'string' || raw.trim() === '') return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.min(Math.floor(n), MAX_PREVIEW_ROWS);
}

/**
 * Repeat the mock set until **every column** holds `perColumn` cards.
 *
 * Per column rather than in total, because the thing under test is a *column*
 * long enough to virtualize (Spec 23 §4.5 asks for a 400-card column, and a
 * total spread over six statuses would give six short ones).
 *
 * The copies are filler and say so: a numbered title (so an e2e can name the
 * last card), a fresh id, no duplicate verdict — a copy must not claim to be a
 * duplicate of a row that was itself copied — and no `job_events`, so the Spec 14
 * metrics stay the fixture's rather than being diluted by 2 400 non-applications.
 *
 * `created_at` walks backwards from older than every original, and `position`
 * is null, so the board's own comparator lays the column out in exactly this
 * order: originals first, then copy 1, 2, 3… That is what makes "scroll to the
 * bottom and find the last card" a stable assertion.
 */
export function inflateJobs(jobs: Job[], perColumn: number): Job[] {
  const out: Job[] = [];
  const byStatus = new Map<JobStatus, Job[]>();
  for (const job of jobs) {
    const group = byStatus.get(job.status);
    if (group) group.push(job);
    else byStatus.set(job.status, [job]);
  }

  let copy = 0;
  for (const group of byStatus.values()) {
    out.push(...group.slice(0, perColumn));
    for (let i = group.length; i < perColumn; i += 1) {
      const source = group[i % group.length];
      copy += 1;
      // Older than every original (the oldest sits at base − 20 h) and older with
      // each step, so `effectivePosition`'s `-created_at` scale keeps them in
      // order without inventing a `position`.
      const at = new Date(Date.UTC(2026, 6, 8, 12, 0, 0) - copy * 60_000).toISOString();
      out.push({
        ...source,
        id: jobId(1000 + copy),
        title: `${source.title} #${i + 1}`,
        position: null,
        duplicate_of: null,
        duplicate_status: null,
        alternate_urls: [],
        // A copy is filler for scale, not a second archived/scheduled job — nulled
        // so a large board doesn't fabricate a flood of archived or dated cards.
        next_action_at: null,
        archived_at: null,
        created_at: at,
        updated_at: at,
      });
    }
  }

  return out;
}

/**
 * What `/preview` hands the shell: the board's rows and the posting texts, split
 * the way the real dashboard splits them (Spec 23 §3.2/§3.3).
 *
 * `BoardJob.parse` is the same call that strips `description` off a database row,
 * so the playground holds exactly what the product holds — otherwise the a11y
 * gate and the e2e suite would be auditing a board that renders nowhere else.
 * Both halves are plain serializable data because they cross the RSC boundary;
 * the loader itself is built on the client, since a function cannot.
 */
export function previewBoard(rows: number | null): {
  jobs: BoardJob[];
  descriptions: Record<string, string | null>;
} {
  const source = rows == null ? MOCK_JOBS : inflateJobs(MOCK_JOBS, rows);
  return {
    jobs: source.map((job) => BoardJob.parse(job)),
    descriptions: Object.fromEntries(source.map((job) => [job.id, job.description])),
  };
}
