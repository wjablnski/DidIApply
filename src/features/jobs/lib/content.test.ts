import { describe, expect, it } from 'vitest';

import { htmlToText, resolveContent } from './content';

describe('htmlToText', () => {
  it('drops <script> and <style> blocks entirely', () => {
    const html = '<p>Hello</p><script>alert(1)</script><style>.x{color:red}</style><p>World</p>';
    const text = htmlToText(html);
    expect(text).toContain('Hello');
    expect(text).toContain('World');
    expect(text).not.toContain('alert');
    expect(text).not.toContain('color:red');
  });

  it('strips HTML comments', () => {
    expect(htmlToText('<!-- secret --><p>Visible</p>')).toBe('Visible');
  });

  it('turns <br> and block-close tags into newlines', () => {
    expect(htmlToText('Line1<br>Line2</p>Line3')).toBe('Line1\nLine2\nLine3');
  });

  it('decodes named and numeric HTML entities', () => {
    expect(htmlToText('Tom &amp; Jerry &#39;s &nbsp;job')).toBe("Tom & Jerry 's job");
  });

  it('leaves unknown named entities untouched', () => {
    expect(htmlToText('caf&eacute; role')).toBe('caf&eacute; role');
  });

  it('collapses inline whitespace and caps blank lines at one paragraph break', () => {
    expect(htmlToText('<p>a   b</p>')).toBe('a b');
    expect(htmlToText('<div>a</div>\n\n\n<div>b</div>')).toBe('a\n\nb');
  });
});

describe('resolveContent', () => {
  it('prefers trimmed rawText when present', () => {
    expect(resolveContent({ rawText: '  hello  ' })).toBe('hello');
  });

  it('falls back to sanitized rawHtml when rawText is absent', () => {
    expect(resolveContent({ rawHtml: '<p>from html</p>' })).toBe('from html');
  });

  it('falls back to rawHtml when rawText is whitespace-only', () => {
    expect(resolveContent({ rawText: '   ', rawHtml: '<p>html</p>' })).toBe('html');
  });

  it('returns null when neither yields content', () => {
    expect(resolveContent({})).toBeNull();
    expect(resolveContent({ rawText: '   ' })).toBeNull();
    expect(resolveContent({ rawHtml: '<script>only()</script>' })).toBeNull();
  });
});
