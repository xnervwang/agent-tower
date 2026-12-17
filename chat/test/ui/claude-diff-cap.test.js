// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A file's change held to what the Claude Code panel's new look shows of it, on a Claude Code or OpenCode page.
 *
 * - On its call row (media/claude-diff-fold.js and .css, the wiring in media/chat.js): the lines it takes on screen are
 *   counted, a line added or removed as many as it wraps to; a change of no more than 4, 6 or 10 of them and 3 more shows
 *   whole (4 not applied, 6 for a whole file or in a box under 448px, 10 otherwise), a longer one is cut after them, and
 *   a button under it ("N more lines") shows 40, then 120, 280... lines more, then Show less. The text left out is in the
 *   row for the page's find to reveal.
 * - On its request card (media/claude-box-cap.js and .css): the box is at most 40% of the view, or 13.5 lines of the
 *   chat's text (11 for a change of more than 9 lines), and 1.85 lines more until it scrolls; a row under it then pages
 *   it, and the box takes the focus with the panel's ring. Every open card has the room a card with a command has
 *   (media/claude-command-cap.css), and the words of a request's other boxes are held to 40% of the view too.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const F = require('../../media/claude-diff-fold.js');
const B = require('../../media/claude-box-cap.js');
const pageFiles = require('../../src/ui/page-files');
const { at } = require('./page-order');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const P = 'body:not([data-agent="Codex"])';
const HC = 'body.vscode-high-contrast:not([data-agent="Codex"])';
/* claude-box-cap.css applies to a request card's change and the row under it on every page. */
const CARD = 'body[data-agent] .permission:not(.settled)';
const CARD_HC = 'body.vscode-high-contrast[data-agent]';
/* The open card's rules shared by every page: its frame, title, fold button and spacing. */
const OPEN = 'body[data-agent] .permission:not(.settled)';
const ROW = `${P} .tool-diff.cc-row`;

/* Rows of kind `k`, `n` of them, numbered from `from`, each line `text(i)`. */
const rows = (n, k = '+', from = 1, text = (i) => `line ${i}`) => Array.from({ length: n }, (_, i) => ({ k, t: text(from + i), ...(k === '-' ? { o: from + i } : { n: from + i }) }));
const write = (n) => ({ kind: 'write', rows: rows(n), added: n, removed: 0 });
/* The panel's page 771px wide, the box 717px, at the meta size of a 13px page. */
const WIDE = { width: 717, fontSize: 11.05 };
const NARROW = { width: 380, fontSize: 11.05 };

test('a change shows whole up to 4, 6 or 10 lines and 3 more: 4 not applied, 6 for a whole file or under 448px, else 10', () => {
  assert.deepEqual(F.budget({ width: 717 }), { lines: 10, most: 10 });
  assert.deepEqual(F.budget({ width: 447 }), { lines: 6, most: 6 });
  assert.deepEqual(F.budget({ width: 717, whole: true }), { lines: 6, most: 6 });
  assert.deepEqual(F.budget({ width: 717, notApplied: true }), { lines: 4, most: 4 });
  assert.deepEqual([1, 2, 3].map((more) => F.budget({ width: 717, more }).most), [50, 130, 290], '40, 120, 280 lines more');
  const edit = (n) => ({ kind: 'edit', rows: [...rows(n, '-'), ...rows(n, '+')], added: n, removed: n });
  assert.equal(F.fold(edit(6), WIDE).left, 0, '12 lines and the 3 more: whole');
  assert.deepEqual([F.fold(edit(7), WIDE).index.length, F.fold(edit(7), WIDE).left], [10, 5], '14 lines: over the 13, cut after 10 rows (3 removed, a row for the other 4, 6 added)');
  assert.equal(F.fold({ kind: 'edit', rows: [...rows(7, '-'), ...rows(6, '+')] }, WIDE).left, 0, '13 lines: whole');
  assert.equal(F.fold(write(9), NARROW).left, 0, 'a whole file of 9 lines shows whole');
  assert.equal(F.fold(write(10), NARROW).index.length, 6, 'one of 10 is cut after 6');
  assert.equal(F.fold(edit(3), { ...WIDE, notApplied: true }).left, 0, 'not applied, 6 lines: up to 4 and 3 more');
  assert.equal(F.fold(edit(4), { ...WIDE, notApplied: true }).index.length, 4, 'not applied, 8 lines: cut after 4 rows (a removed line, a row for the other 3, 2 added)');
});

