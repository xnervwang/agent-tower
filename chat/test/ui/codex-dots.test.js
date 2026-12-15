// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The coloured mark before a Codex sub-agent's name (media/codex-dots.js): picked by the sub-agent's thread id with the
 * hash Codex's page uses, one of its 28 entries, each a shape of its own in one of ten colour families, every part's
 * gradient running the way the matching part's runs on Codex's page; drawn in the head of the sub-agent's page and on
 * its line in the conversation that started it; the agent map's card has none, as on Codex's.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const D = require('../../media/codex-dots.js');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');

/* Codex's hash, written out apart from the file under test. */
function codexIndex(seed, n = 28) {
  let h = 0;
  for (const ch of String(seed)) h = (31 * h + ch.charCodeAt(0)) % 2147483647;
  return h % n;
}
/* Codex's 28 pictures in its order: the family whose colours each is drawn in, and the directions its parts' gradients
   run on the page (degrees, 0 left to right, 90 top to bottom), as read from the pictures. */
const CODEX = [
  ['apricot', [135, 180, 225, 270]], ['bloom', [90, 180]], ['clear-sky', [0, 90, 180, 270]], ['coral-pop', [90]],
  ['lagoon', [49, 139, 229, 319]], ['lilac-mist', [189, 280]], ['seafoam', [49]], ['sprout', [0, 45, 90, 135, 180, 225, 270, 315]],
  ['sunbeam', [90, 135, 180, 225]], ['wisteria', [90, 225]], ['sunbeam', [90, 135, 180, 225]], ['apricot', [0, 90, 180, 270]],
  ['coral-pop', [90]], ['bloom', [30, 90, 150, 210, 270, 330]], ['wisteria', [0, 90, 180, 270]], ['clear-sky', [90, 180]],
  ['seafoam', [49, 139]], ['lagoon', [52, 232]], ['lilac-mist', [81, 171, 261, 351]], ['apricot', [0, 45, 90, 135, 180, 225, 270, 315]],
  ['coral-pop', [0, 90, 135, 180, 270]], ['bloom', [0, 45, 90, 135, 180, 225, 270, 315]], ['wisteria', [90]], ['clear-sky', [180, 270]],
  ['sprout', [5, 50, 77, 122, 148, 193, 220, 265, 293, 338]], ['seafoam', [39, 49, 159, 279]],
  ['lagoon', [34, 49, 79, 124, 169, 214, 259, 304, 349]], ['lilac-mist', [56, 101, 191]],
];

