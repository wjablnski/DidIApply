import type { GhostReason, Job } from '@/types/job';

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

function mock(overrides: Partial<Job>): Job {
  seq += 1;
  const created = new Date(Date.UTC(2026, 6, 9, 12, 0, 0) - seq * 3_600_000).toISOString();
  return {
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
    source_url: 'https://boards.example/jobs/mock',
    created_at: created,
    updated_at: created,
    ...overrides,
  } as Job;
}

export const MOCK_JOBS: Job[] = [
  // saved
  mock({
    title: 'Senior Full-Stack Engineer (React / Node) — Platform Team',
    company: 'Northwind Labs',
    status: 'saved',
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
  mock({
    title: 'Growth Marketing Lead',
    company: 'Initech',
    status: 'applied',
    work_mode: 'remote',
    contract_type: 'full_time',
    salary_min: 90000,
    salary_max: 110000,
    currency: 'EUR',
    url: 'https://boards.example/jobs/4',
    ghost_score: 12,
    // 16 days silent → `quiet` (neutral marker).
    status_changed_at: daysAgo(16),
  }),
  mock({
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
  }),

  // manual entry — no posting was scraped, so there is nothing to score. The
  // badge must say "not assessed", never a green "Clear" (Spec 11 §3.1).
  mock({
    title: 'Platform Engineer (referral)',
    company: 'Kettle & Co',
    status: 'applied',
    source: 'manual',
    salary_min: 16000,
    salary_max: 22000,
    currency: 'PLN',
    work_mode: 'remote',
    status_changed_at: daysAgo(4),
  }),

  // interviewing
  mock({
    title: 'Product Designer',
    company: 'Wonka Industries',
    status: 'interviewing',
    work_mode: 'on_site',
    contract_type: 'full_time',
    salary_min: 11000,
    salary_max: 15000,
    currency: 'PLN',
    url: 'https://boards.example/jobs/6',
    ghost_score: 5,
    // 2 days in — the control case: no marker at all.
    status_changed_at: daysAgo(2),
  }),
  mock({
    title: 'QA Engineer',
    company: 'Umbrella',
    status: 'interviewing',
    work_mode: 'hybrid',
    contract_type: 'part_time',
    ghost_score: 38,
    ghost_reasons: [r('stale_posting', 'Posted over 30 days ago', 20, 'medium')],
    // 16 days post-interview → `stale` on the stricter interviewing scale, where
    // the same elapsed time is only `quiet` for an application.
    status_changed_at: daysAgo(16),
  }),

  // offer
  mock({
    title: 'Staff Frontend Engineer',
    company: 'Pied Piper',
    status: 'offer',
    work_mode: 'remote',
    contract_type: 'full_time',
    salary_min: 150000,
    salary_max: 190000,
    currency: 'USD',
    url: 'https://boards.example/jobs/8',
    ghost_score: 0,
  }),

  // rejected
  mock({
    title: 'DevOps Specialist',
    company: 'A Very Long Company Name That Should Truncate Nicely Ltd.',
    status: 'rejected',
    contract_type: 'temporary',
    salary_min: 80000,
    currency: 'USD',
    ghost_score: 55,
    ghost_reasons: [
      r('mismatched_company', 'Title/company/domain mismatch', 12, 'medium'),
      r('vague_description', 'Vague, boilerplate description', 15, 'medium'),
      r('high_applicant_count', 'Unusually high applicant count', 10, 'low'),
    ],
  }),

  // ghosted
  mock({
    title: 'Recruiting Coordinator (URGENT!!! apply now)',
    company: 'Shadow Staffing',
    status: 'ghosted',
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
  }),
  mock({
    title: 'Sales Development Rep',
    company: 'Vandelay',
    status: 'ghosted',
    ghost_score: 42,
    ghost_reasons: [r('reposted_frequently', 'Reposted repeatedly', 25, 'high')],
  }),
];