test('a whole file shows its first 6 lines, "N more lines" for the rest, whatever the box\'s width', () => {
  for (const o of [WIDE, NARROW]) {
    const kept = F.fold(write(12), { ...o, whole: true });
    assert.deepEqual([kept.index.length, kept.left, kept.behind], [6, 6, 6], `the panel's 12-line file in a ${o.width}px box`);
    assert.deepEqual(F.footWords(kept), { words: '6 more lines', kind: 'more', less: false });
    assert.deepEqual(kept.change.rows.map((r) => r.n), [1, 2, 3, 4, 5, 6]);
  }
  const wrapped = { kind: 'write', rows: rows(12, '+', 1, (i) => (i === 2 ? 'x'.repeat(300) : `line ${i}`)) };
  assert.equal(F.fold(wrapped, { ...WIDE, whole: true }).index.length, 6, 'in a wide box up to 6 rows of 10 lines: a line of three rows still leaves 6');
  assert.equal(F.fold(wrapped, { ...NARROW, whole: true }).index.length, 4, 'in a narrow box 6 lines: 300 characters, over 5 rows at 42 a row, are cut to 3 rows of them, so the first 4');
});

test('an edit is cut after 10 lines and goes on from a removed line to the line added in its place', () => {
  const change = { kind: 'edit', rows: [...rows(8, ' '), ...rows(4, '-', 9), ...rows(4, '+', 9), ...rows(2, ' ', 13)] };
  const kept = F.fold(change, WIDE);
  assert.deepEqual(kept.change.rows.map((r) => r.k).join(''), '        ----+', 'the 10th line is removed: on to the first added');
  assert.deepEqual([kept.left, kept.behind], [5, 5]);
  assert.equal(kept.rest.split('\n').length, 5);
  assert.equal(kept.rest.split('\n')[0], '+line 10', 'the text left out, each line after its sign');
  assert.ok(kept.rest.includes('\nline 13'), 'an unchanged line with no sign');
  assert.match(F.fold({ kind: 'edit', rows: rows(20, '-') }, WIDE).rest, /^−line 11/, 'a removed line after U+2212');
  assert.equal(F.fold({ kind: 'edit', rows: [...rows(20, '-'), ...rows(1, '+')] }, WIDE).change.rows.map((r) => r.k).join(''), '---r+',
    'the removed lines run on to the one added after them, past their first 3 in a row of their own');
  assert.equal(kept.change.more, 0, 'the "not shown" count waits for the rows the button shows');
  assert.equal(F.fold({ ...change, more: 40 }, WIDE).behind, 45, 'the button counts the lines past those the page was given too');
  assert.equal(F.fold({ ...change, more: 40 }, { ...WIDE, more: 1 }).change.more, 40, 'which say so once all the others show');
  assert.equal(F.fold({ ...change, more: 4, rows: change.rows.slice(0, 5) }, WIDE).change.more, 4, 'kept for a change shown whole');
});

test('a line takes the rows its text wraps to at the box\'s characters a row; any other row one', () => {
  assert.equal(Math.round(F.perLine(717, 11.05) * 100) / 100, 93.36, '(717 - 98) / (11.05 x 0.6)');
  assert.equal(F.perLine(100, 11.05), 24, 'never under 24');
  assert.equal(F.perLine(1300, 11.05, true), (650 - 98) / (11.05 * 0.6), 'half the box on two sides');
  assert.equal(F.perLine(1100, 11.05, true), (1100 - 98) / (11.05 * 0.6), 'only once it is 1200px wide');
  const long = { kind: 'edit', rows: [...rows(2, ' '), { k: '+', t: 'y'.repeat(560), n: 3 }, ...rows(12, '+', 4)] };
  assert.equal(F.fold(long, WIDE).index.length, 8, '2 unchanged, one of 6 rows cut to 3, then 5 more: the 10 lines');
  assert.equal(F.fold(long, { ...WIDE, more: 1 }).index.length, 15, 'pressed, the line is whole and counted so');
  const ctx = { kind: 'edit', rows: [{ k: ' ', t: 'z'.repeat(560), o: 1, n: 1 }, ...rows(14, '+', 2)] };
  assert.equal(F.fold(ctx, WIDE).index.length, 10, 'an unchanged line is one row however long');
  assert.equal(F.lineFont(12, 13, false), 13 * 0.85, 'VS Code\'s own editor size: the meta size');
  assert.equal(F.lineFont(14, 13, false), 13 * 0.85);
  assert.equal(F.lineFont(14, 13, true), 14, 'on a Mac 14 is the user\'s own');
  assert.equal(F.lineFont(16, 13, false), 16);
  assert.equal(F.lineFont(0, 0, false), 13 * 0.85);
});

