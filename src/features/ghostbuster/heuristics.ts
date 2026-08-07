/**
 * Deterministic Ghostbuster heuristics (Spec 02 §5.4).
 *
 * The full ghost score is now computed here from the `ExtractedJobDraft` +
 * content-script `signals` — no LLM. Real JSON-LD dates make staleness/expiry
 * exact; the former prose-only codes become keyword/length checks over the
 * extracted description. Pure and fully unit-tested.
 */

import { isRepostFromHistory, type PriorPosting } from '@/features/jobs/lib/duplicates';
import type { GhostReason } from '@/types/job';
import type { ExtractedJobDraft } from '@/types/parse-job';
import { employerResponseReason, type EmployerResponseStats } from './employer-response';
import { type GhostRuleCode, reasonFromCode } from './rules';

/** A posting older than this many days is `stale_posting`. */
export const STALE_POSTING_DAYS = 30;
/** Beyond this age the stale rule escalates to high severity / heavier weight. */
export const VERY_STALE_POSTING_DAYS = 90;
/**
 * At/above this applicant count triggers `high_applicant_count`. LinkedIn shows
 * exact counts only below 100 ("98 kandydatów") and caps at "Ponad 100" above —
 * a threshold of 100 made the rule nearly impossible to hit from exact counts.
 */
export const HIGH_APPLICANT_THRESHOLD = 50;
/** A present description shorter than this many characters is `vague_description`. */
export const VAGUE_DESCRIPTION_MIN_CHARS = 200;

/**
 * Known job boards — the company name never matches these domains, so skip the
 * mismatch check.
 *
 * **This list must mirror the boards the extension captures from**
 * (`extension/manifest.config.ts`). Only extension captures reach this rule at
 * all: a hand-entered job is stored with `ghost_score` 0 and no reasons
 * (Spec 11), so no heuristic ever runs on it. A board missing here therefore
 * means every capture from it is falsely flagged `company_domain_mismatch` —
 * which is what Phase 19's five new boards did until this was fixed. Glassdoor
 * is absent because the extension no longer captures there (Spec 16 §6.3), so
 * an entry for it could not be reached.
 */
export const JOB_BOARD_HOSTS = [
  'linkedin.com',
  'indeed.com',
  'pracuj.pl',
  'justjoin.it',
  'nofluffjobs.com',
  'theprotocol.it',
  'bulldogjob.pl',
  'bulldogjob.com',
  'rocketjobs.pl',
] as const;

/**
 * Relative-date units, English + Polish (full and abbreviated — the Polish
 * LinkedIn UI writes "2 tyg. temu", "4 mies. temu", "23 godz. temu"). Order
 * matters: longer alternatives first so "miesiące" isn't half-eaten by "mies".
 */
const UNIT_DAYS: Array<[RegExp, number]> = [
  [/^(?:hours?|godzin\w*|godz|minut\w*|min)$/, 0],
  [/^(?:days?|dni|dzie[ńn])$/, 1],
  [/^(?:weeks?|tygodni\w*|tydzie[ńn]|tyg)$/, 7],
  [/^(?:months?|miesi[ąa]c\w*|mies)$/, 30],
  [/^(?:years?|lat|lata|rok)$/, 365],
];

const UNIT_RE =
  /(\d+)\s*(hours?|godzin\w*|godz|minut\w*|min|days?|dni|dzie[ńn]|weeks?|tygodni\w*|tydzie[ńn]|tyg|months?|miesi[ąa]c\w*|mies|years?|lat(?:a)?|rok)\.?/;

const MS_PER_DAY = 86_400_000;

/**
 * Parse relative posted-date text into whole days ago, English or Polish.
 * "just posted"/"dzisiaj" → 0, "yesterday"/"wczoraj" → 1, "3 weeks ago" → 21,
 * "4 mies. temu" → 120, bare "miesiąc temu" → 30. Unknown → null.
 */
