// Phase 29a — build the candidate comparison sheet (Spec 27 §3.3).
//
// The sheet has to show every candidate at 16/32/48/128/512 at TRUE pixel size, on a
// light and a dark ground, plus one monochrome row. It reads the candidate SVGs off
// disk and inlines them, so the sheet cannot drift from the marks it claims to show —
// the same "one source" rule the marks themselves are built on (§2).
//
// Monochrome is produced by substituting the two token colours the marks are authored
// with. That is a fair test: Chrome's toolbar and several store contexts flatten colour,
// and a mark that needs its colour to be identifiable disappears exactly where it matters.
//
//   node scripts/mark-sheet.mjs   ->   design/marks/sheet.html
//
// Rasterization is NOT done here. 29b generates the PNGs with the Chromium that
// Playwright already installs (§4.4); an SVG rendered at 16px by that same engine is
// what the toolbar will show, which is all this sheet needs to be honest.

import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const MARKS = join(HERE, '..', 'design', 'marks');
const OUT = join(MARKS, 'sheet.html');

/** The tokens the candidates are authored with (src/app/globals.css). */
const GROUND = '#3452e1';
const MARK = '#ffffff';

const SIZES = [16, 32, 48, 128, 512];

/** Substitute the two authored colours. Every candidate uses exactly these two. */
const recolour = (svg, ground, mark) =>
  svg.replaceAll(GROUND, ground).replaceAll(MARK, mark);

/** Strip the leading comment and the width/height so CSS sizing wins. */
const inline = (svg) =>
  svg
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\swidth="512"\sheight="512"/, '')
    .trim();

/**
 * Per-candidate findings. `bend` records whether the mark needs the one bounded
 * exception Spec 27 §2.1 allows — a size-aware variant of the SAME file, driven by a
 * generator parameter — and is a real cost, not a footnote: it is code that has to
 * stay honest for the life of the mark.
 */
const NOTES = {
  'candidate-a-lanes': {
    concept: 'The pipeline',
    idea: 'The board read left to right: three lanes, work moving up them.',
    bend: 'Yes — the bars widen and the gaps hold at 16/32.',
    risk: 'Three elements is about the most a 16px canvas holds. The gaps land near 1px.',
  },
  'candidate-b-check': {
    concept: 'The tracker',
    idea: 'One confident check: you know what you sent.',
    bend: 'No — the only candidate that needs none.',
    risk: 'Legible at every size. The cost is that a check is a common mark, and says nothing about ghosting.',
  },
  'candidate-c-signal': {
    concept: 'The detector',
    idea: 'A posting with a verdict on it — literally what the board renders.',
    bend: 'Yes — the card goes solid below 48px.',
    risk: 'Two shapes and an outline. The interior fills with mud at 16px unless the variant fires.',
  },
  'candidate-d-silence': {
    concept: 'The ghosting',
    idea: 'A progression that stops: two steps taken, the third never filled in.',
    bend: 'Yes — the hollow step needs a wider stroke at 16/32.',
    risk: 'Carries the actual product idea without drawing a cartoon ghost (§3.2). Hardest of the four to read small.',
  },
};

const row = (svg, sizes) =>
  sizes
    .map(
      (s) =>
        `<div class="cell"><div class="art" style="width:${s}px;height:${s}px">${svg}</div><span class="px">${s}</span></div>`,
    )
    .join('');

const files = (await readdir(MARKS)).filter((f) => f.startsWith('candidate-') && f.endsWith('.svg')).sort();

const cards = [];
const summary = [];
for (const file of files) {
  const id = file.replace(/\.svg$/, '');
  const source = await readFile(join(MARKS, file), 'utf8');
  const brand = inline(source);
  const monoLight = inline(recolour(source, '#171a21', '#f5f7fb'));
  const monoDark = inline(recolour(source, '#edf0f6', '#0c0e14'));
  const letter = id.charAt(10).toUpperCase();
  const note = NOTES[id] ?? { concept: '', idea: '', bend: '', risk: '' };

  summary.push(`
    <tr>
      <td class="key">${letter}</td>
      <td>${note.concept}</td>
      <td>${note.idea}</td>
      <td>${note.bend}</td>
    </tr>`);

  cards.push(`
    <section class="card">
      <header class="card-head">
        <span class="key">${letter}</span>
        <div>
          <h2>${note.concept}</h2>
          <p class="idea">${note.idea}</p>
        </div>
      </header>
      <dl class="facts">
        <div><dt>Size-aware variant (§2.1)</dt><dd>${note.bend}</dd></div>
        <div><dt>Small-size read</dt><dd>${note.risk}</dd></div>
      </dl>
      <div class="grounds">
        <div class="ground light">
          <h3>Light ground</h3>
          <div class="row">${row(brand, SIZES)}</div>
          <h3>Monochrome</h3>
          <div class="row">${row(monoLight, [16, 32, 48, 128])}</div>
        </div>
        <div class="ground dark">
          <h3>Dark ground</h3>
          <div class="row">${row(brand, SIZES)}</div>
          <h3>Monochrome</h3>
          <div class="row">${row(monoDark, [16, 32, 48, 128])}</div>
        </div>
      </div>
    </section>`);
}

