/**
 * Tier 1 extraction (Spec 02 §5.1): schema.org `JobPosting` JSON-LD.
 *
 * Most major boards embed this structured-data block for Google Jobs. Reading it
 * is as reliable as an API and needs no per-site selectors. Pure over a
 * `Document`; unit-tested in jsdom. Type-only imports keep zod out of the bundle.
 */

import type { ExtractedJobDraft } from '@/types/parse-job';
import type { ContractType, WorkMode } from '@/types/job';

type JsonObject = Record<string, unknown>;

const EMPLOYMENT_TYPE_MAP: Record<string, ContractType> = {
  FULL_TIME: 'full_time',
  PART_TIME: 'part_time',
  CONTRACTOR: 'contract',
  CONTRACT: 'contract',
  TEMPORARY: 'temporary',
  INTERN: 'internship',
  INTERNSHIP: 'internship',
};

function asArray<T>(value: T | T[] | undefined | null): T[] {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
}

function typeIncludes(node: JsonObject, type: string): boolean {
  const t = node['@type'];
  return Array.isArray(t) ? t.includes(type) : t === type;
}

/** Depth-first search for the first `JobPosting` across objects, arrays and `@graph`. */
export function findJobPosting(root: unknown): JsonObject | null {
  const stack: unknown[] = [root];
  while (stack.length > 0) {
    const current = stack.pop();
    if (Array.isArray(current)) {
      stack.push(...current);
      continue;
    }
    if (current && typeof current === 'object') {
      const node = current as JsonObject;
      if (typeIncludes(node, 'JobPosting')) return node;
      if (Array.isArray(node['@graph'])) stack.push(...(node['@graph'] as unknown[]));
    }
  }
  return null;
}

/**
 * Decode the handful of HTML entities boards actually write into JSON-LD strings.
 *
 * A JSON string needs no HTML escaping, but boards escape it anyway: RocketJobs
 * publishes `"title": "Head of Brand &amp; Content"` for a page whose `h1` reads
 * "Head of Brand & Content". Left alone that costs twice — the entity reaches the
 * dashboard as visible junk, and, worse, §3.1's stale-block veto compares the two
 * titles and **discards the block as stale**, throwing away a perfectly fresh
 * posting's dates and salary on every job whose title contains an ampersand.
 *
 * `&amp;` is decoded last so an escaped entity (`&amp;lt;`) survives as text
 * rather than decoding twice.
 */
function decodeEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&amp;/gi, '&');
}

function stripHtml(html: string): string {
  return decodeEntities(html.replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

/** Normalize a JSON-LD date/datetime ("2026-06-01" or full ISO) to an ISO datetime, else null. */
export function toIsoDateTime(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const t = Date.parse(value);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}

function orgName(org: unknown): string | null {
  if (typeof org === 'string') return decodeEntities(org).trim() || null;
  if (org && typeof org === 'object') {
    const name = (org as JsonObject).name;
    if (typeof name === 'string') return decodeEntities(name).trim() || null;
  }
  return null;
}

function toNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) && value >= 0 ? value : null;
  if (typeof value === 'string') {
    const n = Number(value.replace(/[\s,]/g, ''));
    return Number.isFinite(n) && n >= 0 ? n : null;
  }
  return null;
}

export interface SalaryParts {
  salary_min: number | null;
  salary_max: number | null;
  currency: string | null;
}

/**
 * The pay period a `QuantitativeValue` states, when it states one at all.
 *
 * `ExtractedJobDraft` has no period column — every figure it holds is read as a
 * monthly one — so a yearly, weekly or hourly figure copied into `salary_min`
 * renders a number the posting never showed. NoFluffJobs publishes `340000 /
 * Year` for a job it headlines at 20 000 – 28 333 PLN a month, and `150 / Hour`
 * for another; Indeed states `MONTH` on the postings sampled, and states it
 * because the figure it syndicates is not always monthly.
 *
 * So a **stated** non-monthly period drops the figures entirely: Tier 1
 * declining to state a number it cannot represent, not an exception to Tier-1
 * primacy — the field becomes an ordinary gap and `mergeDrafts` lets the
 * adapter's rendered monthly range fill it. The currency goes with them, or a
 * PLN code from the yearly block would outrank the EUR the adapter read.
 *
 * An **unstated** period keeps the historical behaviour. Boards that publish no
 * `unitText` have been monthly on every posting sampled for Spec 16, and an
 * assumption already relied on everywhere is not improved by refusing it here.
 */
function statesForeignPeriod(qv: JsonObject, bs: JsonObject): boolean {
  const unit = qv.unitText ?? bs.unitText;
  if (typeof unit !== 'string' || !unit.trim()) return false;
  return !/^MONTH(LY)?$/.test(unit.trim().toUpperCase());
}

