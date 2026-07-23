import { describe, expect, it } from 'vitest';

import fixture from './__fixtures__/indeed.html?raw';
import { indeedAdapter } from './indeed';

const URL = 'https://pl.indeed.com/viewjob?jk=69d16671e2106a56';

function doc(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html');
}

/**
 * The header the board renders above every posting. Only two of the three sampled
 * postings carried a location line, and only one carried a salary, so the pieces
 * are optional here for the same reason they are optional in the adapter.
 */
function header({ location, widget }: { location?: string; widget?: string } = {}): string {
  return `
    <div class="jobsearch-InfoHeaderContainer">
      <h1 data-testid="jobsearch-JobInfoHeader-title"><span>Programista Presta Shop</span></h1>
      <div><div data-testid="inlineHeader-companyName"><span>Rise360</span></div></div>
      ${location ? `<div data-testid="inlineHeader-companyLocation"><div>${location}</div></div>` : ''}
      ${widget ? `<div id="salaryInfoAndJobType">${widget}</div>` : ''}
    </div>
  `;
}

describe('indeedAdapter', () => {
  it('reads the posting off the job header', () => {
    const draft = indeedAdapter(doc(fixture), URL);

    expect(draft).toMatchObject({
      title: 'Programista Presta Shop',
      company: 'Rise360',
      salary_min: 7500,
      salary_max: 12000,
      currency: 'PLN',
    });
  });

  it('captures the description with its structure', () => {
    const description = indeedAdapter(doc(fixture), URL).description ?? '';

    expect(description).toContain('tworzenie modułów do Presta Shop');
    // Three separate blocks of the posting body, all inside `#jobDescriptionText`.
    expect(description).toContain('Oczekiwania:');
    expect(description).toContain('Oferujemy:');
    // Read out of the DOM, so no markup reaches the draft.
    expect(description).not.toContain('<li>');
  });

  it('states nothing the fixture posting does not', () => {
    // A remote posting: it renders no location line at all, and its widget holds
    // a salary rather than a contract type. Both are gaps, not guesses — Tier 1's
    // `jobLocationType: TELECOMMUTE` is what makes this posting remote.
    const draft = indeedAdapter(doc(fixture), URL);

    expect(draft.work_mode).toBeUndefined();
    expect(draft.contract_type).toBeUndefined();
  });

  it('reads nothing off a page that is not a posting', () => {
    // The registry dispatches on the hostname alone, so search results, company
    // profiles and the logged-out home page all reach this adapter. They render
    // an `h1` of their own; none of them is a job.
    expect(indeedAdapter(doc(fixture), 'https://pl.indeed.com/jobs?q=programista')).toEqual({});
    expect(indeedAdapter(doc(fixture), 'https://pl.indeed.com/')).toEqual({});
    expect(indeedAdapter(doc(fixture), 'not a url')).toEqual({});
  });

  it('leaves the side pane alone', () => {
    // `/jobs?vjk=<id>` renders a posting inside the search results and swaps it
    // client-side. It could not be sampled, and Indeed's JSON-LD carries no `url`,
    // so the rendered title is the only guard there is against a stale block
    // (Spec 16 §3.1). Out of the manifest, and out of here.
    expect(indeedAdapter(doc(fixture), 'https://pl.indeed.com/jobs?q=php&vjk=69d16671e2106a56')).toEqual(
      {},
    );
  });

  it('parses the widget’s non-breaking thousands separators and its period', () => {
    const draft = indeedAdapter(doc(header({ widget: '<span>7&nbsp;500-12&nbsp;000 PLN za miesiąc</span>' })), URL);

    expect(draft).toMatchObject({ salary_min: 7500, salary_max: 12000, currency: 'PLN' });
  });

  it('drops a figure quoted on a period the draft cannot hold', () => {
    // `ExtractedJobDraft` has no period column, so a yearly or hourly rate copied
    // into `salary_min` would render a number the posting never showed.
    const period = (text: string) => indeedAdapter(doc(header({ widget: `<span>${text}</span>` })), URL);

    expect(period('120 000-160 000 PLN za rok').salary_min).toBeUndefined();
    expect(period('80-110 PLN za godzinę').salary_min).toBeUndefined();
    expect(period('2 400 PLN za tydzień').salary_max).toBeUndefined();
    // An unrecognised period is an unknown one, not a monthly one.
    expect(period('9 000 PLN za okres rozliczeniowy').salary_min).toBeUndefined();
    expect(period('9 000 PLN miesięcznie').salary_min).toBe(9000);
  });

  it('keeps a one-sided range one-sided', () => {
    const bound = (text: string) => indeedAdapter(doc(header({ widget: `<span>${text}</span>` })), URL);

    expect(bound('Od 7 000 PLN za miesiąc')).toMatchObject({ salary_min: 7000 });
    expect(bound('Od 7 000 PLN za miesiąc').salary_max).toBeUndefined();
    expect(bound('Do 9 000 PLN za miesiąc')).toMatchObject({ salary_max: 9000 });
    expect(bound('Do 9 000 PLN za miesiąc').salary_min).toBeUndefined();
  });

  it('omits the contract type when the posting names several', () => {
    // Verbatim from the sampled CLARITE Polska posting, whose widget holds only
    // this line. One posting, three arrangements: `contract_type` holds one
    // value, so recording the first would put a decision on the card that the
    // employer did not make.
    const several = doc(
      header({ widget: '<span>Umowa o pracę stałą, Umowa zlecenie, Kontrakt B2B</span>' }),
    );

    expect(indeedAdapter(several, URL).contract_type).toBeUndefined();
  });

  it('records the contract type when the posting names one', () => {
    const single = (text: string) =>
      indeedAdapter(doc(header({ widget: `<span>${text}</span>` })), URL).contract_type;

    expect(single('Umowa o pracę stałą')).toBe('full_time');
    expect(single('Kontrakt B2B')).toBe('contract');
    expect(single('Umowa zlecenie')).toBe('temporary');
    expect(single('Staż / praktyka')).toBe('internship');
    // Not a contract type at all — a gap, not a guess.
    expect(single('Praca dorywcza')).toBeUndefined();
  });

  it('reads both facts when the widget states both', () => {
    // The container's id promises a salary AND a job type; each fact is its own
    // span. Classifying the container as a whole would hand the salary parser a
    // string ending in "Pełny etat".
    const both = doc(
      header({
        widget: '<span>7&nbsp;500-12&nbsp;000 PLN za miesiąc</span><span>Pełny etat</span>',
      }),
    );

    expect(indeedAdapter(both, URL)).toMatchObject({
      salary_min: 7500,
      salary_max: 12000,
      contract_type: 'full_time',
    });
  });

  it('does not mistake the salary line for a contract type', () => {
    const draft = indeedAdapter(
      doc(header({ widget: '<span>7&nbsp;500-12&nbsp;000 PLN za miesiąc</span>' })),
      URL,
    );

    expect(draft.contract_type).toBeUndefined();
  });

  it('reads a widget that wraps its line in no element at all', () => {
    // Every sampled posting put each fact in a span. Nothing guarantees that, and
    // a bare text node would otherwise leave the widget's only line unread — so
    // the container's own text is the fallback when it has no element children.
    const bare = doc(header({ widget: '7&nbsp;500-12&nbsp;000 PLN za miesiąc' }));

    expect(indeedAdapter(bare, URL)).toMatchObject({ salary_min: 7500, salary_max: 12000 });
  });

  it('reads no salary from a line that states a period and no figure', () => {
    const draft = indeedAdapter(doc(header({ widget: '<span>Stawka za miesiąc do ustalenia</span>' })), URL);

    expect(draft.salary_min).toBeUndefined();
    expect(draft.currency).toBeUndefined();
  });

  it('keeps a figure whose currency the board leaves out', () => {
    // The currency is its own field and its own gap: an unstated one is not a
    // reason to drop a range the posting does show.
    const draft = indeedAdapter(doc(header({ widget: '<span>7 500-12 000 za miesiąc</span>' })), URL);

    expect(draft).toMatchObject({ salary_min: 7500, salary_max: 12000 });
    expect(draft.currency).toBeUndefined();
  });

  it('states nothing for a posting route whose header never rendered', () => {
    // `document_idle` can still beat a slow header in. Absent anchors are gaps,
    // never empty strings — `toDraft` would reject a blank title anyway, and
    // Tier 1 keeps whatever the JSON-LD block holds.
    expect(indeedAdapter(doc('<html><body><main></main></body></html>'), URL)).toEqual({});
  });

  it('reads the work mode off the location line only when it states one', () => {
    // Both sampled postings that render this line held a plain city, which
    // `workModeFromText` maps to nothing — so the line costs a gap at worst and
    // captures a mode where the board writes one.
    const mode = (location: string) => indeedAdapter(doc(header({ location })), URL).work_mode;

    expect(mode('Warszawa, mazowieckie')).toBeUndefined();
    expect(mode('Praca zdalna')).toBe('remote');
    expect(mode('Warszawa, mazowieckie • Praca hybrydowa')).toBe('hybrid');
  });
});