// The page is deliberately achromatic. The only saturated thing on it should be the
// marks themselves — a coloured sheet would be competing with the thing it exists to
// let the user judge.
const html = `<title>DidIApply — mark candidates (Phase 29a)</title>
<style>
  :root {
    color-scheme: light dark;
    --page: #ffffff; --ink: #14161c; --muted: #5b6272; --line: #e3e6ee; --panel: #f7f8fb;
  }
  @media (prefers-color-scheme: dark) {
    :root { --page: #0b0d12; --ink: #eceff6; --muted: #98a0b1; --line: #222734; --panel: #12151d; }
  }
  :root[data-theme="dark"] { --page: #0b0d12; --ink: #eceff6; --muted: #98a0b1; --line: #222734; --panel: #12151d; }
  :root[data-theme="light"] { --page: #ffffff; --ink: #14161c; --muted: #5b6272; --line: #e3e6ee; --panel: #f7f8fb; }

  body {
    background: var(--page); color: var(--ink); margin: 0; padding: 40px 20px 72px;
    font: 15px/1.6 ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .wrap { max-width: 1180px; margin: 0 auto; display: flex; flex-direction: column; gap: 40px; }

  .eyebrow { font: 600 11px/1 ui-monospace, monospace; letter-spacing: .14em; text-transform: uppercase; color: var(--muted); }
  h1 { font-size: clamp(24px, 3.4vw, 34px); line-height: 1.15; letter-spacing: -.02em; margin: 10px 0 0; text-wrap: balance; }
  .lede { color: var(--muted); margin: 12px 0 0; max-width: 66ch; }

  .summary { overflow-x: auto; }
  table { border-collapse: collapse; width: 100%; font-size: 14px; }
  th, td { text-align: left; padding: 11px 14px; border-bottom: 1px solid var(--line); vertical-align: top; }
  th { font: 600 11px/1 ui-monospace, monospace; letter-spacing: .1em; text-transform: uppercase; color: var(--muted); }
  tr:last-child td { border-bottom: 0; }
  .key { font: 700 13px/1 ui-monospace, monospace; }

  .card { border: 1px solid var(--line); border-radius: 16px; padding: 24px; display: flex; flex-direction: column; gap: 20px; }
  .card-head { display: flex; align-items: baseline; gap: 14px; }
  .card-head .key {
    display: grid; place-items: center; width: 28px; height: 28px; flex: none;
    border: 1px solid var(--line); border-radius: 8px; color: var(--muted);
  }
  .card h2 { font-size: 19px; letter-spacing: -.01em; margin: 0; }
  .idea { color: var(--muted); margin: 3px 0 0; }

  .facts { display: grid; gap: 14px; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); margin: 0; }
  dt { font: 600 11px/1 ui-monospace, monospace; letter-spacing: .08em; text-transform: uppercase; color: var(--muted); }
  dd { margin: 6px 0 0; font-size: 14px; }

  .grounds { display: grid; gap: 14px; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); }
  .ground { border-radius: 12px; padding: 18px; }
  .ground.light { background: #f5f7fb; color: #171a21; }
  .ground.dark { background: #0c0e14; color: #edf0f6; }
  .ground h3 { font: 600 11px/1 ui-monospace, monospace; letter-spacing: .1em; text-transform: uppercase; opacity: .55; margin: 0 0 12px; }
  .ground h3 + .row { margin-bottom: 22px; }
  .ground .row:last-child { margin-bottom: 0; }

  /* wrap rather than scroll: the 512px cell takes its own line inside the panel */
  .row { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 20px; }
  .cell { display: flex; flex-direction: column; align-items: center; gap: 7px; }
  .art { display: grid; place-items: center; }
  .art svg { width: 100%; height: 100%; display: block; }
  .px { font: 11px/1 ui-monospace, monospace; font-variant-numeric: tabular-nums; opacity: .5; }

  footer { color: var(--muted); font-size: 13.5px; border-top: 1px solid var(--line); padding-top: 18px; }
  code { font-family: ui-monospace, monospace; font-size: .92em; }
</style>
<div class="wrap">
  <header>
    <p class="eyebrow">Phase 29a · Spec 27 §3.3</p>
    <h1>Four marks for DidIApply. Pick one.</h1>
    <p class="lede">Every mark is drawn at its real pixel size — the 16px column is sixteen physical pixels, not a shrunk preview, because a 16px icon shown at 64px is a lie about the 16px icon. Judge the small end first: the toolbar and the tab strip are where this mark is seen before anyone has used the product. The 512px cell carries the full geometry, and each mark brings its own cobalt ground so it sits on a light or a dark toolbar without a second drawing.</p>
  </header>

  <section class="summary">
    <table>
      <thead><tr><th>Mark</th><th>Says</th><th>Idea</th><th>Needs a size-aware variant</th></tr></thead>
      <tbody>${summary.join('')}</tbody>
    </table>
  </section>

  ${cards.join('\n')}

  <footer>Generated by <code>scripts/mark-sheet.mjs</code> from <code>design/marks/candidate-*.svg</code> — one source, many sizes (§2), so this sheet cannot drift from the files it shows. Cobalt is the product's own <code>--primary #3452e1</code>. The monochrome rows substitute the two authored colours, which is what a flattened toolbar or store context does to the mark anyway.</footer>
</div>
`;

await writeFile(OUT, html, 'utf8');
console.log(`sheet: ${OUT} (${files.length} candidates)`);
