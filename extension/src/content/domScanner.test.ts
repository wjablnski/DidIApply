import { describe, expect, it } from 'vitest';

import { detectSignals, extractText, findTitleElement, scanPage } from './domScanner';

function docFrom(html: string): Document {
  const doc = document.implementation.createHTMLDocument('test');
  doc.body.innerHTML = html;
  return doc;
}

describe('findTitleElement', () => {
  it('prefers a specific job-title selector over a bare h1', () => {
    const doc = docFrom('<h1>Page</h1><div class="job-title">Senior Engineer</div>');
    expect(findTitleElement(doc)?.textContent).toBe('Senior Engineer');
  });

  it('falls back to h1', () => {
    const doc = docFrom('<h1>Backend Engineer</h1>');
    expect(findTitleElement(doc)?.textContent).toBe('Backend Engineer');
  });

  it('returns null when no non-empty title exists', () => {
    expect(findTitleElement(docFrom('<h1>   </h1><p>body</p>'))).toBeNull();
  });
});

describe('extractText', () => {
  it('strips scripts/styles and collapses whitespace', () => {
    const doc = docFrom('<p>Hello   world</p><script>evil()</script><style>.x{}</style>');
    const text = extractText(doc);
    expect(text).toBe('Hello world');
    expect(text).not.toContain('evil');
  });
});

describe('detectSignals', () => {
  it('detects posted-date and applicant-count phrases', () => {
    expect(detectSignals('Posted 3 days ago · Over 200 applicants')).toEqual({
      postedDateText: '3 days ago',
      applicantCountText: 'Over 200 applicants',
    });
  });

  it('detects Polish LinkedIn phrasing, including abbreviated units', () => {
    expect(detectSignals('Warszawa · 4 miesiące temu · 98 kandydatów')).toEqual({
      postedDateText: '4 miesiące temu',
      applicantCountText: '98 kandydatów',
    });
    expect(detectSignals('2 tyg. temu · Ponad 100 kandydatów')).toEqual({
      postedDateText: '2 tyg. temu',
      applicantCountText: 'Ponad 100 kandydatów',
    });
  });

  it('picks the date phrase nearest before the applicant count on list+detail pages', () => {
    // LinkedIn search: every list card carries its own date; the applicant count
    // exists only in the opened job's top card.
    const text =
      'Frontend Dev 3 dni temu · Backend Dev 2 tyg. temu · ' +
      'Otwarta oferta 4 miesiące temu · 98 kandydatów · opis stanowiska';
    expect(detectSignals(text).postedDateText).toBe('4 miesiące temu');
  });

  it('flags a repost marker attached to the chosen date phrase only', () => {
    expect(detectSignals('Ponownie opublikowano 2 tyg. temu · 98 kandydatów').repostHint).toBe(
      true,
    );
    expect(detectSignals('Reposted 3 weeks ago · 120 applicants').repostHint).toBe(true);
    // repost label on someone else's list card must not taint the open posting
    const listNoise = 'Reposted 1 week ago · Other Job · 4 miesiące temu · 98 kandydatów';
    expect(detectSignals(listNoise).repostHint).toBeUndefined();
  });

  it('returns an empty object when nothing matches', () => {
    expect(detectSignals('A great place to work')).toEqual({});
  });
});

describe('scanPage', () => {
  it('assembles title, text, and signals', () => {
    const doc = docFrom(
      '<div class="job-title">Data Scientist</div><p>Join us. Posted 2 weeks ago. 150 applicants.</p>',
    );
    const result = scanPage(doc);
    expect(result.pageTitle).toBe('Data Scientist');
    expect(result.rawText).toContain('Join us');
    expect(result.signals.postedDateText).toBe('2 weeks ago');
    expect(result.signals.applicantCountText).toBe('150 applicants');
  });
});
