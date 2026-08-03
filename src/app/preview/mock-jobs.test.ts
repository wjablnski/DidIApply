import { describe, expect, it } from 'vitest';

import {
  CONTRACT_TYPES,
  DUPLICATE_STATUSES,
  GHOST_BANDS,
  Job,
  JOB_SOURCES,
  JOB_STATUSES,
  SENIORITIES,
  WORK_MODES,
  ghostBand,
} from '@/types/job';
import { JOB_EVENT_TYPES, JobEvent } from '@/types/timeline';
import { silenceOf, type SilenceStage } from '@/features/jobs/lib/silence';
import { classifyApplication } from '@/features/analytics/time-stats';

import { compareForBoard } from '@/features/jobs/lib/ordering';

import {
  clampPreviewRows,
  inflateJobs,
  MAX_PREVIEW_ROWS,
  MOCK_EVENTS,
  MOCK_JOBS,
  previewBoard,
} from './mock-jobs';

/**
 * The `/preview` drift guard (Spec 22 §5, backlog 5.4).
 *
 * `/preview` is the a11y gate's ONLY route to the board — the real dashboard
 * needs a Supabase session the e2e run does not have. Keeping it in step with
 * the product has been a sentence in Spec 05 asking a human to remember.
 *
 * ## What this guards, and what it deliberately does not
 *
 * **Layout drift is already impossible**: `/preview` and `/dashboard` render the
 * *same* `DashboardShell` with the same props, so a new panel appears in both or
 * neither. There is nothing to assert there, and a snapshot of the page would
 * only fail on every intentional change until reviewers stopped reading it.
 *
 * What does not transfer is **data**. `MOCK_JOBS` is hand-written, so a seventh
 * `JobStatus`, a sixth `ContractType` or a new required column reaches the
 * dashboard from Postgres and never reaches the preview at all — leaving the
 * suite green while the gate audits a board the product no longer resembles.
 *
 * Every assertion below therefore iterates an **exported const array** instead of
 * listing values. That is the whole design: the guard has to fail on *addition*,
 * because addition is when the drift happens.
 */

describe('MOCK_JOBS covers every enum the board renders', () => {
  it.each(JOB_STATUSES)('has at least one job in %s', (status) => {
    expect(MOCK_JOBS.some((job) => job.status === status)).toBe(true);
  });

  it.each(GHOST_BANDS)('produces a %s ghost band', (band) => {
    // Scored rows only: a manual job is "not assessed" and its zero is not a
    // `clear` verdict (Spec 11 §3.1), so it must not be what satisfies `clear`.
    const scored = MOCK_JOBS.filter((job) => job.source === 'extension');
    expect(scored.some((job) => ghostBand(job.ghost_score) === band)).toBe(true);
  });

  it.each(JOB_SOURCES)('has at least one %s-sourced job', (source) => {
    expect(MOCK_JOBS.some((job) => job.source === source)).toBe(true);
  });

  it.each(WORK_MODES)('renders the %s work mode', (mode) => {
    expect(MOCK_JOBS.some((job) => job.work_mode === mode)).toBe(true);
  });

  it.each(CONTRACT_TYPES)('renders the %s contract type', (type) => {
    expect(MOCK_JOBS.some((job) => job.contract_type === type)).toBe(true);
  });

  it.each(SENIORITIES)('renders the %s seniority', (seniority) => {
    expect(MOCK_JOBS.some((job) => job.seniority === seniority)).toBe(true);
  });

  it.each(DUPLICATE_STATUSES)('renders the %s duplicate verdict', (status) => {
    expect(MOCK_JOBS.some((job) => job.duplicate_status === status)).toBe(true);
  });

  // The nullable badges are a distinct rendering path — an "absent" treatment,
  // not a value — and they are the majority case on a real board.
  it.each(['work_mode', 'contract_type', 'seniority', 'duplicate_status'] as const)(
    'leaves %s null on at least one job',
    (field) => {
      expect(MOCK_JOBS.some((job) => job[field] == null)).toBe(true);
    },
  );

  it('flags a suspected duplicate against a job that is actually in the set', () => {
    const flagged = MOCK_JOBS.filter((job) => job.duplicate_status === 'suspected');
    expect(flagged.length).toBeGreaterThan(0);
    for (const job of flagged) {
      // Without the referenced row the panel has no earlier card to name, and
      // renders nothing — the surface would be present but blank.
      expect(MOCK_JOBS.some((other) => other.id === job.duplicate_of)).toBe(true);
    }
  });

  it('carries a merged job with a second URL', () => {
    // `alternate_urls` only ever renders on a merge winner; with none, the field
    // has no coverage anywhere in the preview.
    expect(
      MOCK_JOBS.some((job) => job.duplicate_status === 'merged' && job.alternate_urls.length > 0),
    ).toBe(true);
  });

  // Spec 30 §3: a scheduled `next_action_at` is a distinct rendering path from
  // the silence timer, in both directions — a countdown and an overdue weight.
  it('carries an upcoming next action', () => {
    const now = Date.now();
    expect(
      MOCK_JOBS.some((job) => job.next_action_at != null && Date.parse(job.next_action_at) > now),
    ).toBe(true);
  });

  it('carries an overdue next action', () => {
    const now = Date.now();
    expect(
      MOCK_JOBS.some((job) => job.next_action_at != null && Date.parse(job.next_action_at) < now),
    ).toBe(true);
  });

  // Spec 30 §4: without one, the archived count + reveal UI has nothing to show.
  it('carries an archived job', () => {
    expect(MOCK_JOBS.some((job) => job.archived_at != null)).toBe(true);
  });
});

