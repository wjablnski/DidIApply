import { describe, expect, it } from 'vitest';

import fixture from './__fixtures__/rocketjobs.html?raw';
import { rocketJobsAdapter } from './rocketjobs';

const URL =
  'https://rocketjobs.pl/oferta-pracy/blockwise-head-of-brand-content-warszawa-marketing-marketing';

function doc(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html');
}

/** A minimal posting page: an `h1` one level inside a card that carries the chips. */
function card(chips: string[], extra = ''): string {
  return `
    <div class="MuiStack-root mui-h792gt">
      <div class="MuiStack-root mui-12fglbe"><h1>Specjalista ds. Marketingu</h1></div>
      <a href="/oferty-pracy/wszystkie-lokalizacje?companies=Blockwise"><h2>Blockwise</h2></a>
      ${chips.map((chip) => `<div class="mui-k43nrs"><div class="mui-jikuwi">${chip}</div></div>`).join('')}
      ${extra}
    </div>
  `;
}

describe('rocketJobsAdapter', () => {
  it('reads the posting off its own card', () => {
    const draft = rocketJobsAdapter(doc(fixture), URL);

    expect(draft).toMatchObject({
      title: 'Head of Brand & Content',
      company: 'Blockwise',
      salary_min: 16000,
      salary_max: 22000,
      currency: 'PLN',
      contract_type: 'contract',
      seniority: 'senior',
      work_mode: 'hybrid',
    });
  });

  it('captures the posting body under its section heading', () => {
    const description = rocketJobsAdapter(doc(fixture), URL).description ?? '';

    expect(description).toContain('Budujemy');
    expect(description).toContain('Trening i fine-tuning modeli');
    // Read out of the DOM, so no markup reaches the draft.
    expect(description).not.toContain('<strong>');
    // The heading itself is the anchor, not part of the body.
    expect(description).not.toContain('Opis stanowiska');
  });

  it('never reads the recommendation carousel’s chips', () => {
    // The fixture's carousel tile states a *different* posting's facts in the
    // identical vocabulary: "Praca stacjonarna", "Młodszy specjalista / Junior",
    // "UoP", "Niepełny etat", "8 000 - 11 000 PLN". Every field below would take
    // the tile's value if chips were read document-wide.
    const draft = rocketJobsAdapter(doc(fixture), URL);

    expect(draft.work_mode).not.toBe('on_site');
    expect(draft.seniority).not.toBe('junior');
    expect(draft.contract_type).not.toBe('part_time');
    expect(draft.salary_min).not.toBe(8000);
  });

  it('reads no chips at all when the posting’s own card cannot be found', () => {
    // A gap beats a stranger's facts: the only chips left on such a page belong
    // to the carousel. Title, company and body are still read — they are
    // anchored on the page, not on the card.
    //
    // This case also pins the upper stop: `<body>` contains the carousel, so a
    // climb that did not stop there would have found a "card" and read every one
    // of the tile's chips — which is what it did before the guard existed.
    const orphaned = doc(`
      <h1>Specjalista ds. Marketingu</h1>
      <a href="/oferty-pracy/wszystkie-lokalizacje?companies=Blockwise"><h2>Blockwise</h2></a>
      <div class="slick-slide">
        <span>Praca stacjonarna</span>
        <span>Młodszy specjalista / Junior</span>
        <span>8 000 - 11 000 PLN</span>
      </div>
    `);
    const draft = rocketJobsAdapter(orphaned, URL);

    expect(draft).toEqual({ title: 'Specjalista ds. Marketingu', company: 'Blockwise' });
  });

  it('gives up rather than climbing out of the card', () => {
    // Six levels is twice the depth observed on every sampled posting. Beyond
    // it, whatever carries a work-mode chip is no longer plausibly this
    // posting's card — the carousel and the page shell both do, further up.
    const deep = doc(`
      <div class="mui-h792gt">
        <div class="mui-jikuwi">Praca zdalna</div>
        <div><div><div><div><div><div><div>
          <h1>Specjalista ds. Marketingu</h1>
        </div></div></div></div></div></div></div>
      </div>
    `);

    expect(rocketJobsAdapter(deep, URL)).toEqual({ title: 'Specjalista ds. Marketingu' });
  });

  it('reads nothing on a listing, which the registry dispatches to all the same', () => {
    // `/oferty-pracy/...` is one letter from a posting URL. Its own h1 is a
    // headline, and pairing it with the first tile's employer would invent a
    // posting that does not exist.
    const listing = doc('<h1>Praca: Wszystkie oferty - 46 117 ofert pracy</h1>');

    expect(
      rocketJobsAdapter(listing, 'https://rocketjobs.pl/oferty-pracy/wszystkie-lokalizacje'),
    ).toEqual({});
  });

  it('lets a non-employment form outrank the workload chip', () => {
    // Observed on the fixture posting: "Kontrakt B2B" + "B2B". A full-time B2B
    // engagement is a contract, not employment.
    expect(
      rocketJobsAdapter(doc(card(['Pełny etat', 'B2B', 'Praca zdalna'])), URL).contract_type,
    ).toBe('contract');
    expect(
      rocketJobsAdapter(doc(card(['Pełny etat', 'Umowa zlecenie', 'Praca zdalna'])), URL)
        .contract_type,
    ).toBe('temporary');
  });

  it('lets the workload chip refine an employment contract', () => {
    // "UoP" says nothing about hours, and full_time/part_time is exactly what
    // our enum records there.
    expect(
      rocketJobsAdapter(doc(card(['Niepełny etat', 'UoP', 'Praca zdalna'])), URL).contract_type,
    ).toBe('part_time');
    expect(
      rocketJobsAdapter(doc(card(['Pełny etat', 'UoP', 'Praca zdalna'])), URL).contract_type,
    ).toBe('full_time');
  });

  it('falls back to the workload alone when the posting names several forms', () => {
    // "UoP, B2B" and "Dowolna" match no single form. Narrowing to whichever is
    // written first would record a claim the employer did not make.
    expect(
      rocketJobsAdapter(doc(card(['Pełny etat', 'UoP, B2B', 'Praca zdalna'])), URL).contract_type,
    ).toBe('full_time');
    expect(
      rocketJobsAdapter(doc(card(['Niepełny etat', 'Dowolna', 'Praca zdalna'])), URL).contract_type,
    ).toBe('part_time');
  });

  it('locates the card on a work mode our enum cannot represent', () => {
    // "Praca mobilna" is field work — no `work_mode` value fits — but it still
    // anchors the card, so the posting's other chips are read rather than lost.
    const draft = rocketJobsAdapter(
      doc(card(['Pełny etat', 'UoP', 'Praca mobilna', 'Specjalista / Mid'])),
      URL,
    );

    expect(draft.work_mode).toBeUndefined();
    expect(draft.seniority).toBe('mid');
    expect(draft.contract_type).toBe('full_time');
  });

  it('maps the board’s closed seniority vocabulary, and nothing else', () => {
    const seniority = (chip: string) =>
      rocketJobsAdapter(doc(card(['Praca zdalna', chip])), URL).seniority;

    expect(seniority('Praktyka / Staż')).toBe('intern');
    expect(seniority('Młodszy specjalista / Junior')).toBe('junior');
    expect(seniority('Specjalista / Mid')).toBe('mid');
    expect(seniority('Starszy specjalista / Senior')).toBe('senior');
    expect(seniority('Kierownik / Manager')).toBe('lead');
    expect(seniority('Dyrektor / C-level')).toBe('lead');
    // A job title, not a chip — the pattern is anchored so prose cannot qualify.
    expect(seniority('Starszy specjalista ds. rekrutacji')).toBeUndefined();
  });

  it('parses the salary line with its non-breaking thousands separators', () => {
    const single = rocketJobsAdapter(doc(card(['Praca zdalna'], '<span>5&nbsp;457 PLN</span>')), URL);

    expect(single.salary_min).toBe(5457);
    expect(single.salary_max).toBe(5457);
    expect(single.currency).toBe('PLN');
  });

  it('states no salary when the posting does not', () => {
    const draft = rocketJobsAdapter(doc(card(['Pełny etat', 'UoP', 'Praca zdalna'])), URL);

    expect(draft.salary_min).toBeUndefined();
    expect(draft.salary_max).toBeUndefined();
    expect(draft.currency).toBeUndefined();
  });
});