test('a single unchanged line left after the cut shows, and the cut is not left on a row that is not a line', () => {
  const tail = { kind: 'edit', rows: [...rows(14, '+'), ...rows(1, ' ', 15)] };
  assert.equal(F.fold(tail, WIDE).index.length, 10);
  const one = { kind: 'edit', rows: [...rows(10, '+'), ...rows(4, '+', 11), ...rows(1, ' ', 15)] };
  assert.equal(F.fold(one, WIDE).left, 5);
  const last = { kind: 'edit', rows: [...rows(9, ' '), ...rows(4, '-', 10), ...rows(1, '+', 10), ...rows(1, ' ', 11)] };
  assert.equal(F.fold(last, WIDE).index.length, 15, 'cut after the added line, one unchanged line would be left: it shows');
  const two = { kind: 'edit', rows: [...last.rows, ...rows(1, ' ', 5)] };
  assert.equal(F.fold(two, WIDE).index.length, 14, 'two of them are not');
  const gap = { kind: 'edit', rows: [...rows(9, '+'), { k: '~', count: 40 }, ...rows(9, '+', 50)] };
  const g = F.fold(gap, WIDE);
  assert.equal(g.index.length, 9, 'the unchanged-lines row the 10th would be is left out with the rest');
  assert.equal(g.left, 9, 'which counts no line');
  const head = { kind: 'patch', rows: [{ k: 'f', t: 'a.js' }, ...rows(9, '+'), { k: 'f', t: 'b.js' }, ...rows(9, '+')] };
  assert.equal(F.fold(head, WIDE).change.rows.at(-1).k, '+', 'nor on the name of a file with none of its lines under it');
});

test('side by side, a removed line and the added line beside it are one row, and the button counts such rows', () => {
  const change = { kind: 'edit', rows: [...rows(2, ' '), ...rows(14, '-', 3), ...rows(14, '+', 3), ...rows(2, ' ', 17)] };
  const kept = F.fold(change, { width: 1300, fontSize: 11.05, split: true });
  const shown = kept.change.rows;
  assert.deepEqual([shown.filter((r) => r.k === '-').length, shown.filter((r) => r.k === '+').length], [8, 8], 'the 2 unchanged and 8 pairs: 10 rows');
  assert.equal(kept.behind, 8, '6 pairs and 2 unchanged lines below');
  assert.equal(kept.left, 14);
  assert.deepEqual(kept.index.slice(0, 3), [0, 1, 2]);
  assert.equal(kept.index[10], 16, 'the added lines in their places');
  const p = F.places(change.rows, () => 1);
  assert.equal(p.at.length, 2 + 14 + 2);
  assert.equal(p.of[2], p.of[16], 'the first removed line and the first added line share a place');
});

test('the button shows at least a line more each time, Show less once all show, and beside it before that', () => {
  const change = { kind: 'edit', rows: rows(120) };
  const first = F.fold(change, WIDE);
  assert.equal(first.index.length, 10);
  assert.deepEqual(F.footWords(first), { words: '110 more lines', kind: 'more', less: false });
  const more = F.nextMore(change, first);
  assert.equal(more, 1);
  const second = F.fold(change, { ...WIDE, more });
  assert.equal(second.index.length, 50);
  assert.deepEqual(F.footWords(second), { words: '70 more lines', kind: 'more', less: true }, 'with Show less beside it');
  const all = F.fold(change, { ...WIDE, more: F.nextMore(change, second) });
  assert.equal(all.left, 0);
  assert.deepEqual(F.footWords(all), { words: 'Show less', kind: 'less', less: false });
  assert.equal(F.footWords(F.fold(rows(3).length ? { rows: rows(3) } : null, WIDE)), null, 'no button for a change shown whole');
  assert.deepEqual(F.footWords({ left: 1, behind: 1, opts: {} }), { words: '1 more line', kind: 'more', less: false });
  assert.equal(F.footWords({ left: 1500, behind: 1500, opts: {} }).words, '1,500 more lines');
  assert.equal(F.footWords({ left: 3, behind: 0, opts: {} }).words, 'Show more');
});

test('the painter of the rows shown is given all the change\'s rows and paints each by its row there', () => {
  const all = rows(6);
  const given = [];
  const paint = (i, text) => `${i}:${text}`;
  const painter = (r) => { given.push(r); return paint; };
  assert.equal(F.painterOf({ index: [0, 1, 2] }, painter, all)(all.slice(0, 3)), paint, 'the change\'s first rows: as they are');
  assert.equal(F.painterOf({ index: [0, 1, 5] }, painter, all)([])(2, 'x'), '5:x');
  assert.ok(given.every((r) => r === all), 'worked out for the whole change');
  assert.equal(F.painterOf({ index: [0] }, null, all), null);
  assert.equal(F.painterOf({ index: [0, 4] }, () => null, all)(), null, 'a painter with nothing to paint yet');
});