describe('MOCK_JOBS covers the salary shapes', () => {
  const shapes = {
    range: (j: (typeof MOCK_JOBS)[number]) => j.salary_min != null && j.salary_max != null,
    'min only': (j: (typeof MOCK_JOBS)[number]) => j.salary_min != null && j.salary_max == null,
    'max only': (j: (typeof MOCK_JOBS)[number]) => j.salary_min == null && j.salary_max != null,
    none: (j: (typeof MOCK_JOBS)[number]) => j.salary_min == null && j.salary_max == null,
  };

  it.each(Object.entries(shapes))('renders a %s salary', (_label, matches) => {
    expect(MOCK_JOBS.some(matches)).toBe(true);
  });

  it('shows more than one currency', () => {
    const currencies = new Set(MOCK_JOBS.map((job) => job.currency).filter(Boolean));
    expect(currencies.size).toBeGreaterThan(1);
  });
});

describe('MOCK_JOBS covers every silence stage', () => {
  // The fixtures use RELATIVE timestamps precisely so the stages stay pinned as
  // real time passes. Nothing checked that they still did; a hardcoded date
  // would drift every waiting card into `ghosted_likely` and the `quiet` and
  // `stale` treatments would stop being audited without a single test failing.
  const stages: SilenceStage[] = ['active', 'quiet', 'stale', 'ghosted_likely'];

  it.each(stages)('has a job at the %s stage', (stage) => {
    const now = Date.now();
    expect(MOCK_JOBS.some((job) => silenceOf(job, now)?.stage === stage)).toBe(true);
  });
});

describe('MOCK_EVENTS gives the analytics something to compute', () => {
  it.each(JOB_EVENT_TYPES)('contains a %s event', (type) => {
    expect(MOCK_EVENTS.some((event) => event.type === type)).toBe(true);
  });

  it('every event belongs to a job in the set', () => {
    const ids = new Set(MOCK_JOBS.map((job) => job.id));
    for (const event of MOCK_EVENTS) {
      expect(ids.has(event.job_id)).toBe(true);
    }
  });

  it.each(['responded', 'no_response', 'pending'] as const)(
    'contains an application that is %s',
    (outcome) => {
      // Without all three, Spec 14's panel renders "—" and the analytics half of
      // the preview audits nothing at all.
      const found = MOCK_JOBS.some((job) => {
        const events = MOCK_EVENTS.filter((event) => event.job_id === job.id);
        return classifyApplication(events)?.outcome === outcome;
      });
      expect(found).toBe(true);
    },
  );
});

describe('the fixtures still match the schemas', () => {
  // The required-column guard. Add a non-defaulted field to `Job` and this fails
  // here, in the fixture file, instead of six weeks later in an a11y run nobody
  // connects to the change.
  it.each(MOCK_JOBS.map((job) => [job.title, job] as const))('%s parses as a Job', (_title, job) => {
    expect(() => Job.parse(job)).not.toThrow();
  });

  it('every event parses as a JobEvent', () => {
    expect(() => JobEvent.array().parse(MOCK_EVENTS)).not.toThrow();
  });

  it('job ids are unique', () => {
    expect(new Set(MOCK_JOBS.map((job) => job.id)).size).toBe(MOCK_JOBS.length);
  });

  it('event ids are unique', () => {
    expect(new Set(MOCK_EVENTS.map((event) => event.id)).size).toBe(MOCK_EVENTS.length);
  });
});

/**
 * The large-board knob (Spec 23 §4.5).
 *
 * `?rows=` is the only route the virtualized branch has. If it builds a board
 * the product could not produce — duplicate ids, rows that fail `Job`, an order
 * that shuffles between renders — then the e2e it exists for is asserting
 * against a fiction, so the knob is pinned here rather than trusted.
 */
