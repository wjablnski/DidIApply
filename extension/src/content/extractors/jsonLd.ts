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

function stripHtml(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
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
  if (typeof org === 'string') return org.trim() || null;
  if (org && typeof org === 'object') {
    const name = (org as JsonObject).name;
    if (typeof name === 'string') return name.trim() || null;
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
    const single = toNumber(qv.value);
    return {
      salary_min: toNumber(qv.minValue) ?? single,
      salary_max: toNumber(qv.maxValue) ?? single,
      currency,
    };
  }
  const single = toNumber(value);
  return { salary_min: single, salary_max: single, currency };
}

function mapEmploymentType(value: unknown): ContractType | null {
  for (const raw of asArray(value)) {
    if (typeof raw === 'string') {
      const key = raw.toUpperCase().replace(/[\s-]/g, '_');
      if (EMPLOYMENT_TYPE_MAP[key]) return EMPLOYMENT_TYPE_MAP[key];
    }
  }
  return null;
}

function mapWorkMode(node: JsonObject): WorkMode | null {
  const types = asArray(node.jobLocationType).map((x) => String(x).toUpperCase());
  return types.includes('TELECOMMUTE') ? 'remote' : null;
}

/** Extract a partial draft from a page's JSON-LD `JobPosting`. null when none is usable. */
export function extractFromJsonLd(doc: Document): Partial<ExtractedJobDraft> | null {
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

    const title = typeof node.title === 'string' ? node.title.trim() : '';
    const company = orgName(node.hiringOrganization);
    if (!title || !company) continue; // not a usable posting node; try the next script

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