/* ---------- the page: a stand-in DOM, enough for folds() ---------- */

function standIn(width) {
  const doc = { activeElement: null, scrollingElement: { scrollTop: 0 } };
  const text = (data) => ({ nodeType: 3, data });
  class El {
    constructor(tag) {
      Object.assign(this, { nodeType: 1, tagName: tag.toUpperCase(), className: '', children: [], nodes: [], attrs: {}, dataset: {}, on: {}, parentElement: null, type: '' });
    }
    get classList() { return { contains: (c) => this.className.split(/\s+/).includes(c) }; }
    get textContent() { return this.nodes.map((n) => (n.nodeType === 3 ? n.data : n.textContent)).join(''); }
    set textContent(v) { this.nodes = [text(String(v))]; this.children = []; }
    append(...xs) { for (const x of xs) { this.nodes.push(x); if (x.nodeType === 1) { this.children.push(x); x.parentElement = this; } } }
    appendChild(x) { this.append(x); return x; }
    clear() { this.nodes = []; this.children = []; }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
    addEventListener(k, fn) { (this.on[k] = this.on[k] || []).push(fn); }
    fire(k, e = {}) { for (const fn of this.on[k] || []) fn({ detail: 1, preventDefault() {}, ...e }); }
    focus() { doc.activeElement = this; }
    getBoundingClientRect() { return { top: 100 }; }
    scrollIntoView() {}
    querySelector(sel) {
      const [, a, b] = /^:scope > \.([\w-]+) > \.([\w-]+)$/.exec(sel);
      for (const c of this.children) if (c.classList.contains(a)) for (const d of c.children) if (d.classList.contains(b)) return d;
      return null;
    }
  }
  doc.createElement = (tag) => new El(tag);
  doc.createElementNS = (ns, tag) => new El(tag);
  doc.createTextNode = text;
  doc.body = new El('body');
  const win = { document: doc, innerWidth: 800, innerHeight: 900, navigator: { userAgent: 'Linux' },
    getComputedStyle: (e) => (e === doc.body ? { fontSize: '13px', getPropertyValue: () => '' } : { overflowY: 'visible' }) };
  const box = new El('div');
  box.clientWidth = width;
  return { doc, win, box };
}

test('the row draws the lines a fold shows, the rest\'s text hidden until found, and the buttons that show more and less', () => {
  const { win, box } = standIn(717);
  const DF = F.folds(win);
  let change = { kind: 'edit', rows: rows(120) };
  const drawn = [];
  const draw = () => {
    box.clear();
    const kept = DF.fold(box, change, false, false);
    drawn.push(kept.index.length);
    DF.foot(box, kept, draw);
  };
  assert.equal(DF.fold(box, change, false, false), null, 'a box not held is drawn whole');
  let gone = false;
  DF.hold(box, () => gone);
  draw();
  const rest = box.children.find((c) => c.classList.contains('diff-rest'));
  assert.equal(rest.getAttribute('hidden'), 'until-found', 'there for the page\'s find, out of sight');
  assert.equal(rest.textContent.split('\n').length, 110);
  const foot = () => box.children.find((c) => c.classList.contains('diff-foot'));
  const words = () => foot().children.map((b) => b.textContent);
  assert.deepEqual(words(), ['110 more lines'], 'after the rest, its words and a caret');
  const btn = foot().children[0];
  assert.equal(btn.type, 'button');
  assert.equal(btn.children[0].getAttribute('class'), 'diff-fold-caret');
  assert.ok(box.children.indexOf(rest) < box.children.indexOf(foot()));
  btn.fire('click');
  assert.deepEqual(drawn, [10, 50]);
  assert.deepEqual(words(), ['70 more lines', 'Show less']);
  assert.equal(foot().children[1].children[0].getAttribute('class'), 'diff-fold-caret');
  assert.ok(foot().children[1].className.split(' ').includes('less'), 'Show less, whose caret the sheet turns up');
  foot().children[0].fire('click');
  assert.deepEqual(drawn, [10, 50, 120]);
  assert.deepEqual(words(), ['Show less'], 'all shown');
  assert.equal(box.children.some((c) => c.classList.contains('diff-rest')), false, 'nothing left out to find');
  foot().children[0].fire('click');
  assert.deepEqual(drawn, [10, 50, 120, 10], 'Show less: the first lines again');
  assert.deepEqual(words(), ['110 more lines']);
  foot().children[0].fire('click');
  assert.equal(drawn.at(-1), 50);
  change = { kind: 'edit', rows: rows(80) };
  draw();
  assert.equal(drawn.at(-1), 50, 'the row\'s change replaced: the pressings stay the row\'s');

  DF.recheck(box);
  assert.equal(drawn.length, 6, 'drawn again only once whether it is applied changes');
  assert.equal(DF.showAll(box), true, 'all its lines at once, for a search of the page');
  assert.deepEqual([drawn.length, drawn.at(-1)], [7, 80]);
  assert.equal(DF.showAll(box), false, 'none left out');
  assert.equal(drawn.length, 7);
  gone = true;
  DF.recheck(box);
  assert.deepEqual([drawn.length, drawn.at(-1)], [8, 80], 'not applied, still all its lines once shown');
  foot().children.find((b) => b.textContent === 'Show less').fire('click');
  assert.equal(drawn.at(-1), 4, 'not applied: its first 4 lines');
});

