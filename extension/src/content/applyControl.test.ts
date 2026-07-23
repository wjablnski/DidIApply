import { afterEach, describe, expect, it } from 'vitest';

import {
  applySelectorsForHost,
  findApplyAncestor,
  findApplyControl,
  isApplyControl,
  isApplyText,
} from './applyControl';

afterEach(() => {
  document.body.innerHTML = '';
});

describe('isApplyText', () => {
  it('matches Polish apply phrasing', () => {
    expect(isApplyText('Aplikuj')).toBe(true);
    expect(isApplyText('Aplikuj teraz')).toBe(true);
    expect(isApplyText('Złóż aplikację')).toBe(true);
    expect(isApplyText('Wyślij zgłoszenie')).toBe(true);
    // LinkedIn PL labels its Easy Apply button with these.
    expect(isApplyText('Łatwe aplikowanie')).toBe(true);
    expect(isApplyText('Aplikuj przez LinkedIn')).toBe(true);
  });

  it('matches English apply phrasing', () => {
    expect(isApplyText('Apply')).toBe(true);
    expect(isApplyText('Apply now')).toBe(true);
    expect(isApplyText('Easy Apply')).toBe(true);
    expect(isApplyText('Submit application')).toBe(true);
  });

  it('normalizes surrounding whitespace', () => {
    expect(isApplyText('  Aplikuj\n  teraz ')).toBe(true);
  });

  it('rejects unrelated labels and empty input', () => {
    expect(isApplyText('Zapisz')).toBe(false);
    expect(isApplyText('Send message')).toBe(false);
    expect(isApplyText('Submit')).toBe(false);
    expect(isApplyText('DidIApply · 42')).toBe(false); // our own overlay label must not match
    expect(isApplyText('')).toBe(false);
    expect(isApplyText(null)).toBe(false);
    expect(isApplyText(undefined)).toBe(false);
  });
});

describe('applySelectorsForHost', () => {
  it('returns selectors for known boards (incl. subdomains)', () => {
    expect(applySelectorsForHost('justjoin.it').length).toBeGreaterThan(0);
    expect(applySelectorsForHost('www.justjoin.it').length).toBeGreaterThan(0);
    expect(applySelectorsForHost('pracuj.pl').length).toBeGreaterThan(0);
  });

  it('is empty for unknown hosts', () => {
    expect(applySelectorsForHost('example.com')).toEqual([]);
  });
});

describe('findApplyControl', () => {
  it('finds the control via a site-specific selector', () => {
    document.body.innerHTML = '<a href="/job/apply">Zgłoś się</a>';
    const el = findApplyControl(document, 'justjoin.it');
    expect(el).not.toBeNull();
    expect(el?.tagName).toBe('A');
  });

  it('falls back to the text heuristic on unknown hosts', () => {
    document.body.innerHTML = '<button>Cancel</button><button id="go">Aplikuj teraz</button>';
    const el = findApplyControl(document, 'example.com');
    expect(el?.id).toBe('go');
  });

  it('matches an accessible label when text is absent', () => {
    document.body.innerHTML = '<button aria-label="Apply now"><svg></svg></button>';
    expect(findApplyControl(document, 'example.com')).not.toBeNull();
  });

  it('matches a submit input via its value', () => {
    document.body.innerHTML = '<input type="submit" value="Wyślij zgłoszenie" />';
    expect(findApplyControl(document, 'example.com')).not.toBeNull();
  });

  it('prefers the site selector over a text match', () => {
    document.body.innerHTML =
      '<button>Aplikuj</button><a data-test="button-apply" href="#">x</a>';
    const el = findApplyControl(document, 'pracuj.pl');
    expect(el?.tagName).toBe('A');
  });

  it('returns null when there is no apply control', () => {
    document.body.innerHTML = '<button>Zapisz</button><a href="#">Home</a>';
    expect(findApplyControl(document, 'example.com')).toBeNull();
  });

  it('finds LinkedIn Easy Apply via its site selector', () => {
    document.body.innerHTML = '<button class="jobs-apply-button">Easy Apply</button>';
    expect(findApplyControl(document, 'www.linkedin.com')).not.toBeNull();
  });

  it('finds Indeed’s apply control, whose label matches no apply vocabulary', () => {
    // Verbatim from the sampled postings: a `<button>` carrying an `href`, and a
    // noun-phrase label the text heuristic will never match.
    document.body.innerHTML =
      '<div id="applyButtonLinkContainer"><div><button href="https://pl.indeed.com/applystart?jk=1"><span>Aplikacja w witrynie firmy</span></button></div></div>';

    expect(isApplyText('Aplikacja w witrynie firmy')).toBe(false);
    const control = findApplyControl(document, 'pl.indeed.com');
    expect(control?.tagName).toBe('BUTTON');
    // And a click on the label inside it still resolves to the control.
    expect(findApplyAncestor(document.querySelector('span')!, 'pl.indeed.com')).toBe(control);
  });
});

