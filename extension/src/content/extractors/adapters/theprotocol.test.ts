import { describe, expect, it } from 'vitest';

import fixture from './__fixtures__/theprotocol.html?raw';
import { theProtocolAdapter } from './theprotocol';

const URL = 'https://theprotocol.it/szczegoly/praca/kotlin-developer-regular-ai-forecast-warszawa,oferta,01000000-7356-139f-6ce2-08dee7fa7a60';

function doc(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html');
}

describe('theProtocolAdapter', () => {
  it('reads the whole draft off a real posting', () => {
    // This board publishes no JobPosting JSON-LD, so the adapter is the entire
    // draft — every mandatory field included.
    const draft = theProtocolAdapter(doc(fixture), URL);

    expect(draft).toMatchObject({
      title: 'Kotlin Developer (Regular) — AI Forecast',
      company: 'AIFORECAST SPÓŁKA Z OGRANICZONĄ ODPOWIEDZIALNOŚCIĄ',
      salary_min: 13000,
      salary_max: 15000,
      currency: 'PLN',
      contract_type: 'full_time',
      seniority: 'mid',
      work_mode: 'remote',
      postedAt: '2026-07-22T14:06:48.163Z',
      validThrough: '2026-08-21T21:59:59.000Z',
    });
  });

  it('captures every posting section, headings kept', () => {
    const description = theProtocolAdapter(doc(fixture), URL).description ?? '';

    expect(description).toContain('Wymagania');
    expect(description).toContain('Praktyczna znajomość Ktor.');
    expect(description).toContain('O projekcie');
    expect(description).toContain('Wynagrodzenie i warunki');
    expect(description).toContain('realny wpływ na rozwój firmy');
    expect(description).toContain('AI Forecast to startup');
  });

  it('never captures the board’s own AI summary of the posting', () => {
    // theprotocol.it renders "Podsumowanie wygenerowane przez AI" above the
    // posting. It is another vendor's model talking about the offer, not what
    // the employer published — Spec 02 keeps the pipeline deterministic.
    const description = theProtocolAdapter(doc(fixture), URL).description ?? '';

    expect(description).not.toContain('Podsumowanie wygenerowane przez AI');
    expect(description).not.toContain('łącząca dane z KRS i dokumentów korporacyjnych');
  });

  it('takes the first contract block whole when a posting offers two', () => {
    // The fixture is such a posting (data-is-single="false"): "umowa o pracę"
    // and "umowa zlecenie". Spec 16 §6.1 — never a figure from one block and a
    // contract type from the other.
    const draft = theProtocolAdapter(doc(fixture), URL);

    expect(draft.contract_type).toBe('full_time');
    expect(draft.salary_min).toBe(13000);
    expect(draft.salary_max).toBe(15000);
  });

  it('reads an English posting, whose period is written "/ mth."', () => {
    const draft = theProtocolAdapter(
      doc(`
        <div data-test="section-contract">
          <span data-test="text-contractSalary">18&nbsp;900 - 27&nbsp;300<span> zł</span></span>
          <span data-test="text-contractUnits">net (+ VAT)</span>
          <span data-test="text-contractTimeUnits">/ mth.</span>
          <span data-test="text-contractName">B2B contract (full-time)</span>
        </div>
      `),
      URL,
    );

    expect(draft).toMatchObject({
      salary_min: 18900,
      salary_max: 27300,
      currency: 'PLN',
      contract_type: 'contract',
    });
  });

  it('omits a salary quoted on any period other than a month', () => {
    // `ExtractedJobDraft` has no period field, so an hourly figure in
    // `salary_min` renders a number the posting never showed. The contract type
    // is still legible, so it is kept.
    const draft = theProtocolAdapter(
      doc(`
        <div data-test="section-contract">
          <span data-test="text-contractSalary">150<span> zł</span></span>
          <span data-test="text-contractTimeUnits">/ godz.</span>
          <span data-test="text-contractName">kontrakt B2B (pełny etat)</span>
        </div>
      `),
      URL,
    );

    expect(draft).toEqual({ contract_type: 'contract' });
  });

  it('omits a salary whose block states no period at all', () => {
    // Not observed live — every sampled block that printed figures printed a
    // period next to them. Pinned because the alternative is guessing "monthly"
    // for a number whose unit the posting never gave.
    const draft = theProtocolAdapter(
      doc(`
        <div data-test="section-contract">
          <span data-test="text-contractSalary">13&nbsp;000 - 15&nbsp;000<span> zł</span></span>
          <span data-test="text-contractName">umowa o pracę (pełny etat)</span>
        </div>
      `),
      URL,
    );

    expect(draft).toEqual({ contract_type: 'full_time' });
  });

  it('writes no figure a monthly block states in words rather than numbers', () => {
    const draft = theProtocolAdapter(
      doc(`
        <div data-test="section-contract">
          <span data-test="text-contractSalary">do uzgodnienia</span>
          <span data-test="text-contractTimeUnits">/ mies.</span>
          <span data-test="text-contractName">umowa o pracę (pełny etat)</span>
        </div>
      `),
      URL,
    );

    expect(draft).toEqual({ contract_type: 'full_time' });
  });

  it('keeps the contract type of a posting that discloses no salary', () => {
    // Observed on 2 of 6 sampled postings: the block renders the contract name
    // and nothing else.
    const draft = theProtocolAdapter(
      doc('<div data-test="section-contract"><span data-test="text-contractName">kontrakt B2B (pełny etat)</span></div>'),
      URL,
    );

    expect(draft).toEqual({ contract_type: 'contract' });
  });

  it('writes no contract type for a label the shared mapping does not know', () => {
    const draft = theProtocolAdapter(
      doc('<div data-test="section-contract"><span data-test="text-contractName">inna forma współpracy</span></div>'),
      URL,
    );

    expect(draft).toEqual({});
  });

  it('omits work mode when the posting accepts more than one', () => {
    // "hybrydowa • stacjonarna" is the employer saying either will do. The
    // column holds one value, and narrowing it would assert a claim the posting
    // did not make (Spec 16 §2).
    const draft = theProtocolAdapter(
      doc(`
        <span data-test="content-workModes">hybrydowa • stacjonarna</span>
        <span data-test="content-positionLevels">junior</span>
      `),
      URL,
    );

    expect(draft.work_mode).toBeUndefined();
    expect(draft.seniority).toBe('junior');
  });

  it('omits seniority when the posting accepts more than one level', () => {
    const draft = theProtocolAdapter(
      doc('<span data-test="content-positionLevels">mid • senior</span>'),
      URL,
    );

    expect(draft.seniority).toBeUndefined();
  });

  it('falls back to the labelled employer row, without its own label', () => {
    // `text-offerEmployer` prefixes the name with "Firma: " / "Company: ".
    const draft = theProtocolAdapter(
      doc('<h2 data-test="text-offerEmployer"><span>Company: </span>Sii Sp. z o.o.</h2>'),
      URL,
    );

    expect(draft.company).toBe('Sii Sp. z o.o.');
  });

  it('accepts the board’s shorter shared-link URL shape', () => {
    // The same posting is served at /szczegoly/praca/<slug>,oferta,<id> (what
    // the board's own listings link to) and at /praca/<slug>,oferta,<id> (what
    // shared and externally-referred links use). Different routes, same markup,
    // and — what the payload guard depends on — the same `,oferta,<id>` grammar,
    // query string included.
    const draft = theProtocolAdapter(
      doc(fixture),
      'https://theprotocol.it/praca/kotlin-developer-regular-ai-forecast-warszawa,oferta,01000000-7356-139f-6ce2-08dee7fa7a60?s=-106043&searchId=4227ede9',
    );

    expect(draft.title).toBe('Kotlin Developer (Regular) — AI Forecast');
    expect(draft.postedAt).toBe('2026-07-22T14:06:48.163Z');
  });

  it('ignores a __NEXT_DATA__ payload describing a different posting', () => {
    // Next.js does not refresh the SSR payload on a client-side route change,
    // so on the second offer the user opens it still describes the first. Same
    // stale-node hazard as Spec 16 §3.1, and the same answer: prove identity.
    const draft = theProtocolAdapter(
      doc(fixture),
      'https://theprotocol.it/szczegoly/praca/senior-kotlin-developer,oferta,01000000-7356-139f-2d01-08dee7fa6e74',
    );

    expect(draft.postedAt).toBeUndefined();
    expect(draft.validThrough).toBeUndefined();
    // The DOM is still the open posting's, so everything else survives.
    expect(draft.title).toBe('Kotlin Developer (Regular) — AI Forecast');
  });

  it('survives a payload that is not JSON, has no offer, or dates it cannot parse', () => {
    const broken = theProtocolAdapter(
      doc('<script id="__NEXT_DATA__" type="application/json">{not json</script>'),
      URL,
    );
    expect(broken).toEqual({});

    const empty = theProtocolAdapter(
      doc('<script id="__NEXT_DATA__" type="application/json">{"props":{}}</script>'),
      URL,
    );
    expect(empty).toEqual({});

    const unparseable = theProtocolAdapter(
      doc(`
        <script id="__NEXT_DATA__" type="application/json">
          {"props":{"pageProps":{"offer":{"id":"01000000-7356-139f-6ce2-08dee7fa7a60","publicationDetails":{"dateOfInitialPublicationUtc":"wczoraj","archivizationDateUtc":null}}}}}
        </script>
      `),
      URL,
    );
    expect(unparseable).toEqual({});
  });

  it('skips a section wrapper that renders no text', () => {
    const draft = theProtocolAdapter(
      doc('<div data-test="PROJECT" id="PROJECT"></div><div data-test="ABOUT_US" id="ABOUT_US"><p>Kim jesteśmy.</p></div>'),
      URL,
    );

    expect(draft.description).toBe('Kim jesteśmy.');
  });

  it('emits a nested section once, through its outermost wrapper', () => {
    const draft = theProtocolAdapter(
      doc(
        '<div data-test="REQUIREMENTS" id="REQUIREMENTS"><h2>Wymagania</h2><div data-test="PROJECT" id="PROJECT">Kotlin</div></div>',
      ),
      URL,
    );

    expect(draft.description).toBe('Wymagania\nKotlin');
  });

  it('returns an empty draft on a page it does not recognise, without throwing', () => {
    expect(theProtocolAdapter(doc('<main>Nothing here.</main>'), URL)).toEqual({});
  });
});
