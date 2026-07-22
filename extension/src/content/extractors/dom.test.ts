import { describe, expect, it } from 'vitest';

import {
  blockText,
  contractTypeFromText,
  firstBlockText,
  firstChipText,
  firstText,
  parseSalaryText,
  sectionAfterHeading,
  seniorityFromText,
  workModeFromText,
} from './dom';

function doc(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html');
}

describe('blockText', () => {
  it('separates block elements that textContent would run together', () => {
    const el = doc('<div id="d">Obowiązki<ul><li>pierwszy,</li><li>drugi,</li></ul></div>')
      .querySelector('#d');
    expect(el?.textContent).toContain('Obowiązkipierwszy'); // the bug being fixed
    expect(blockText(el)).toBe('Obowiązki\npierwszy,\ndrugi,');
  });

  it('keeps inline elements on the same line and collapses runs of spaces', () => {
    const el = doc('<p id="p">Znajomość <strong>Python</strong>   oraz <em>SQL</em></p>')
      .querySelector('#p');
    expect(blockText(el)).toBe('Znajomość Python oraz SQL');
  });

  it('collapses blank blocks instead of emitting stacked newlines', () => {
    const el = doc('<div id="d"><p>a</p><p></p><p><br></p><p>b</p></div>').querySelector('#d');
    expect(blockText(el)).toBe('a\nb');
  });

  it('is null for a missing element or one with no text', () => {
    expect(blockText(null)).toBeNull();
    expect(blockText(undefined)).toBeNull();
    expect(blockText(doc('<div id="d">   </div>').querySelector('#d'))).toBeNull();
  });
});

describe('firstBlockText', () => {
  it('returns the first selector that yields text', () => {
    const d = doc('<div class="a"></div><div class="b"><p>one</p><p>two</p></div>');
    expect(firstBlockText(d, ['.a', '.b'])).toBe('one\ntwo');
  });

  it('returns null when nothing matches', () => {
    expect(firstBlockText(doc('<p>x</p>'), ['.missing'])).toBeNull();
  });
});

describe('sectionAfterHeading', () => {
  it('returns the block text of the element following the matching heading', () => {
    const d = doc(`
      <h3>Tech stack</h3><div><p>Python</p></div>
      <h3>Job description</h3><div><p>First.</p><p>Second.</p></div>
    `);
    expect(sectionAfterHeading(d, /^job description$/i)).toBe('First.\nSecond.');
  });

  it('skips a matching heading with no usable sibling and keeps looking', () => {
    const d = doc('<h3>Opis</h3><div>  </div><h4>Opis</h4><div>Treść</div>');
    expect(sectionAfterHeading(d, /^opis$/i)).toBe('Treść');
  });

  it('returns null when no heading matches', () => {
    expect(sectionAfterHeading(doc('<h3>Benefits</h3><div>x</div>'), /^opis$/i)).toBeNull();
  });
});

describe('firstText', () => {
  it('returns the first non-empty trimmed match', () => {
    expect(firstText(doc('<h1></h1><h2>  Acme  </h2>'), ['h1', 'h2'])).toBe('Acme');
  });
  it('returns null when nothing matches', () => {
    expect(firstText(doc('<p>x</p>'), ['h1', '.missing'])).toBeNull();
  });
});