export function parseDaysAgo(text: string | undefined): number | null {
  if (!text) return null;
  const t = text.toLowerCase();
  if (/\b(just\s+posted|just\s+now|today)\b|dzisiaj|dziś|przed\s+chwil[ąa]/.test(t)) return 0;
  if (/\byesterday\b|wczoraj/.test(t)) return 1;

  const match = t.match(UNIT_RE);
  if (match) {
    const unit = UNIT_DAYS.find(([p]) => p.test(match[2]));
    return unit ? Number(match[1]) * unit[1] : null;
  }
  // Number-less forms: "a week ago", "tydzień temu", "miesiąc temu", "rok temu".
  if (/(?:\ba\s+week\b|tydzie[ńn]\s+temu)/.test(t)) return 7;
  if (/(?:\ba\s+month\b|miesi[ąa]c\s+temu)/.test(t)) return 30;
  if (/(?:\ba\s+year\b|rok\s+temu)/.test(t)) return 365;
  return null;
}

/**
 * Days since a posting went up — prefer the real JSON-LD `postedAt` date, else
 * fall back to the scraped relative text. Unknown → null.
 */
export function postedDaysAgo(
  postedAt: string | null,
  postedDateText: string | undefined,
  now: Date,
): number | null {
  if (postedAt) {
    const t = Date.parse(postedAt);
    if (!Number.isNaN(t)) return Math.floor((now.getTime() - t) / MS_PER_DAY);
  }
  return parseDaysAgo(postedDateText);
}

/** Is the posting past its `validThrough` date? */
export function isExpired(validThrough: string | null, now: Date): boolean {
  if (!validThrough) return false;
  const t = Date.parse(validThrough);
  return !Number.isNaN(t) && t < now.getTime();
}

/** Parse an applicant-count phrase ("Over 200 applicants", "1,000+") into a number. Unknown → null. */
export function parseApplicantCount(text: string | undefined): number | null {
  if (!text) return null;
  const match = text.replace(/,/g, '').match(/\d+/);
  return match ? Number(match[0]) : null;
}

const SALARY_PATTERN =
  /[$€£]|\bzł\b|\bPLN\b|\bUSD\b|\bEUR\b|\bGBP\b|\bsalary\b|\bcompensation\b|\bwynagrodzenie\b|\d+\s*k\b|\bper\s+(year|hour|annum)\b/i;

/** Does the text mention any salary/compensation signal? */
export function mentionsSalary(text: string): boolean {
  return SALARY_PATTERN.test(text);
}

const EVERGREEN_PATTERNS: RegExp[] = [
  /\balways\s+hiring\b/i,
  /\bbuilding\s+(?:a|our)\s+(?:talent\s+)?pipeline\b/i,
  /\bongoing\s+recruitment\b/i,
  /\bwe(?:'re| are)\s+always\s+looking\b/i,
  /\bevergreen\b/i,
  /\btalent\s+pool\b/i,
  /\bciągł(?:a|e)\s+rekrutacj/i, // PL: "ciągła rekrutacja"
];

const DATA_HARVEST_PATTERNS: RegExp[] = [
  /\bsend\s+your\s+(?:cv|resume)\s+to\s+[\w.+-]+@/i,
  /\bapply\s+(?:on|via|through)\s+(?:our\s+)?(?:external|third[-\s]?party)\b/i,
  /\b(?:whatsapp|telegram)\b/i,
  /\bprovide\s+your\s+(?:bank|passport|national\s+id|social\s+security)\b/i,
  /\bregistration\s+fee\b/i,
];

/** A present-but-thin description is vague. A missing description is an extraction gap, not a signal. */
export function isVagueDescription(description: string | null): boolean {
  if (!description) return false;
  return description.trim().length < VAGUE_DESCRIPTION_MIN_CHARS;
}

/** "Always hiring" / evergreen-pipeline phrasing in the description. */
export function hasEvergreenLanguage(text: string): boolean {
  return EVERGREEN_PATTERNS.some((p) => p.test(text));
}

/** Off-platform redirects / excessive PII asks / fee requests in the description. */
export function hasDataHarvestSignals(text: string): boolean {
  return DATA_HARVEST_PATTERNS.some((p) => p.test(text));
}

/**
 * On a company's own careers site, the company token should appear in the domain.
 * On a known job board the domain never matches — so we never flag there.
 */
export function isCompanyDomainMismatch(company: string, sourceUrl: string): boolean {
  let host: string;
  try {
    host = new URL(sourceUrl).hostname.toLowerCase();
  } catch {
    return false;
  }
  if (JOB_BOARD_HOSTS.some((b) => host === b || host.endsWith(`.${b}`))) return false;

  const domain = host.replace(/^www\./, '').split('.')[0].replace(/[^a-z0-9]/g, '');
  const token = company.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!domain || token.length < 3) return false;

  const stub = token.slice(0, Math.min(token.length, 6));
  return !domain.includes(stub) && !token.includes(domain);
}

