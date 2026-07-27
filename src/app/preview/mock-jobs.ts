import type { GhostReason, Job, JobStatus } from '@/types/job';
import type { JobEvent } from '@/types/timeline';

/**
 * Mock jobs for the `/preview` UI playground (dev only). Deliberately spans every
 * scenario: all statuses, all ghost bands, salary variants + currencies, every
 * work mode / contract type (incl. nulls), long titles, and 0..many ghost reasons.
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
    id: `11111111-1111-4111-8111-${String(seq).padStart(12, '0')}`,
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
    source: 'extension',
    source_url: 'https://boards.example/jobs/mock',
    created_at: created,
    updated_at: created,
    ...overrides,
  } as Job;

  if (history) {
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
];

/**
 * The `job_events` rows that go with `MOCK_JOBS`, in the order the trigger would
 * have written them. Exported so `/preview` renders the Spec 14 metrics from a
 * real history — thirteen applications, six replies, three silent noes and four
 * still open, which clears every `MIN_SAMPLE` bar so the panel shows numbers
 * rather than three dashes.
 */
export const MOCK_EVENTS: JobEvent[] = EVENTS;