test('the pressings are the row\'s, kept while the page draws its call again with a copy of its change', () => {
  const { win, box } = standIn(717);
  const DF = F.folds(win);
  DF.hold(box);
  const asked = { kind: 'edit', rows: rows(120) };
  const shown = [];
  const draw = () => { box.clear(); const kept = DF.fold(box, { ...asked, rows: [...asked.rows] }, false, false); shown.push(kept.index.length); DF.foot(box, kept, draw); };
  draw();
  box.children.find((c) => c.classList.contains('diff-foot')).children[0].fire('click');
  draw();
  assert.deepEqual(shown, [10, 50, 50], 'the call drawn again, as an update of it comes from the host');
});

test('a box not laid out yet is folded at the width it is taken to have', () => {
  const { win, box } = standIn(0);
  const at = (w, change, whole = false) => { const DF = F.folds(win, () => w); DF.hold(box); return DF.fold(box, change, false, whole); };
  assert.equal(at(400, write(12), true).index.length, 6);
  assert.equal(at(717, { kind: 'edit', rows: rows(14) }).index.length, 10);
  assert.equal(at(400, { kind: 'edit', rows: rows(14) }).index.length, 6);
  assert.equal(at(717, write(120), true).digits, 2, 'the numbers of the 6 lines shown take 2 columns');
});

/* ---------- the request card's box ---------- */

test('the lines of a card\'s change are marked as the panel marks them, and counted', () => {
  const row = (cls) => ({ classList: { contains: (c) => cls.split(' ').includes(c) }, dataset: {} });
  const list = { children: [row('diff-row d-ctx'), row('diff-row d-del'), row('diff-row d-add'), row('diff-row d-gap'), row('diff-row d-file')] };
  assert.equal(B.markLines(list), 3);
  assert.deepEqual(list.children.map((r) => r.dataset.line), ['same', 'del', 'add', undefined, undefined]);
  assert.equal(B.LONG, 9, 'more lines than this is a long change');
  assert.equal(B.markLines(null), 0);
});

test('a line cut at the box\'s top is reckoned in its own line height, inside its padding', () => {
  const win = { getComputedStyle: (e) => ({ lineHeight: `${e.lh}px`, paddingTop: `${e.pad}px` }) };
  const line = (top, height, lh, pad = 0) => ({ lh, pad, getBoundingClientRect: () => ({ top, bottom: top + height, height }) });
  const lines = [line(100, 22.575, 16.575, 6), line(122.575, 16.575, 16.575), line(139.15, 16.575, 16.575)];
  assert.deepEqual(B.offsetIn(lines, 110, win), [4, 16.575], 'the first line, its 6px padding out of it');
  const [into, high] = B.offsetIn(lines, 130, win);
  assert.ok(Math.abs(into - 7.425) < 1e-9 && high === 16.575);
  assert.deepEqual(B.offsetIn(lines, 400, win), [0, 0], 'past the last line');
  assert.ok(Math.abs(B.BOX_FONT * B.BOX_LINE * 13 - 19.305) < 1e-9, 'the box\'s own line at 13px, which its steps are in');
});

/* ---------- the style sheets ---------- */