export interface HeuristicInput {
  extracted: ExtractedJobDraft;
  signals?: {
    postedDateText?: string;
    applicantCountText?: string;
    repostHint?: boolean;
  };
  sourceUrl: string;
  /**
   * An earlier card that looks like this posting (Spec 18 §5), supplied by the
   * writer that just matched it. Absent when nothing matched — which is the
   * normal case, and is why it is optional rather than nullable-and-required.
   */
  priorPosting?: PriorPosting;
  /**
   * The cross-user `company_response_stats` RPC result (Spec 33 §4), supplied
   * by the route. Absent whenever the lookup was withheld or failed — the
   * rule is advisory and must degrade to "no employer reason" silently, the
   * same contract `priorPosting` already follows.
   */
  employerStats?: EmployerResponseStats | null;
  /** Injected for deterministic tests; defaults to now. */
  now?: Date;
}

/** Run every deterministic rule over the draft + signals, returning matched reasons. */
export function runHeuristics(input: HeuristicInput): GhostReason[] {
  const reasons: GhostReason[] = [];
  const { extracted } = input;
  const signals = input.signals ?? {};
  const now = input.now ?? new Date();
  const description = extracted.description ?? '';

  // Staleness escalates with age: a 4-month-old opening still collecting
  // applicants is a far stronger ghost signal than a 5-week-old one, and a flat
  // weight kept such postings in the "safe" band.
  const daysAgo = postedDaysAgo(extracted.postedAt, signals.postedDateText, now);
  if (daysAgo !== null && daysAgo > VERY_STALE_POSTING_DAYS) {
    reasons.push(
      reasonFromCode('stale_posting', {
        label: 'Posted over 90 days ago',
        weight: 45,
        severity: 'high',
      }),
    );
  } else if (daysAgo !== null && daysAgo > STALE_POSTING_DAYS) {
    reasons.push(reasonFromCode('stale_posting'));
  }

  if (isExpired(extracted.validThrough, now)) {
    reasons.push(reasonFromCode('expired_posting'));
  }

  // Two independent ways to learn the same thing, and they must produce **one**
  // reason. The content script reads a repost marker the board itself renders;
  // the duplicate matcher notices the user already saved this job, elsewhere,
  // over a month ago (Spec 18 §5). Pushing both would double-count 25 points and
  // show the user the same sentence twice — `dedupeReasons` covers the merge of
  // separate lists, not two pushes inside one run.
  const repostedByHistory = isRepostFromHistory(input.priorPosting, now);
  if (signals.repostHint === true || repostedByHistory) {
    reasons.push(reasonFromCode('reposted_frequently'));
  }

  const applicants = parseApplicantCount(signals.applicantCountText);
  if (applicants !== null && applicants >= HIGH_APPLICANT_THRESHOLD) {
    reasons.push(reasonFromCode('high_applicant_count'));
  }

  const hasSalaryFigure = extracted.salary_min !== null || extracted.salary_max !== null;
  if (!hasSalaryFigure && !mentionsSalary(description)) {
    reasons.push(reasonFromCode('no_salary_disclosed'));
  }

  if (isVagueDescription(extracted.description)) {
    reasons.push(reasonFromCode('vague_description'));
  }

  if (hasEvergreenLanguage(description)) {
    reasons.push(reasonFromCode('evergreen_language'));
  }

  if (hasDataHarvestSignals(description)) {
    reasons.push(reasonFromCode('data_harvest_signals'));
  }

  if (isCompanyDomainMismatch(extracted.company, input.sourceUrl)) {
    reasons.push(reasonFromCode('mismatched_company'));
  }

  const employerReason = employerResponseReason(input.employerStats);
  if (employerReason) {
    reasons.push(employerReason);
  }

  return reasons;
}

/** Merge reason lists, keeping the first occurrence of each `code`. */
export function dedupeReasons(...lists: GhostReason[][]): GhostReason[] {
  const seen = new Set<string>();
  const out: GhostReason[] = [];
  for (const reason of lists.flat()) {
    if (seen.has(reason.code)) continue;
    seen.add(reason.code);
    out.push(reason);
  }
  return out;
}

/** Re-export for callers assembling reasons from codes. */
export type { GhostRuleCode };