/* A stand-in document that keeps the tree it is asked to build. */
function fakeDoc() {
  const make = (tag, ns) => ({ tag, ns, className: '', dataset: {}, attrs: {}, kids: [],
    style: { props: {}, setProperty(k, v) { this.props[k] = v; } },
    setAttribute(k, v) { this.attrs[k] = v; }, appendChild(c) { this.kids.push(c); return c; } });
  return { createElement: (tag) => make(tag, null), createElementNS: (ns, tag) => make(tag, ns) };
}
/* Seeds that land on each entry. */
const seedOf = [];
for (let n = 0; seedOf.filter(Boolean).length < 28; n++) { const s = `agent-${n}`; const i = codexIndex(s); if (!seedOf[i]) seedOf[i] = s; }
/* The direction a drawn part's gradient runs on the page: its run across the part's box, turned by its rotations. */
function pageDirection(part, grads) {
  const g = grads.get(/^url\(#(.+)\)$/.exec(part.attrs.fill)[1]);
  const local = Math.atan2(g.attrs.y2 - g.attrs.y1, g.attrs.x2 - g.attrs.x1) * 180 / Math.PI;
  const turned = [...String(part.attrs.transform || '').matchAll(/rotate\(([-\d.]+)/g)].reduce((s, m) => s + Number(m[1]), 0);
  return (((local + turned) % 360) + 360) % 360;
}
const apart = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
const svgOf = (seed, size = 14) => { const e = D.dotEl(fakeDoc(), seed, size); return { e, svg: e.kids[0] }; };

test('a sub-agent\'s mark is the entry Codex\'s hash of its thread id picks, the same id always the same', () => {
  assert.equal(D.ENTRIES.length, 28);
  assert.equal(Object.keys(D.FAMILIES).length, 10);
  for (const id of ['01a271b7-9cbe-7291-93ed-a1e40a41be2c', '01a27403-6e0c-7e30-8b62-de5d6c511706', 'x', '']) assert.equal(D.dotIndex(id), codexIndex(id), id);
  const d = D.dotOf('01a271b7-9cbe-7291-93ed-a1e40a41be2c');
  assert.deepEqual(d, { index: 1, family: 'bloom', kind: 'four-circles', from: '#F886B7', to: '#EE569F', ring: '#A92F66' }, 'the sub-agent Codex draws in bloom');
  assert.deepEqual(D.ENTRIES, CODEX.map(([family]) => family), 'each entry in the colours of Codex\'s picture, the sprout wheel in seafoam\'s and the sunbeam halo in apricot\'s among them');
});

test('each of the 28 entries is a shape of its own, so two entries of one family look different', () => {
  const kinds = D.SHAPES.map((s) => s.kind);
  assert.equal(new Set(kinds).size, 28, kinds.join(', '));
  const drawn = seedOf.map((s) => JSON.stringify(svgOf(s).svg.kids.slice(1).map((k) => [k.tag, { ...k.attrs, fill: '' }])));
  assert.equal(new Set(drawn).size, 28, 'no two entries draw the same figures');
  for (const family of Object.keys(D.FAMILIES)) {
    const of = D.ENTRIES.map((f, i) => (f === family ? i : -1)).filter((i) => i >= 0);
    assert.ok(of.length >= 2, family);
    assert.equal(new Set(of.map((i) => drawn[i])).size, of.length, `${family}: entries ${of.join(', ')}`);
  }
});

test('every part\'s gradient runs on the page the way a part of Codex\'s picture of that entry runs', () => {
  for (let i = 0; i < 28; i++) {
    const { svg } = svgOf(seedOf[i]);
    const grads = new Map(svg.kids[0].kids.map((g) => [g.attrs.id, g]));
    const filled = svg.kids.slice(1).filter((k) => k.attrs.fill !== 'none');
    assert.ok(filled.length >= 2, `entry ${i} has parts`);
    const dirs = filled.map((k) => pageDirection(k, grads));
    const want = CODEX[i][1];
    for (const d of dirs) assert.ok(want.some((w) => apart(d, w) <= 12), `entry ${i}: a part running ${d.toFixed(0)}, Codex's run ${want.join(', ')}`);
    for (const w of want) assert.ok(dirs.some((d) => apart(d, w) <= 12), `entry ${i}: no part runs ${w}, these run ${dirs.map((d) => d.toFixed(0)).join(', ')}`);
  }
});

test('the mark is a span holding a 16-unit drawing at the dot\'s size, filled with its family\'s two tones', () => {
  const { e, svg } = svgOf('01a271b7-9cbe-7291-93ed-a1e40a41be2c', 14);
  assert.equal(e.className, 'cx-dot');
  assert.equal(e.attrs['aria-hidden'], 'true');
  assert.deepEqual(e.dataset, { dot: '1', family: 'bloom', shape: 'four-circles' });
  assert.deepEqual(e.style.props, { '--cx-dot-ring': '#A92F66', '--cx-dot-size': '14px' });
  assert.equal(svg.tag, 'svg');
  assert.equal(svg.ns, 'http://www.w3.org/2000/svg');
  assert.deepEqual([svg.attrs.viewBox, svg.attrs.width, svg.attrs.height], ['0 0 16 16', '14', '14']);
  const defs = svg.kids[0];
  assert.equal(defs.tag, 'defs');
  for (const g of defs.kids) assert.deepEqual(g.kids.map((s) => s.attrs['stop-color']), ['#F886B7', '#EE569F']);
  assert.deepEqual(svg.kids.slice(1).map((k) => k.tag), ['circle', 'circle', 'circle', 'circle']);
  /* Two marks on one page do not share a gradient's id. */
  const ids = (s) => s.kids[0].kids.map((g) => g.attrs.id);
  const other = svgOf('01a271b7-9cbe-7291-93ed-a1e40a41be2c').svg;
  assert.equal(ids(svg).filter((id) => ids(other).includes(id)).length, 0);
});

test('the page draws it in the sub-agent\'s head and on its line, and not on its agent map card', () => {
  const panel = read('src', 'ui', 'chat-panel.js');
  assert.ok(panel.indexOf("media('codex-dots.js')") > 0 && panel.indexOf("media('codex-dots.js')") < panel.indexOf("media('codex-chrome.js')"), 'the page loads it before codex-chrome.js');
  assert.match(read('media', 'codex-timeline.js'), /entry\.cxChildIcon\.append\(message \? icon\('comment'\) : D && c\.childId \? D\.dotEl\(document, c\.childId, 14\) : icon\('hubot'\)\);/, 'the line of the conversation that started it');
  assert.ok(!/CodexDots|cx-dot/.test(read('media', 'chat.js')), 'the agent map draws no dot');
});

test('outlined in white, on a dark theme in its family\'s dark tone; 4px before the name in the head, in the middle of the line\'s icon box', () => {
  const css = read('media', 'codex-chrome.css');
  const rule = (sel) => { const m = new RegExp(`(^|\\n)${sel.replace(/[.*+?^${}()|[\]\\>]/g, '\\$&')} \\{([^}]*)\\}`).exec(css); return m ? m[2] : null; };
  assert.match(rule('.cx-dot'), /--cx-dot-line: #fff;/);
  assert.match(rule('.cx-dot'), /width: var\(--cx-dot-size, 14px\);\s*height: var\(--cx-dot-size, 14px\);/);
  assert.doesNotMatch(rule('.cx-dot'), /border-radius|background/, 'no round backdrop under the shape');
  assert.match(rule('.cx-dot > svg'), /stroke: var\(--cx-dot-line\);/);
  assert.match(rule('body.vscode-dark .cx-dot, body.vscode-high-contrast:not(.vscode-high-contrast-light) .cx-dot'), /--cx-dot-line: var\(--cx-dot-ring\);/);
  assert.match(rule('.cx-head-title .cx-dot'), /margin: 0;/, 'Codex\'s head: the title\'s 4px gap to the name, the middles level in its row');
  assert.match(rule('.cx-row-icon > .cx-dot'), /margin: 0 1px;/, 'Codex\'s line: the 14px mark in the middle of the 16px icon box');
});