function topLevel(head) {
  const out = [];
  let depth = 0, cur = '';
  for (const ch of head) {
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth--;
    if (ch === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
  }
  return cur.trim() ? [...out, cur] : out;
}
function rulesOf(css) {
  const body = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  let i = 0;
  while (i < body.length) {
    const open = body.indexOf('{', i);
    if (open < 0) break;
    const head = body.slice(i, open).trim();
    let depth = 1, j = open + 1;
    while (j < body.length && depth) { if (body[j] === '{') depth++; else if (body[j] === '}') depth--; j++; }
    /* The rules of a container or media query, each with the query it holds under (`at`). */
    if (head.startsWith('@container') || head.startsWith('@media')) { out.push(...rulesOf(body.slice(open + 1, j - 1)).map((r) => ({ ...r, at: head }))); i = j; continue; }
    const decl = {};
    for (const part of body.slice(open + 1, j - 1).split(/;(?![^(]*\))/)) {
      const colon = part.indexOf(':');
      if (colon > 0) decl[part.slice(0, colon).trim()] = part.slice(colon + 1).trim().replace(/\s+/g, ' ');
    }
    for (const selector of topLevel(head).map((s) => s.trim().replace(/\s+/g, ' '))) out.push({ selector, decl });
    i = j;
  }
  return out;
}
const sheet = (file) => rulesOf(fs.readFileSync(path.join(MEDIA, file), 'utf8'));
/* What the rules for `selector` set whatever the box's size: not those of a container query. */
const declOf = (rules, selector) => Object.assign({}, ...rules.filter((r) => r.selector === selector && !r.at).map((r) => r.decl));
const FOLD = sheet('claude-diff-fold.css');
const CAP = sheet('claude-box-cap.css');
const CMD = sheet('claude-command-cap.css');

test('the row\'s sheet applies only to Claude Code and OpenCode pages and the card\'s to every page, and both load after the sheets they replace', () => {
  const OWN = [P, HC, 'body:not(.vscode-high-contrast):not([data-agent="Codex"])'];
  for (const r of FOLD) assert.ok(OWN.some((o) => r.selector.startsWith(o)), r.selector);
  const EVERY = ['body[data-agent] ', `${CARD_HC} `, 'body:not(.vscode-high-contrast)[data-agent] '];
  for (const r of CAP) assert.ok(EVERY.some((o) => r.selector.startsWith(o)), r.selector);
  assert.ok(at('claude-diff-fold.css') > at('chat.css'));
  assert.ok(at('claude-box-cap.css') > at('claude-command-cap.css') && at('claude-command-cap.css') > at('claude-look.css'));
  assert.ok(at('claude-diff-fold.js') > 0 && at('claude-diff-fold.js') < at('chat.js'));
  assert.ok(at('claude-box-cap.js') > at('claude-command-cap.js') && at('claude-box-cap.js') < at('chat.js'), 'after the script whose measures it uses');
  for (const f of ['claude-diff-fold.css', 'claude-box-cap.css']) assert.equal(pageFiles.STYLES.filter((s) => s[1] === f).length, 1);
  for (const f of ['claude-diff-fold.js', 'claude-box-cap.js']) assert.equal(pageFiles.SCRIPTS.filter((s) => s[1] === f).length, 1);
});

test('a row\'s lines do not scroll; its buttons are the panel\'s, and the rest a box of its own once found', () => {
  const lines = declOf(FOLD, `${ROW} > .diff-rows`);
  assert.deepEqual([lines['max-height'], lines.overflow], ['none', 'visible'], 'chat.css held them to 360px and scrolled them');
  const foot = declOf(FOLD, `${ROW} > .diff-foot`);
  assert.deepEqual([foot.display, foot['flex-wrap'], foot.padding], ['flex', 'wrap', '2px']);
  const b = declOf(FOLD, `${ROW} .diff-fold-more`);
  assert.deepEqual([b.padding, b.border, b['border-radius'], b.background, b.color, b['font-size'], b['line-height'], b['white-space'], b.cursor],
    ['3px 7px', '1px solid transparent', '6px', 'transparent', 'var(--cc-quiet)', 'calc(var(--vscode-chat-font-size, 13px) * .85)', '1.5', 'nowrap', 'pointer']);
  assert.equal(b['font-family'], 'var(--vscode-chat-font-family, var(--vscode-font-family))', 'the chat\'s font, not the lines\' it sits under');
  assert.equal(declOf(FOLD, `${ROW} .diff-fold-more::before`).inset, 'min(0px, 50% - 12px) 0', 'the pointer finds it over 24px');
  assert.equal(declOf(FOLD, `${ROW} .diff-fold-more:hover`).color, 'var(--cc-primary)');
  const fv = declOf(FOLD, `${ROW} .diff-fold-more:focus-visible`);
  assert.deepEqual([fv.outline, fv['outline-offset']], ['1px solid var(--at-accent)', '-2px']);
  /* The caret is the new look's (claude-fold-caret.test.js). */
  const icon = declOf(FOLD, `${ROW} .diff-fold-more > .diff-fold-caret`);
  assert.deepEqual([icon.margin, icon['vertical-align']], ['0 -2px 0 3px', 'round(.3em - var(--cc-fold-caret) / 2, 1px)']);
  const rest = declOf(FOLD, `${ROW} > .diff-rest:not([hidden])`);
  assert.deepEqual([rest['max-height'], rest.overflow, rest.padding, rest['border-block'], rest['white-space'], rest['tab-size']],
    ['21lh', 'auto', '6px 10px', '1px solid var(--at-box-border)', 'pre', '2']);
  assert.equal(declOf(FOLD, `${ROW} > .diff-rest[hidden]`)['user-select'], 'none');
  assert.equal(declOf(FOLD, `${HC} .tool-diff.cc-row .diff-fold-more`)['text-decoration'], 'underline');
  assert.equal(declOf(FOLD, `${HC} .tool-diff.cc-row .diff-fold-more:hover:not(:focus-visible)`).outline, '1px dashed var(--at-accent)');
});

test('a card\'s change is held to 40% of the view or 13.5 lines (11 when long), 1.85 lines more until it scrolls', () => {
  const box = declOf(CAP, `${CARD} > .perm-diff`);
  assert.equal(box['max-height'], 'calc(min(var(--view, 100vh) * .4, var(--vscode-chat-font-size, 13px) * var(--cap, 13.5)) + var(--spare))');
  assert.equal(box['--spare'], 'calc(var(--vscode-chat-font-size, 13px) * 1.85)');
  assert.equal(box['overflow-y'], 'auto');
  assert.deepEqual([box['flex-shrink'], box['min-height']], ['1', 'calc-size(max-content, min(size, var(--vscode-chat-font-size, 13px) * .99 * 5.25))'],
    'what gives way on the card, keeping 5.25 lines of the panel\'s box, whose text is .99 of the chat\'s size');
  assert.equal(declOf(CAP, `${CARD} > .perm-diff[data-long]`)['--cap'], '11');
  assert.equal(declOf(CAP, `${CARD} > .perm-diff[data-full]`)['--spare'], '0px');
  const lines = declOf(CAP, `${CARD} > .perm-diff > .diff-rows`);
  assert.deepEqual([lines['max-height'], lines.overflow], ['none', 'visible'], 'chat.css held them to 180px and scrolled them');
  assert.equal(declOf(CAP, `${CARD}:has(> .perm-diff:not([hidden])) > :not(.perm-diff)`)['flex-shrink'], '0');
  /* At 13px on the panel's 899px page, whose view is 767px: 13.5 lines and 1.85 more is 199.55px, as the panel's. */
  assert.equal(Math.round((Math.min(767 * 0.4, 13 * 13.5) + 13 * 1.85) * 100) / 100, 199.55);
  assert.equal(declOf(CAP, `${CARD} > .perm-diff:not(:has(+ .box-row:not([hidden])))::-webkit-scrollbar-thumb`)['background-color'], 'transparent', 'its scrollbar only with the row');
});

test('the change\'s box shows the focus ring from the keyboard, carried round the row under it', () => {
  const fv = declOf(CAP, `${CARD} > .perm-diff:focus-visible`);
  assert.deepEqual([fv.outline, fv['outline-offset']], ['1px solid var(--at-accent)', '-1px']);
  assert.equal(declOf(CAP, `body:not(.vscode-high-contrast)[data-agent] .permission:not(.settled) > .perm-diff:focus-visible`)['border-color'], 'var(--at-accent)');
  assert.equal(declOf(CAP, `${CARD_HC} .permission:not(.settled) > .perm-diff:focus-visible`)['outline-width'], '2px', 'the contrast border stays');
  const row = declOf(CAP, `${CARD} > .perm-diff:focus-visible + .box-row`);
  assert.equal(row['box-shadow'], 'inset 1px -1px var(--at-accent), inset -1px -1px var(--at-accent)');
  assert.equal(row['border-top-color'], 'transparent');
  assert.equal(declOf(CAP, `${CARD} > .perm-diff:has(+ .box-row:not([hidden]))`)['margin-bottom'], '-1px', 'the box meets the row');
});

test('the row under it is the panel\'s: its well, its edge at its sides and foot, its button', () => {
  const row = declOf(CAP, `${CARD}:not(.folded) > .box-row`);
  assert.deepEqual([row.border, row['border-top-color'], row['border-radius'], row['margin-bottom'], row.background],
    ['1px solid var(--at-box-border)', 'transparent', '0 0 8px 8px', '6px', 'linear-gradient(var(--cc-card-well), var(--cc-card-well)), var(--at-raised)']);
  assert.deepEqual([row['font-size'], row['line-height']], ['calc(var(--vscode-chat-font-size, 13px) * 1.1)', '1.5'], 'its line 21.45px at 13px, the panel\'s row 23.44px with its edges');
  const b = declOf(CAP, `${CARD} .box-more`);
  assert.deepEqual([b.margin, b.padding, b['border-radius'], b.color, b['font-size'], b['font-weight'], b['line-height']],
    ['2px', '1px 6px', '4px', 'var(--cc-ink-read)', 'calc(var(--vscode-chat-font-size, 13px) * .85)', '500', 'normal'], 'the panel\'s button is 15px high at 13px, not on the card\'s 1.5 lines');
  assert.deepEqual([declOf(CAP, `${CARD} .box-more[aria-disabled]`).color, declOf(CAP, `${CARD} .box-more[aria-disabled]`)['font-weight']], ['var(--cc-quiet)', '400']);
  assert.equal(declOf(CAP, `${CARD_HC} .permission:not(.settled) > .box-row`)['border-top-color'], 'var(--vscode-contrastBorder)');
});

test('every open card has the room a card with a command has; a request\'s other words are held to 40% of the view', () => {
  const card = declOf(CMD, OPEN);
  assert.equal(card['--room'], 'max(var(--view) * .7, min(var(--rows) * var(--vscode-chat-font-size, 13px), var(--view) - var(--around)))');
  assert.deepEqual([card['max-height'], card['overflow-y']], ['calc(var(--room) + 2 * 10px + 2 * 1px)', 'auto']);
  const words = declOf(CAP, `${CARD} :is(.perm-box-text, .perm-detail)`);
  assert.deepEqual([words['max-height'], words['overflow-y'], words['box-sizing']], ['calc(var(--view, 100vh) * .4 + var(--spare))', 'auto', 'border-box'], 'its padding inside the cap, as the panel\'s box');
  assert.equal(declOf(CAP, `${CARD} :is(.perm-box-text, .perm-detail)[data-full]`)['--spare'], '0px', 'the 40% once over it');
});

test('the page folds a row\'s change on a Claude Code or OpenCode page and holds the card\'s change after its command', () => {
  const src = fs.readFileSync(path.join(MEDIA, 'chat.js'), 'utf8');
  assert.match(src, /const DF = AGENT !== 'Codex' && CD && window\.ClaudeDiffFold \? window\.ClaudeDiffFold\.folds\(window, SIDES \? SIDES\.widthOf : null\) : null;/);
  assert.match(src, /const split = SIDES [^\n]*\n\s*if \(typeof DF !== 'undefined' && DF\) DF\.hold\(entry\.diffBox, \(\) => !!change && CD\.rowNotApplied\(entry\.item\)\);\n\s*const painter = rowPainter\(change\);/, 'a row\'s box is held before it is drawn');
  assert.match(src, /entry\.diffBox\.classList\.toggle\('not-applied', [^\n]*\n(?:[^\n]*\n){0,3}?\s*if \(DF\) DF\.recheck\(entry\.diffBox\);/, 'drawn again once it is not applied');
  const fn = src.slice(src.indexOf('  function drawChange('), src.indexOf('  function changeLabel('));
  assert.match(fn, /const kept = typeof DF !== 'undefined' && DF \? DF\.fold\(box, change, split, !!whole\) : null;\n\s*if \(kept\) \{ painter = DF\.painterOf\(kept, painter, change\.rows\); change = kept\.change; if \(whole\) whole\.digits = kept\.digits; \}/, 'folded after a whole file is numbered, painted by the whole change, its numbers\' columns those of the lines drawn');
  assert.match(fn, /const digits = whole \? whole\.digits : /, 'the numbers\' columns of a whole file as the fold left them');
  assert.match(fn, /if \(kept\) DF\.foot\(box, kept, \(\) => drawChange\(\.\.\.args\)\);\n  \}\n$/, 'the buttons last, drawing it again as it was asked to be drawn');
  const cmd = src.indexOf('window.ClaudeCommandCap.paint(entry.el, entry.what, document);');
  const box = src.indexOf("if (window.ClaudeBoxCap) window.ClaudeBoxCap.paint(entry.el, document);");
  assert.ok(cmd > 0 && box > cmd, 'after the command is held');
});
