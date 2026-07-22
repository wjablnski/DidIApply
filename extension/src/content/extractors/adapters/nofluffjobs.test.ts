import { describe, expect, it } from 'vitest';

import fixture from './__fixtures__/nofluffjobs.html?raw';
import { noFluffJobsAdapter } from './nofluffjobs';

function doc(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html');
}

describe('noFluffJobsAdapter', () => {
  it('reads the whole draft off a real posting', () => {
    const draft = noFluffJobsAdapter(doc(fixture));

    expect(draft).toMatchObject({
      title: 'XSLT/.NET Developer (he/she)',
      company: 'ASTEK Polska',
      salary_min: 20160,
      salary_max: 25200,
      currency: 'PLN',
      contract_type: 'contract',
      seniority: 'senior',
      work_mode: 'remote',
    });
    expect(draft.description).toContain('Projektowanie i wdrażanie transformacji XSLT.');
  });

  it('captures every posting section, not just the offer description', () => {
    const description = noFluffJobsAdapter(doc(fixture)).description ?? '';

    // The bug this pins: JSON-LD ships only "Offer description", so a draft built
    // from it alone loses the requirements and the responsibilities — most of
    // what the posting actually says.
    expect(description).toContain('masz silne, praktyczne doświadczenie w pracy z XSLT');
    expect(description).toContain('realizacja migracji z XSLT do .NET');
    expect(description).toContain('Recruitment language: Polish');

    // Headings are kept, so each block says what it is.
    expect(description).toContain('Requirements description');
    expect(description).toContain('Your responsibilities');
  });

  it('reads a section whose body is not wrapped in the read-more expander', () => {
    // "Your responsibilities" renders a bare <ol> straight into the section,
    // unlike the two sections above it — anchoring on `nfj-read-more` dropped it.
    const draft = noFluffJobsAdapter(
      doc(`
        <section id="posting-tasks" data-cy-section="JobOffer_DailyTasks">
          <h2>Zakres obowiązków</h2>
          <ol><li>Define and implement security hardening standards.</li></ol>
        </section>
      `),
    );
    expect(draft.description).toBe(
      'Zakres obowiązków\nDefine and implement security hardening standards.',
    );
  });

  it('drops the translate toggle and the off-screen popovers as the chrome they are', () => {
    const description = noFluffJobsAdapter(doc(fixture)).description ?? '';
    expect(description).not.toContain('Show translation');
    expect(description).not.toContain('Original text.');
    expect(description).not.toContain('Interviews are held remotely.');
  });

  it('emits a nested section once, through its outermost match', () => {
    // Observed on other postings: JobOffer_Requirements wraps sub-sections of its
    // own. Taking every match would print that text twice.
    const description = noFluffJobsAdapter(
      doc(`
        <section data-cy-section="JobOffer_Requirements">
          <h2>Opis wymagań</h2>
          <section id="posting-must-have"><ul><li>Kubernetes</li></ul></section>
        </section>
      `),
    ).description;

    expect(description).toBe('Opis wymagań\nKubernetes');
  });

  it('skips a matching section that is nothing but chrome', () => {
    // Once the translate toggle is removed the section holds no text at all —
    // it must not contribute an empty block to the joined description.
    const draft = noFluffJobsAdapter(
      doc(`
        <section data-cy-section="JobOffer_Requirements">
          <common-posting-translate-section><button> Show translation </button></common-posting-translate-section>
        </section>
        <section id="posting-tasks"><h2>Zakres obowiązków</h2><ol><li>Migracja.</li></ol></section>
      `),
    );

    expect(draft.description).toBe('Zakres obowiązków\nMigracja.');
  });

  it('reads no description from a page that renders no posting section', () => {
    const draft = noFluffJobsAdapter(doc('<section id="other-thing">Similar postings</section>'));
    expect(draft.description).toBeUndefined();
  });

  it('ignores the "Salary details" popover restating the same job in another unit', () => {
    // The fixture's popover says 120 – 150 PLN per hour for the same posting.
    const draft = noFluffJobsAdapter(doc(fixture));
    expect(draft.salary_min).toBe(20160);
    expect(draft.salary_max).toBe(25200);
  });

  it('skips the popover by containment, not by document order', () => {
    const draft = noFluffJobsAdapter(
      doc(`
        <common-posting-original-salaries>
          <common-posting-salaries-list>
            <div class="salary"><h4>120 – 150 PLN</h4><div class="type">+ VAT (B2B) per hour</div></div>
          </common-posting-salaries-list>
        </common-posting-original-salaries>
        <common-posting-salaries-list>
          <div class="salary"><h4>20 160 – 25 200 PLN</h4><div class="type">+ VAT (B2B) per month</div></div>
        </common-posting-salaries-list>
      `),
    );
    expect(draft).toMatchObject({ salary_min: 20160, salary_max: 25200 });
  });

  it('reads no salary from a list that renders no block', () => {
    const draft = noFluffJobsAdapter(doc('<common-posting-salaries-list></common-posting-salaries-list>'));
    expect(draft).toEqual({});
  });

  it('omits the keys it cannot read rather than writing a null or a guess', () => {
    // "Undisclosed salary" renders the block with no figures and no caption.
    const draft = noFluffJobsAdapter(
      doc(`
        <common-posting-salaries-list>
          <div class="salary"><h4>Undisclosed Salary</h4></div>
        </common-posting-salaries-list>
      `),
    );
    expect(draft).toEqual({});
  });

  it('takes the first salary block whole when a posting lists two contract types', () => {
    // Not observed live — every sampled posting headlined one contract type — so
    // this pins the §6.1 guarantee: never a min from one block and a max from
    // the other, and the contract type read from the same block as the figures.
    const draft = noFluffJobsAdapter(
      doc(`
        <common-posting-header><h1>Backend Engineer</h1></common-posting-header>
        <a id="postingCompanyUrl">Acme</a>
        <common-posting-salaries-list>
          <div class="salary">
            <h4>20 000 – 28 000 PLN</h4>
            <div class="type">+ VAT (B2B) per month</div>
          </div>
          <div class="salary">
            <h4>16 000 – 19 000 PLN</h4>
            <div class="type">gross per month (UoP)</div>
          </div>
        </common-posting-salaries-list>
      `),
    );

    expect(draft).toMatchObject({
      salary_min: 20000,
      salary_max: 28000,
      contract_type: 'contract',
    });
  });

  it('returns a partial draft for a posting missing every optional field', () => {
    const draft = noFluffJobsAdapter(
      doc(`
        <common-posting-header><h1>QA Engineer</h1></common-posting-header>
        <a id="postingCompanyUrl">Acme</a>
      `),
    );

    expect(draft).toEqual({ title: 'QA Engineer', company: 'Acme' });
  });

  it('omits work mode for a bare city list, which says nothing about how the role is worked', () => {
    const draft = noFluffJobsAdapter(
      doc('<li common-posting-locations-provinces="">Warszawa, Kraków</li>'),
    );
    expect(draft.work_mode).toBeUndefined();
  });

  it('returns an empty draft on a page it does not recognise, without throwing', () => {
    expect(noFluffJobsAdapter(doc('<main>Nothing here.</main>'))).toEqual({});
  });
});