describe('clampPreviewRows', () => {
  it('leaves the fixtures alone when the knob is absent or unusable', () => {
    expect(clampPreviewRows(undefined)).toBeNull();
    expect(clampPreviewRows('')).toBeNull();
    expect(clampPreviewRows('   ')).toBeNull();
    expect(clampPreviewRows('lots')).toBeNull();
    expect(clampPreviewRows('-5')).toBeNull();
    // Next hands over an array when a param repeats; there is no sensible answer.
    expect(clampPreviewRows(['1', '2'])).toBeNull();
  });

  it('reads a usable number', () => {
    expect(clampPreviewRows('400')).toBe(400);
    expect(clampPreviewRows('12.7')).toBe(12);
  });

  it('treats zero as a request for the empty board, not as unusable', () => {
    // Spec 26 §3.5: `?rows=0` is the a11y gate's only route to the empty state.
    expect(clampPreviewRows('0')).toBe(0);
  });

  it('caps rather than rejects', () => {
    // A mistyped `?rows=1e9` should give a big board, not six million objects.
    expect(clampPreviewRows('1e9')).toBe(MAX_PREVIEW_ROWS);
  });
});

describe('inflateJobs', () => {
  const ROWS = 120;
  const inflated = inflateJobs(MOCK_JOBS, ROWS);

  it('fills every column to the requested size', () => {
    // Per column, not in total: a 720-card board spread over six statuses would
    // give six columns of 120, and the point is one column long enough to window.
    for (const status of JOB_STATUSES) {
      expect(inflated.filter((job) => job.status === status)).toHaveLength(ROWS);
    }
  });

  it('produces rows the product could actually hold', () => {
    expect(new Set(inflated.map((job) => job.id)).size).toBe(inflated.length);
    for (const job of inflated) expect(() => Job.parse(job)).not.toThrow();
  });

  it('orders a column originals-first, then copies in sequence', () => {
    // The e2e scrolls to the bottom and names the last card. That assertion is
    // only stable if the comparator lays the column out in this exact order.
    const column = inflated.filter((job) => job.status === 'saved').sort(compareForBoard);
    const originals = MOCK_JOBS.filter((job) => job.status === 'saved');
    expect(column.slice(0, originals.length).map((job) => job.id)).toEqual(
      originals.map((job) => job.id),
    );
    expect(column).toHaveLength(ROWS);
    expect(column[ROWS - 1].title).toContain(`#${ROWS}`);
  });

  it('never lets a copy claim to be a duplicate', () => {
    // The row it would point at was copied too, so the panel would offer to merge
    // a card into filler — a duplicate verdict about nothing.
    const copies = inflated.filter((job) => !MOCK_JOBS.includes(job));
    expect(copies.length).toBeGreaterThan(0);
    for (const copy of copies) {
      expect(copy.duplicate_of).toBeNull();
      expect(copy.duplicate_status).toBeNull();
      expect(copy.alternate_urls).toEqual([]);
    }
  });

  it('never lets a copy carry a scheduled date or archive state', () => {
    // A copy is filler for scale, not a second archived/scheduled job — otherwise
    // a large board fabricates a flood of archived or dated cards (Spec 30).
    const copies = inflated.filter((job) => !MOCK_JOBS.includes(job));
    expect(copies.length).toBeGreaterThan(0);
    for (const copy of copies) {
      expect(copy.next_action_at).toBeNull();
      expect(copy.archived_at).toBeNull();
    }
  });

  it('truncates a column that already has more cards than asked for', () => {
    expect(inflateJobs(MOCK_JOBS, 1).filter((job) => job.status === 'saved')).toHaveLength(1);
  });

  it('adds no events, so the analytics stay the fixtures’', () => {
    // 2 400 filler cards with no `applied` event would not be applications, but a
    // reader seeing a huge board and unchanged metrics deserves this asserted.
    const before = MOCK_EVENTS.length;
    inflateJobs(MOCK_JOBS, 200);
    expect(MOCK_EVENTS).toHaveLength(before);
  });
});

describe('previewBoard', () => {
  it('hands the board rows with no posting text', () => {
    const { jobs } = previewBoard(null);
    expect(jobs).toHaveLength(MOCK_JOBS.length);
    // The same strip the dashboard applies to a database row (Spec 23 §3.2) —
    // otherwise the a11y gate audits a board the product never renders.
    for (const job of jobs) expect(job).not.toHaveProperty('description');
  });

  it('keeps the posting texts beside them, keyed by id', () => {
    const { descriptions } = previewBoard(null);
    expect(Object.keys(descriptions)).toHaveLength(MOCK_JOBS.length);
    for (const job of MOCK_JOBS) expect(descriptions[job.id]).toBe(job.description);
  });

  it('renders a genuinely empty board at zero rows', () => {
    // Spec 26 §3.5: no jobs at all, not six empty columns' worth of nothing.
    const { jobs, descriptions } = previewBoard(0);
    expect(jobs).toEqual([]);
    expect(descriptions).toEqual({});
  });

  it('builds a column long enough to virtualize', () => {
    const { jobs, descriptions } = previewBoard(400);
    expect(jobs.filter((job) => job.status === 'saved')).toHaveLength(400);
    expect(Object.keys(descriptions)).toHaveLength(jobs.length);
  });
});