describe('isApplyControl', () => {
  it('matches a site selector or apply text, and rejects others', () => {
    document.body.innerHTML =
      '<a data-test="button-apply" href="#">x</a><button>Aplikuj</button><button>Zapisz</button>';
    const [siteEl, textEl, otherEl] = Array.from(document.querySelectorAll('a, button'));
    expect(isApplyControl(siteEl, 'pracuj.pl')).toBe(true);
    expect(isApplyControl(textEl, 'example.com')).toBe(true);
    expect(isApplyControl(otherEl, 'example.com')).toBe(false);
  });
});

describe('isApplyControl — containers must not count as apply buttons', () => {
  // Regression: a LinkedIn results card is one big link containing the title
  // link AND an "Łatwe aplikowanie" badge. Matching its textContent made merely
  // opening a posting auto-save it.
  const CARD = `
    <a id="card" href="/jobs/view/123/">
      <a id="title" href="/jobs/view/123/">Software Engineer (AI Training)</a>
      <span>Alignerr · Remote</span>
      <span>Łatwe aplikowanie</span>
    </a>`;

  it('rejects a card that wraps other controls', () => {
    document.body.innerHTML = CARD;
    expect(isApplyControl(document.querySelector('#card')!, 'linkedin.com')).toBe(false);
  });

  it('rejects the card title itself', () => {
    document.body.innerHTML = CARD;
    expect(isApplyControl(document.querySelector('#title')!, 'linkedin.com')).toBe(false);
  });

  it('rejects a leaf control carrying a paragraph of text', () => {
    document.body.innerHTML =
      '<button id="b">Aplikuj na to stanowisko, jeśli spełniasz wszystkie wymagania opisane powyżej w sekcji obowiązków</button>';
    expect(isApplyControl(document.querySelector('#b')!, 'example.com')).toBe(false);
  });

  it('still accepts the real Easy Apply button (icon + short label)', () => {
    document.body.innerHTML =
      '<button id="apply"><span><svg></svg><span>Łatwe aplikowanie</span></span></button>';
    expect(isApplyControl(document.querySelector('#apply')!, 'linkedin.com')).toBe(true);
  });

  it('a site selector stays conclusive even for a wrapping element', () => {
    document.body.innerHTML = '<button class="jobs-apply-button"><a href="#">x</a></button>';
    expect(isApplyControl(document.querySelector('.jobs-apply-button')!, 'linkedin.com')).toBe(true);
  });
});

describe('findApplyAncestor', () => {
  it('does not treat opening a results card as an apply click', () => {
    document.body.innerHTML = `
      <a id="card" href="/jobs/view/123/">
        <a id="title" href="/jobs/view/123/">Software Engineer</a>
        <span>Łatwe aplikowanie</span>
      </a>`;
    const title = document.querySelector('#title')!;
    expect(findApplyAncestor(title, 'linkedin.com')).toBeNull();
  });

  it('resolves the control from a nested click target', () => {
    document.body.innerHTML = '<button id="b">Aplikuj <span id="inner">teraz</span></button>';
    const inner = document.querySelector('#inner')!;
    expect(findApplyAncestor(inner, 'example.com')?.id).toBe('b');
  });

  it('walks past a non-apply candidate to an apply ancestor', () => {
    // An inner button that is NOT the apply action, wrapped by the apply link.
    document.body.innerHTML =
      '<a id="outer" href="/jobs/apply"><button id="icon">Zapisz</button></a>';
    const icon = document.querySelector('#icon')!;
    expect(findApplyAncestor(icon, 'justjoin.it')?.id).toBe('outer');
  });

  it('returns null for clicks outside any apply control', () => {
    document.body.innerHTML = '<div id="d"><button>Zapisz</button></div>';
    const el = document.querySelector('#d')!;
    expect(findApplyAncestor(el, 'example.com')).toBeNull();
  });
});
