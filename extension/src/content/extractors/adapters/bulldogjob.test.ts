import { describe, expect, it } from 'vitest';

import fixture from './__fixtures__/bulldogjob.html?raw';
import { bulldogjobAdapter } from './bulldogjob';

const SLUG = '247292-senior-backend-engineer-java-kotlin-spring-boot-aws-katowice-reply-polska';
const URL = `https://bulldogjob.pl/companies/jobs/${SLUG}`;

function doc(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html');
}

describe('bulldogjobAdapter', () => {
  it('reads the posting off the rendered header and the SSR payload', () => {
    const draft = bulldogjobAdapter(doc(fixture), URL);

    expect(draft).toMatchObject({
      title: 'Senior Backend Engineer (Java, Kotlin, Spring Boot, AWS)',
      company: 'Reply Polska',
      salary_min: 13000,
      salary_max: 22000,
      currency: 'PLN',
      contract_type: 'full_time',
      seniority: 'senior',
      work_mode: 'hybrid',
      postedAt: '2026-07-10T14:40:17.000Z',
      validThrough: '2026-08-09T21:59:59.000Z',
    });
  });

  it('takes the first contract block it can represent, whole', () => {
    // The fixture posting renders B2B first (135 - 165 PLN / hour) and the
    // employment contract second (13 000 - 22 000 PLN / month). There is no
    // period field on the draft, so the hourly block is not a candidate at all —
    // and the one that is gets its figures AND its contract type (Spec 16 §6.1).
    const draft = bulldogjobAdapter(doc(fixture), URL);

    expect(draft.salary_min).toBe(13000);
    expect(draft.salary_max).toBe(22000);
    expect(draft.contract_type).toBe('full_time');
    // 165 is the B2B maximum; 26 400 is what the board's own JSON-LD makes of it.
    expect(draft.salary_max).not.toBe(165);
    expect(draft.salary_max).not.toBe(26400);
  });

  it('reads the same posting on the English domain', () => {
    const draft = bulldogjobAdapter(doc(fixture), `https://bulldogjob.com/companies/jobs/${SLUG}`);

    expect(draft.title).toBe('Senior Backend Engineer (Java, Kotlin, Spring Boot, AWS)');
    expect(draft.salary_min).toBe(13000);
  });

  it('captures every posting section', () => {
    const description = bulldogjobAdapter(doc(fixture), URL).description ?? '';

    expect(description).toContain('scale core systems powering product');
    expect(description).toContain('6+ years of professional experience');
    expect(description).toContain('Motivizer Benefits Platform');
    // Parsed in a detached document — no markup reaches the draft.
    expect(description).not.toContain('<strong>');
  });

  it('reads nothing on a filtered listing, which shares the URL prefix', () => {
    // `/companies/jobs/s/city,Katowice` is a listing whose own h1 is "Oferty
    // pracy IT". No manifest wildcard can exclude it, so the adapter enforces
    // the board's posting-URL grammar itself.
    const listing = doc(`
      <h1>Oferty pracy IT</h1>
      <a href="/companies/profiles/3418-reply-polska">Reply Polska</a>
    `);

    expect(bulldogjobAdapter(listing, 'https://bulldogjob.pl/companies/jobs/s/city,Katowice')).toEqual({});
  });

  it('skips the empty logo link and takes the company name that has text', () => {
    const draft = bulldogjobAdapter(
      doc(`
        <h1>Platform Engineer</h1>
        <a href="/companies/profiles/3418-reply-polska"><img src="/logo.png" alt="" /></a>
        <a href="/companies/profiles/3418-reply-polska">Reply Polska</a>
      `),
      URL,
    );

    expect(draft.company).toBe('Reply Polska');
  });

  it('returns a partial draft when the posting states no optional field', () => {
    const draft = bulldogjobAdapter(
      doc(`
        <h1>Operations Assistant</h1>
        <a href="/companies/profiles/958-accenture-polska">Accenture Polska</a>
        <script id="__NEXT_DATA__" type="application/json">${JSON.stringify({
          props: {
            pageProps: {
              data: {
                job: {
                  id: SLUG,
                  showSalary: false,
                  employmentSalary: null,
                  b2bSalary: null,
                  otherSalary: null,
                  experienceLevel: null,
                  workModes: [],
                  publishedAt: null,
                  endsAt: null,
                },
              },
            },
          },
        })}</script>
      `),
      URL,
    );

    expect(draft).toEqual({ title: 'Operations Assistant', company: 'Accenture Polska' });
  });

  it('omits the work mode when the employer will accept more than one', () => {
    // Observed: ["full-remote", "on-site"]. `work_mode` holds one value, so
    // recording either would narrow the posting to a claim it did not make.
    const draft = bulldogjobAdapter(doc(payload({ workModes: ['full-remote', 'on-site'] })), URL);

    expect(draft.work_mode).toBeUndefined();
    expect(bulldogjobAdapter(doc(payload({ workModes: ['full-remote'] })), URL).work_mode).toBe('remote');
    expect(bulldogjobAdapter(doc(payload({ workModes: ['on-site'] })), URL).work_mode).toBe('on_site');
  });

  it('maps the board’s own experience vocabulary, and nothing else', () => {
    expect(bulldogjobAdapter(doc(payload({ experienceLevel: 'medium' })), URL).seniority).toBe('mid');
    expect(bulldogjobAdapter(doc(payload({ experienceLevel: 'lead' })), URL).seniority).toBe('lead');
    // Not a value the board publishes — a gap is the honest answer, not a guess.
    expect(bulldogjobAdapter(doc(payload({ experienceLevel: 'wizard' })), URL).seniority).toBeUndefined();
  });

  it('ignores a payload that describes another posting', () => {
    // Spec 16 §3.2: Next.js leaves this payload untouched across a client-side
    // route change, so browsing from one offer to the next would otherwise save
    // the first one's salary under the second one's title.
    const stale = doc(payload({ id: '111111-some-other-posting' }));
    const draft = bulldogjobAdapter(stale, URL);

    expect(draft.title).toBe('Senior Backend Engineer');
    expect(draft.salary_min).toBeUndefined();
    expect(draft.seniority).toBeUndefined();
  });

  it('survives a payload that is absent or unparseable', () => {
    const noPayload = doc('<h1>Senior Backend Engineer</h1><a href="/companies/profiles/1-x">Reply</a>');
    expect(bulldogjobAdapter(noPayload, URL)).toEqual({
      title: 'Senior Backend Engineer',
      company: 'Reply',
    });

    const broken = doc(
      '<h1>Senior Backend Engineer</h1><script id="__NEXT_DATA__" type="application/json">{ not json</script>',
    );
    expect(bulldogjobAdapter(broken, URL)).toEqual({ title: 'Senior Backend Engineer' });
  });

  it('skips a salary block the board marks hidden, and a currency-less one', () => {
    const hidden = payload({
      b2bSalary: null,
      employmentSalary: { money: '13 000 - 22 000', currency: 'PLN', timeframe: 'month', hidden: true },
    });
    expect(bulldogjobAdapter(doc(hidden), URL).salary_min).toBeUndefined();

    const noFigures = payload({
      b2bSalary: null,
      employmentSalary: { money: 'do uzgodnienia', currency: 'PLN', timeframe: 'month' },
    });
    expect(bulldogjobAdapter(doc(noFigures), URL).salary_min).toBeUndefined();
  });

  it('reads the “other” contract’s salary but claims no type for it', () => {
    const other = payload({
      b2bSalary: null,
      employmentSalary: null,
      otherSalary: { money: '9 000 - 11 000', currency: 'PLN', timeframe: 'month' },
    });
    const draft = bulldogjobAdapter(doc(other), URL);

    expect(draft.salary_min).toBe(9000);
    expect(draft.salary_max).toBe(11000);
    expect(draft.contract_type).toBeUndefined();
  });
});

/** A minimal posting page whose payload can be overridden field by field. */
function payload(job: Record<string, unknown>): string {
  const base = {
    id: SLUG,
    showSalary: true,
    b2bSalary: { money: '135 - 165', currency: 'PLN', timeframe: 'hour' },
    employmentSalary: { money: '13 000 - 22 000', currency: 'PLN', timeframe: 'month' },
    otherSalary: null,
    experienceLevel: 'senior',
    workModes: ['hybrid'],
  };
  return `
    <h1>Senior Backend Engineer</h1>
    <a href="/companies/profiles/3418-reply-polska">Reply Polska</a>
    <script id="__NEXT_DATA__" type="application/json">${JSON.stringify({
      props: { pageProps: { data: { job: { ...base, ...job } } } },
    })}</script>
  `;
}
