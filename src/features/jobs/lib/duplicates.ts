/**
 * Duplicate & repost matching (Spec 18 §3) — one definition, two writers.
 *
 * `/api/parse-job` and `createJob` both call this. The alternative is two
 * definitions of "the same job" that disagree, and the disagreement is invisible:
 * a capture and a hand-typed entry would flag differently for the same pair.
 *
 * Everything here is pure. Nothing here ever blocks a write — the caller records
 * the suspicion on the row and moves on (Spec 18 §2).
 */

import type { JobStatus } from '@/types/job';
import type { JobEventType } from '@/types/timeline';
import { normalizeForSearch } from './search';

/**
 * Dice coefficient over character bigrams at or above which two titles at the
 * **same company** are considered the same job.
 *
 * 0.82 is **not** a round number picked for feel — it is the gap between two
 * measured clusters, and the tests pin both sides of it:
 *
 * | pair | score | |
 * | --- | --- | --- |
 * | `Młodszy Specjalista ds. Księgowości` / same, unaccented | 1.00 | same job |
 * | `Starszy Programista Java` / `Starszym Programistą Java` | 0.94 | same job |
 * | `Frontend Developer` / `Front-end Developer` | 0.91 | same job |
 * | `Programista Java` / `Programisty Java` | 0.87 | same job |
 * | — threshold — | **0.82** | |
 * | `Senior React Developer` / `React Developer` | 0.80 | **different jobs** |
 * | `Senior Java Developer` / `Java Developer` | 0.79 | **different jobs** |
 * | `Product Manager` / `Project Manager` | 0.79 | **different jobs** |
 *
 * The binding constraint is the seniority pair at 0.80 — **0.02 of headroom**,
 * the tightest margin here. Raising the threshold costs little; lowering it past
 * 0.80 immediately starts merging a senior role into its mid-level sibling at the
 * same employer, which is the one false positive that destroys real applications.
 * That is why `normalizeTitle` must never fold seniority away: doing so would
 * take these pairs to ~1.00 and no threshold could separate them.
 *
 * Still to re-check against real captures now that Phase 19's boards are live.
 * It moves **here** when it is wrong — hence tests that assert the value itself
 * and not only the behaviour it currently produces.
 */
export const TITLE_SIMILARITY_THRESHOLD = 0.82;

/**
 * How old the earlier sighting must be before a re-posting counts as a ghost
 * signal (Spec 18 §5).
 *
 * The floor is the whole point. The same job posted to four boards **on the same
 * day** is a company running a normal recruitment campaign; without the floor,
 * Phase 19's entire purpose — covering more boards — would manufacture false
 * ghost signals out of ordinary behaviour.
 */
export const REPOST_MIN_AGE_DAYS = 30;

const MS_PER_DAY = 86_400_000;

/**
 * Legal-entity suffixes. "Acme Sp. z o.o." on pracuj.pl and "Acme" on LinkedIn
 * are one company, and the company is the field the hard gate below depends on.
 *
 * Anchored at the end and applied repeatedly, because forms stack
 * ("Acme Polska Sp. z o.o. Sp. k."). The dots are still present when this runs —
 * punctuation is stripped afterwards, in that order, or `sp. z o.o.` would
 * already have become `sp z oo` and every pattern here would miss.
 */
const COMPANY_SUFFIXES: RegExp[] = [
  /\bsp(?:o|ó)(?:ł|l)ka\s+z\s+o\.?\s*o\.?$/,
  /\bsp\.?\s*z\s*o\.?\s*o\.?$/,
  /\bsp\.?\s*(?:k|j)\.?$/,
  /\bs\.?\s*a\.?$/,
  /\bs\.?\s*c\.?$/,
  /\bs\.?\s*r\.?\s*l\.?$/,
  /\b(?:ltd|limited|llc|inc|corp|corporation|gmbh|ag|bv|nv|oy|ab|as|plc|pte)\.?$/,
];

/**
 * Gender / diversity tags. Noise on one board, absent on another — the same
 * posting reads "React Developer (m/f/d)" on one and "React Developer" on the
 * next, and a bigram comparison is happy to score that below the threshold.
 */
const GENDER_TAGS =
  /[([]?\s*\b[mkfw]\s*\/\s*[mkfwdx](?:\s*\/\s*[mkfwdx])?\b\s*[)\]]?/g;

