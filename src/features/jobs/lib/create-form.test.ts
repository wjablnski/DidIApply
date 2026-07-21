import { describe, expect, it } from 'vitest';

import { EMPTY_CREATE_FORM, buildCreatePayload, type CreateFormState } from './create-form';

const form = (over: Partial<CreateFormState> = {}): CreateFormState => ({
  ...EMPTY_CREATE_FORM,
  title: 'Backend Engineer',
  company: 'Acme',
  ...over,
});

describe('buildCreatePayload — required fields', () => {
  it('accepts a form with only the two required fields filled in', () => {
    const result = buildCreatePayload(form());
    expect(result.ok).toBe(true);
    expect(result.ok && result.value).toMatchObject({
      title: 'Backend Engineer',
      company: 'Acme',
      status: 'saved',
      url: null,
      salary_min: null,
      salary_max: null,
    });
  });

  it('reports both missing required fields at once, not one at a time', () => {
    const result = buildCreatePayload(form({ title: '', company: '' }));
    expect(result.ok).toBe(false);
    expect(result.ok === false && result.errors).toEqual({
      title: 'errorTitleRequired',
      company: 'errorCompanyRequired',
    });
  });

  it('treats a whitespace-only field as empty', () => {
    const result = buildCreatePayload(form({ title: '   ' }));
    expect(result.ok === false && result.errors.title).toBe('errorTitleRequired');
  });
});

describe('buildCreatePayload — money', () => {
  it('reads a blank salary as absent, not as zero', () => {
    // The difference between "this job pays nothing" and "I did not fill this in".
    const result = buildCreatePayload(form({ salary_min: '', salary_max: '' }));
    expect(result.ok && result.value.salary_min).toBeNull();
    expect(result.ok && result.value.salary_max).toBeNull();
  });

  it('accepts zero as a real value', () => {
    const result = buildCreatePayload(form({ salary_min: '0' }));
    expect(result.ok && result.value.salary_min).toBe(0);
  });

  it.each([
    ['plain digits', '12000', 12000],
    ['a thousands space', '12 000', 12000],
    ['a non-breaking space, which is what a Polish keyboard produces', '12 000', 12000],
    ['a decimal comma', '12000,50', 12000.5],
    ['a decimal point', '12000.50', 12000.5],
  ])('parses %s', (_label, raw, expected) => {
    const result = buildCreatePayload(form({ salary_min: raw }));
    expect(result.ok && result.value.salary_min).toBe(expected);
  });

  it.each([['letters', 'about 12k'], ['a negative amount', '-500']])(
    'rejects %s instead of silently producing NaN or 0',
    (_label, raw) => {
      const result = buildCreatePayload(form({ salary_min: raw }));
      expect(result.ok === false && result.errors.salary_min).toBe('errorSalaryNumber');
    },
  );

  it('rejects an upper bound below the lower one', () => {
    const result = buildCreatePayload(form({ salary_min: '9000', salary_max: '5000' }));
    expect(result.ok === false && result.errors.salary_max).toBe('errorSalaryOrder');
  });

  it('allows an upper bound equal to the lower one', () => {
    expect(buildCreatePayload(form({ salary_min: '9000', salary_max: '9000' })).ok).toBe(true);
  });

  it('does not complain about ordering when only one end is given', () => {
    expect(buildCreatePayload(form({ salary_max: '5000' })).ok).toBe(true);
  });
});

describe('buildCreatePayload — currency', () => {
  it('rejects a code that is not three letters', () => {
    const result = buildCreatePayload(form({ currency: 'PL' }));
    expect(result.ok === false && result.errors.currency).toBe('errorCurrency');
  });

  it('uppercases what the user typed', () => {
    const result = buildCreatePayload(form({ currency: 'pln' }));
    expect(result.ok && result.value.currency).toBe('PLN');
  });

  it('accepts a blank currency', () => {
    expect(buildCreatePayload(form({ currency: '' })).ok).toBe(true);
  });
});

describe('buildCreatePayload — url', () => {
  it('accepts a blank link', () => {
    const result = buildCreatePayload(form({ url: '' }));
    expect(result.ok && result.value.url).toBeNull();
  });

  it('accepts an http(s) link', () => {
    const result = buildCreatePayload(form({ url: 'https://boards.example/jobs/1' }));
    expect(result.ok && result.value.url).toBe('https://boards.example/jobs/1');
  });

  it.each([
    ['a javascript: URL — a script-execution sink, not a bad link', 'javascript:alert(1)'],
    ['a data: URL', 'data:text/html,<script>alert(1)</script>'],
    ['a bare domain with no scheme', 'boards.example/jobs/1'],
  ])('rejects %s', (_label, url) => {
    const result = buildCreatePayload(form({ url }));
    expect(result.ok === false && result.errors.url).toBe('errorUrl');
  });
});

describe('buildCreatePayload — optional selects', () => {
  it('maps an unchosen select to null rather than an empty string', () => {
    const result = buildCreatePayload(form());
    expect(result.ok && result.value).toMatchObject({
      work_mode: null,
      contract_type: null,
      seniority: null,
      description: null,
    });
  });

  it('passes chosen values through', () => {
    const result = buildCreatePayload(
      form({ work_mode: 'remote', contract_type: 'full_time', seniority: 'senior' }),
    );
    expect(result.ok && result.value).toMatchObject({
      work_mode: 'remote',
      contract_type: 'full_time',
      seniority: 'senior',
    });
  });

  it('carries a chosen status through, so a job can be added already applied', () => {
    const result = buildCreatePayload(form({ status: 'applied' }));
    expect(result.ok && result.value.status).toBe('applied');
  });
});