describe('parseSalaryText', () => {
  it('parses a range with a currency word', () => {
    expect(parseSalaryText('20 000 – 25 000 PLN')).toEqual({
      salary_min: 20000,
      salary_max: 25000,
      currency: 'PLN',
    });
  });
  it('parses a single figure with a symbol', () => {
    expect(parseSalaryText('€90,000')).toEqual({ salary_min: 90000, salary_max: 90000, currency: 'EUR' });
  });
  it('detects zł as PLN', () => {
    expect(parseSalaryText('12 000 zł').currency).toBe('PLN');
  });
  it('returns empty for null, undefined, or no numbers', () => {
    const empty = { salary_min: null, salary_max: null, currency: null };
    expect(parseSalaryText(null)).toEqual(empty);
    expect(parseSalaryText(undefined)).toEqual(empty);
    expect(parseSalaryText('competitive')).toEqual(empty);
  });
  it('keeps the currency even when no figure is present', () => {
    expect(parseSalaryText('USD, negotiable')).toEqual({ salary_min: null, salary_max: null, currency: 'USD' });
  });

  it('reads decimal commas as decimals, not thousands (hourly rates)', () => {
    // live pracuj.pl label, contract type included in the same container
    expect(parseSalaryText('140,00 – 180,00 zł net (+ VAT) / hr. | B2B contract')).toEqual({
      salary_min: 140,
      salary_max: 180,
      currency: 'PLN',
    });
    // live justjoin.it label: nbsp thousands + comma decimals
    expect(parseSalaryText('1 951,16 - 2 341,39 PLN')).toEqual({
      salary_min: 1951.16,
      salary_max: 2341.39,
      currency: 'PLN',
    });
  });

  it('maps contract-type labels in both languages', () => {
    expect(contractTypeFromText('| B2B contract')).toBe('contract');
    expect(contractTypeFromText('kontrakt B2B')).toBe('contract');
    expect(contractTypeFromText('umowa o pracę')).toBe('full_time');
    expect(contractTypeFromText('20 000 – 28 333 PLN brutto miesięcznie (UoP)')).toBe('full_time');
    // …but not inside a longer word, which is why the `uop` rule is bounded.
    expect(contractTypeFromText('Grupa Kapitałowa Uopex')).toBeNull();
    expect(contractTypeFromText('contract of employment')).toBe('full_time');
    expect(contractTypeFromText('umowa zlecenie')).toBe('temporary');
    expect(contractTypeFromText('umowa o dzieło')).toBe('temporary');
    expect(contractTypeFromText('umowa na zastępstwo')).toBe('temporary');
    expect(contractTypeFromText('staż / praktyki')).toBe('internship');
    expect(contractTypeFromText('część etatu')).toBe('part_time');
    expect(contractTypeFromText('pełny etat')).toBe('full_time');
    expect(contractTypeFromText('negotiable')).toBeNull();
    expect(contractTypeFromText(null)).toBeNull();
  });

  it('maps seniority labels in both languages, most-senior rules first', () => {
    expect(seniorityFromText('Senior')).toBe('senior');
    expect(seniorityFromText('starszy specjalista (Senior)')).toBe('senior');
    expect(seniorityFromText('senior specialist (Senior)')).toBe('senior');
    expect(seniorityFromText('młodszy specjalista')).toBe('junior');
    expect(seniorityFromText('specjalista (Mid / Regular)')).toBe('mid');
    expect(seniorityFromText('C-level')).toBe('lead');
    expect(seniorityFromText('kierownik / koordynator')).toBe('lead');
    expect(seniorityFromText('praktykant / stażysta')).toBe('intern');
    expect(seniorityFromText('Mid-Senior level')).toBe('senior');
    expect(seniorityFromText('Entry level')).toBe('junior');
    expect(seniorityFromText('Data Engineer')).toBeNull();
    expect(seniorityFromText(null)).toBeNull();
  });

  it('maps work-mode labels, mixed onsite/remote reading as hybrid', () => {
    expect(workModeFromText('Fully remote')).toBe('remote');
    expect(workModeFromText('praca zdalna')).toBe('remote');
    expect(workModeFromText('home office work')).toBe('remote');
    expect(workModeFromText('Hybrydowa')).toBe('hybrid');
    expect(workModeFromText('3 onsite / 2 remote')).toBe('hybrid');
    expect(workModeFromText('praca stacjonarna')).toBe('on_site');
    expect(workModeFromText('In-office')).toBe('on_site');
    expect(workModeFromText('elastyczne godziny')).toBeNull();
    expect(workModeFromText(null)).toBeNull();
  });

  it('firstChipText matches only whole-text leaf elements', () => {
    const d = doc(`
      <a href="/x"><h2><svg></svg>B2Bnetwork</h2></a>
      <p>We offer B2B or permanent contracts.</p>
      <div class="mui-hashed">B2B</div>
    `);
    expect(firstChipText(d, /^b2b$/i)).toBe('B2B');
    // no leaf equals exactly "permanent" — the sentence must not qualify
    expect(firstChipText(d, /^permanent$/i)).toBeNull();
  });

  it('ignores digits embedded in words like B2B', () => {
    expect(parseSalaryText('Kontrakt B2B')).toEqual({
      salary_min: null,
      salary_max: null,
      currency: null,
    });
    expect(parseSalaryText('B2B: 12 000 - 16 000 zł')).toEqual({
      salary_min: 12000,
      salary_max: 16000,
      currency: 'PLN',
    });
  });
});