/** Parse a schema.org `baseSalary` (MonetaryAmount → QuantitativeValue). */
export function parseSalary(baseSalary: unknown): SalaryParts {
  const empty: SalaryParts = { salary_min: null, salary_max: null, currency: null };
  if (!baseSalary || typeof baseSalary !== 'object') return empty;

  const bs = baseSalary as JsonObject;
  const currencyRaw = bs.currency ?? bs.currencyCode;
  const currency =
    typeof currencyRaw === 'string' && currencyRaw.length === 3 ? currencyRaw.toUpperCase() : null;

  const value = bs.value;
  if (value && typeof value === 'object') {
    const qv = value as JsonObject;
    if (statesForeignPeriod(qv, bs)) return empty;
    const single = toNumber(qv.value);
    return {
      salary_min: toNumber(qv.minValue) ?? single,
      salary_max: toNumber(qv.maxValue) ?? single,
      currency,
    };
  }
  if (statesForeignPeriod({}, bs)) return empty;
  const single = toNumber(value);
  return { salary_min: single, salary_max: single, currency };
}

/**
 * `employmentType` may be a list, and a list of *different* types is not
 * something `contract_type` can hold: Indeed publishes `["FULL_TIME",
 * "CONTRACTOR"]` for a posting whose page offers three forms of contract.
 * Taking the first one that maps records a choice the employer did not make, so
 * a list only yields a value when every entry means the same thing — the same
 * "omit rather than narrow" rule theprotocol.it's multi-value facts rows get.
 *
 * Entries that map to nothing are ignored rather than counted as a second type:
 * boards write near-synonyms ("PERMANENT" beside "FULL_TIME") often enough that
 * refusing them would cost good values, and what we are guarding against is two
 * distinct types we *can* represent.
 */
function mapEmploymentType(value: unknown): ContractType | null {
  const mapped = new Set<ContractType>();
  for (const raw of asArray(value)) {
    if (typeof raw !== 'string') continue;
    const key = raw.toUpperCase().replace(/[\s-]/g, '_');
    const type = EMPLOYMENT_TYPE_MAP[key];
    if (type) mapped.add(type);
  }
  return mapped.size === 1 ? [...mapped][0] : null;
}

function mapWorkMode(node: JsonObject): WorkMode | null {
  const types = asArray(node.jobLocationType).map((x) => String(x).toUpperCase());
  return types.includes('TELECOMMUTE') ? 'remote' : null;
}

/**
 * True when a JSON-LD `url` describes a *different* posting than the page we are
 * on. Only judges when the hosts match — a differing host is usually just a
 * canonical/`www` variant, not evidence of staleness.
 *
 * SPA job boards (justjoin.it) swap the rendered posting on client-side
 * navigation but leave the original `ld+json` block in the DOM, so without this
 * check Tier 1 keeps returning the *first* posting the tab ever loaded.
 */
export function describesOtherPosting(nodeUrl: unknown, pageUrl: string): boolean {
  if (typeof nodeUrl !== 'string' || !nodeUrl.trim()) return false;
  try {
    const node = new URL(nodeUrl);
    const page = new URL(pageUrl);
    if (node.host !== page.host) return false;
    const path = (u: URL) => u.pathname.replace(/\/+$/, '').toLowerCase();
    return path(node) !== path(page);
  } catch {
    return false;
  }
}

function normalizeTitle(value: string): string {
  return value.replace(/\s+/g, ' ').trim().toLowerCase();
}

/**
 * True when a JSON-LD title disagrees with the title the rendered page shows —
 * evidence the block is stale. Callers only pass `renderedTitle` when the site
 * adapter read a *complete* posting (title AND company), so a weak or over-broad
 * selector can't discard good structured data.
 */
export function contradictsRenderedTitle(
  nodeTitle: string,
  renderedTitle: string | null | undefined,
): boolean {
  if (!renderedTitle) return false;
  return normalizeTitle(nodeTitle) !== normalizeTitle(renderedTitle);
}

/**
 * Extract a partial draft from a page's JSON-LD `JobPosting`. null when none is
 * usable. `pageUrl` and `renderedTitle` let us skip blocks left behind by SPA
 * navigation — per node, so a fresh block later in the DOM can still win
 * (justjoin.it's blocks carry no `url`, making the title check the only guard).
 */
export function extractFromJsonLd(
  doc: Document,
  pageUrl?: string,
  renderedTitle?: string | null,
): Partial<ExtractedJobDraft> | null {
  const scripts = Array.from(doc.querySelectorAll('script[type="application/ld+json"]'));
  for (const script of scripts) {
    let data: unknown;
    try {
      data = JSON.parse(script.textContent ?? '');
    } catch {
      continue;
    }
    const node = findJobPosting(data);
    if (!node) continue;

    // Stale block from a previous client-side navigation — every field in it
    // belongs to another posting, so skip the whole node.
    if (pageUrl && describesOtherPosting(node.url, pageUrl)) continue;

    const title = typeof node.title === 'string' ? decodeEntities(node.title).trim() : '';
    const company = orgName(node.hiringOrganization);
    if (!title || !company) continue; // not a usable posting node; try the next script
    if (contradictsRenderedTitle(title, renderedTitle)) continue; // stale block; try the next one

    const salary = parseSalary(node.baseSalary);
    const description = typeof node.description === 'string' ? stripHtml(node.description) : null;
    return {
      title,
      company,
      salary_min: salary.salary_min,
      salary_max: salary.salary_max,
      currency: salary.currency,
      work_mode: mapWorkMode(node),
      contract_type: mapEmploymentType(node.employmentType),
      description: description || null,
      url: typeof node.url === 'string' ? node.url : null,
      postedAt: toIsoDateTime(node.datePosted),
      validThrough: toIsoDateTime(node.validThrough),
    };
  }
  return null;
}