/** Strip punctuation and collapse runs of whitespace. Always last. */
function squash(text: string): string {
  return text
    .replace(/[^\p{L}\p{N}\s+#]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Fold a company name for comparison.
 *
 * Builds on `normalizeForSearch` — lowercase, diacritics folded with the explicit
 * `ł → l` pass that NFD cannot do — and then removes what differs *between two
 * postings of one job* rather than between two jobs.
 */
export function normalizeCompany(company: string): string {
  let text = normalizeForSearch(company);
  // Stacked suffixes: keep peeling while something still matches.
  for (let pass = 0; pass < 3; pass += 1) {
    const before = text;
    for (const suffix of COMPANY_SUFFIXES) {
      text = text.replace(suffix, ' ').trim();
    }
    if (text === before) break;
  }
  return squash(text);
}

/**
 * Fold a job title for comparison.
 *
 * Deliberately **not** normalized away (Spec 18 §3.1): seniority, location, and
 * stack qualifiers. "Senior React Developer" and "React Developer" are two
 * different jobs at the same company, frequently posted the same week — folding
 * seniority would merge two real applications into one card.
 */
export function normalizeTitle(title: string): string {
  return squash(normalizeForSearch(title).replace(GENDER_TAGS, ' '));
}

/** Character bigrams of a normalized string. Fewer than 2 characters → none. */
export function bigrams(text: string): string[] {
  const out: string[] = [];
  for (let i = 0; i + 1 < text.length; i += 1) out.push(text.slice(i, i + 2));
  return out;
}

/**
 * Sørensen–Dice coefficient over character bigrams, 0–1.
 *
 * **Character bigrams, not token sets**, because Polish inflects: "Programista
 * Java" / "Programisty Java", "Starszy Programista" / "Starszym Programistą".
 * Token equality fails on every one of those; character bigrams degrade
 * gracefully. Multiset intersection, so a repeated bigram counts once per
 * occurrence rather than collapsing.
 *
 * Two empty strings score **0, not 1** — an empty title is a missing field, and
 * "equally absent" is not "the same job".
 */
export function diceCoefficient(a: string, b: string): number {
  const left = bigrams(a);
  const right = bigrams(b);
  if (left.length === 0 || right.length === 0) return 0;

  const counts = new Map<string, number>();
  for (const gram of left) counts.set(gram, (counts.get(gram) ?? 0) + 1);

  let shared = 0;
  for (const gram of right) {
    const remaining = counts.get(gram) ?? 0;
    if (remaining > 0) {
      counts.set(gram, remaining - 1);
      shared += 1;
    }
  }
  return (2 * shared) / (left.length + right.length);
}

/**
 * The **hard** company gate (Spec 18 §3.2): equal after folding, or one contains
 * the other ("Acme" vs "Acme Poland").
 *
 * Not fuzzy, on purpose — a Dice comparison pairs "Netguru" with "Netcompany",
 * and the company is the one field every board gets right. A hard gate in front
 * of a fuzzy title is also what makes the threshold safe to loosen later: the
 * worst case of a generous title match is two roles at the *same employer*, which
 * is a question worth asking the user anyway.
 *
 * Containment needs a length floor: without it "AB" matches "ABB", "Bab" and
 * every company whose name happens to contain two letters.
 */
export function companyMatches(a: string, b: string): boolean {
  const left = normalizeCompany(a);
  const right = normalizeCompany(b);
  if (!left || !right) return false;
  if (left === right) return true;
  const shorter = left.length <= right.length ? left : right;
  const longer = shorter === left ? right : left;
  if (shorter.length < 3) return false;
  // Word-boundary containment: "Acme" is inside "Acme Poland", but not inside
  // "Acmetric" — a substring test alone would pair unrelated employers.
  return new RegExp(`(^|\\s)${escapeRegExp(shorter)}(\\s|$)`).test(longer);
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Title similarity after folding, 0–1. */
export function titleSimilarity(a: string, b: string): number {
  return diceCoefficient(normalizeTitle(a), normalizeTitle(b));
}

/** The draft being written. `url` is what the row will be saved under. */
export interface DuplicateSubject {
  title: string;
  company: string;
  url: string | null;
}

/**
 * An existing row, as queried at write time. Deliberately the narrow column set
 * of Spec 18 §3.3 — never `select('*')`.
 */
export interface DuplicateCandidate {
  id: string;
  title: string;
  company: string;
  url: string | null;
  alternate_urls?: string[] | null;
  created_at: string;
  /**
   * Which column the earlier card sits in. Nothing here reads it — it rides
   * along so `createJob` can tell the manual-entry dialog where the other job
   * already is without a second round trip (Spec 18 §6).
   */
  status?: JobStatus | null;
}

export interface DuplicateMatch {
  job: DuplicateCandidate;
  similarity: number;
  /**
   * Is the subject's URL one this card already covers — its own, or one merged
   * into it? Feeds the repost rule, which must not fire on a re-capture of a
   * posting the user already has (Spec 18 §5).
   */
  sameUrl: boolean;
}

/** Both conditions of §3.2: the hard company gate, then the fuzzy title. */
export function isDuplicatePair(subject: DuplicateSubject, candidate: DuplicateCandidate): boolean {
  if (!companyMatches(subject.company, candidate.company)) return false;
  return titleSimilarity(subject.title, candidate.title) >= TITLE_SIMILARITY_THRESHOLD;
}

/** Does this card already cover that URL — as its own, or as a merged-in alternate? */
function coversUrl(candidate: DuplicateCandidate, url: string | null): boolean {
  if (!url) return false;
  if (candidate.url === url) return true;
  return (candidate.alternate_urls ?? []).includes(url);
}

/**
 * The **earliest** existing card that looks like this draft, or null.
 *
 * Earliest, not best-scoring: `duplicate_of` points at the card a merge would
 * keep (Spec 18 §4), and that is the one holding the Phase 17 timeline. A
 * higher-similarity but newer card would be the wrong merge target.
 */
export function findDuplicate(
  subject: DuplicateSubject,
  candidates: DuplicateCandidate[],
): DuplicateMatch | null {
  let best: DuplicateMatch | null = null;
  for (const candidate of candidates) {
    if (!isDuplicatePair(subject, candidate)) continue;
    if (best && Date.parse(candidate.created_at) >= Date.parse(best.job.created_at)) continue;
    best = {
      job: candidate,
      similarity: titleSimilarity(subject.title, candidate.title),
      sameUrl: coversUrl(candidate, subject.url),
    };
  }
  return best;
}

/** What the ghost heuristics need to know about an earlier sighting (Spec 18 §5). */
export interface PriorPosting {
  firstSeenAt: string;
  sameUrl: boolean;
}

/** Narrow a match down to the two facts the repost rule reasons about. */
export function priorPostingFrom(match: DuplicateMatch | null): PriorPosting | undefined {
  if (!match) return undefined;
  return { firstSeenAt: match.job.created_at, sameUrl: match.sameUrl };
}

/**
 * Is this a repost worth scoring? Different URL **and** the earlier sighting is
 * at least `REPOST_MIN_AGE_DAYS` old.
 *
 * Both conditions carry weight: `sameUrl` excludes the re-capture of a posting
 * the user already has, and the age floor excludes a same-week multi-board
 * campaign. An unparseable timestamp scores nothing rather than defaulting to
 * "very old".
 */
export function isRepostFromHistory(prior: PriorPosting | undefined, now: Date): boolean {
  if (!prior || prior.sameUrl) return false;
  const seen = Date.parse(prior.firstSeenAt);
  if (Number.isNaN(seen)) return false;
  return (now.getTime() - seen) / MS_PER_DAY >= REPOST_MIN_AGE_DAYS;
}

/**
 * May the newer card be merged away (Spec 18 §4)?
 *
 * A merge **deletes the loser**, and `job_events.job_id` is `on delete cascade` —
 * so every event on that row goes with it, and with them the durations Spec 14
 * computes. That is lossless only while the row's history is nothing but its own
 * creation. An `applied` event is a fact about a real application whenever it was
 * written (the trigger writes one at INSERT for a job captured straight into
 * `applied`), so it withholds the merge too; the UI says why rather than hiding
 * the button.
 */
export function canMergeAway(events: { type: JobEventType }[]): boolean {
  return events.every((event) => event.type === 'created');
}
