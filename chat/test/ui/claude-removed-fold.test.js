// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How a call row on a Claude Code or OpenCode page folds a cut change's removed lines, as the Claude Code panel's new
 * look does (media/claude-diff-fold.js, its row drawn by media/chat.js drawChange, the look in
 * media/claude-removed-fold.css): the change's removed lines take a third of the lines it shows before the cut, each
 * run of them that goes on to added lines shows that many and one row ("N more removed lines") for the rest, the
 * button under the lines counts the lines left but those, and pressing the row shows more of them.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const F = require('../../media/claude-diff-fold.js');
const pageFiles = require('../../src/ui/page-files');
const { at } = require('./page-order');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const P = 'body:not([data-agent="Codex"])';
const ROW = `${P} .tool-diff.cc-row`;

/* Rows of kind `k`, `n` of them, numbered from `from`. */
const rows = (n, k, from = 1) => Array.from({ length: n }, (_, i) => ({ k, t: `value_${from + i} = compute(${from + i})`, ...(k === '-' ? { o: from + i } : { n: from + i }) }));
const edit = (...parts) => ({ kind: 'edit', rows: parts.flat() });
/* An edit that changes every one of its `n` lines. */
const whole = (n) => edit(rows(n, '-'), rows(n, '+'));
/* The panel's row 346px and 566px wide, at the meta size of a 13px page; its row on a wide page. */
const AT_346 = { width: 346, fontSize: 13 * 0.85 };
const AT_566 = { width: 566, fontSize: 13 * 0.85 };
const AT_717 = { width: 717, fontSize: 13 * 0.85 };
/* What a fold draws: a line by its kind, a row in place of removed lines by its count in brackets. */
const drawn = (kept) => kept.change.rows.map((r) => (r.k === 'r' ? `[${r.count}]` : r.k)).join('');

test('the removed lines of a run that goes on to added lines keep their first lines and one row for the rest', () => {
  const r = edit(rows(5, '-'), rows(2, '+'), rows(1, ' ', 8), rows(4, '-', 9), rows(1, ' ', 13), rows(3, '-', 14), rows(1, '+', 14));
  const out = F.foldRemoved(r.rows, 2);
  const kinds = out.map((u) => (typeof u === 'number' ? r.rows[u].k : `[${u.count}]`)).join('');
  assert.equal(kinds, '--[3]++ ---- ---+', 'a run going on to unchanged lines stays whole, as does one with a single line more than is kept');
  assert.deepEqual(out.slice(0, 2), [0, 1], 'the rows kept by their index');
  assert.deepEqual(F.foldRemoved(rows(3, '+'), 0), [0, 1, 2], 'no removed lines: the rows as they are');
  assert.deepEqual(F.foldRemoved([...rows(4, '-'), ...rows(1, '+')], 1).map((u) => (typeof u === 'number' ? u : `[${u.count}]`)), [0, '[3]', 4]);
  assert.equal(F.REMOVED, 1 / 3);
});

test('an edit of 14 lines all changed: 2 removed lines, a row for the other 12 and 3 added at 346px, more at 566px', () => {
  const change = whole(14);
  const narrow = F.fold(change, AT_346);
  assert.equal(drawn(narrow), '--[12]+++', 'the 6 lines of a box under 448px: 2 of them the removed lines\', the row one');
  assert.deepEqual([narrow.left, narrow.folded, narrow.behind], [23, 12, 11]);
  assert.deepEqual(F.footWords(narrow), { words: '11 more lines', kind: 'more', less: false }, 'the button counts the added lines left');
  assert.equal(F.pressOf(narrow), 'more');
  assert.deepEqual(narrow.index, [0, 1, -1, 14, 15, 16], 'the row in place of removed lines is no row of the change');
  assert.equal(narrow.rest.split('\n').length, 23, 'the text of every line not drawn, the folded ones too, for the page\'s find');
  assert.ok(narrow.rest.startsWith('−value_3 = compute(3)\n'));
  const wide = F.fold(change, AT_566);
  assert.equal(drawn(wide), '---[11]++++++', 'the 10 lines from 448px: 3 of them the removed lines\'');
  assert.equal(F.footWords(wide).words, '8 more lines');
});

test('the removed lines take at least one line, a third of the 4 a change not applied shows', () => {
  const kept = F.fold(whole(4), { ...AT_717, notApplied: true });
  assert.equal(drawn(kept), '-[3]++');
  assert.deepEqual([kept.left, kept.behind], [5, 2]);
  assert.equal(drawn(F.fold(whole(6), AT_717)), '-'.repeat(6) + '+'.repeat(6), '12 lines and the 3 more: whole, nothing folded');
  assert.equal(drawn(F.fold(edit(rows(4, '-'), rows(10, '+')), AT_717)), '----++++++', 'a third of 10 takes 3, a single line more is not folded');
});

test('each run of removed lines keeps as many, and the cut that falls on a folded row goes on to the line added after it', () => {
  const change = edit(rows(5, '-'), rows(5, '+'), rows(2, ' ', 6), rows(5, '-', 8), rows(5, '+', 8));
  const kept = F.fold(change, AT_717);
  assert.equal(drawn(kept), '---[2]+++++ ', '3 of each run and a row for 2, the second run below the cut');
  assert.deepEqual([kept.left, kept.folded, kept.behind], [13, 2, 11]);
  const late = F.fold(edit(rows(6, ' '), rows(5, '-', 7), rows(5, '+', 7)), AT_717);
  assert.equal(drawn(late), `${' '.repeat(6)}---[2]+`, 'the 10th row is the folded one: on to the first added');
});

test('pressing the row shows 40, then 120... more removed lines and as many more lines; the button shows added ones', () => {
  const change = whole(14);
  const first = F.fold(change, AT_346);
  const removed = F.nextMore(change, first, 'removed');
  assert.equal(removed, 1);
  const all = F.fold(change, { ...AT_346, removed });
  assert.equal(drawn(all), '-'.repeat(14) + '+'.repeat(14));
  assert.deepEqual(F.footWords(all), { words: 'Show less', kind: 'less', less: false });
  assert.equal(drawn(F.fold(change, { ...AT_346, more: F.nextMore(change, first) })), '-'.repeat(14) + '+'.repeat(14),
    'a change within the lines the button gives shows whole, its removed lines too');
  const more = F.fold(edit(rows(50, '-'), rows(50, '+')), { ...AT_346, more: 1 });
  assert.equal(drawn(more), `--[48]${'+'.repeat(43)}`, 'the button\'s 40 lines more are added ones: the row stays');
  assert.deepEqual(F.footWords(more), { words: '7 more lines', kind: 'more', less: true });
  const few = F.fold(edit(rows(50, '-'), rows(10, '+')), { ...AT_346, more: 1 });
  assert.equal(drawn(few), `--[48]${'+'.repeat(10)}`);
  assert.deepEqual(F.footWords(few), { words: 'Show more', kind: 'more', less: true }, 'none it would count: Show more, Show less beside it');
  assert.equal(F.pressOf(few), 'removed', 'which shows the removed lines');
  const big = edit(rows(200, '-'), rows(200, '+'));
  const once = F.fold(big, { ...AT_346, removed: 1 });
  assert.equal(drawn(once).indexOf('['), 42, 'pressed once: the 2 lines and 40 more');
  assert.equal(once.change.rows[42].count, 158);
  assert.equal(F.budget({ width: 346, more: 1, removed: 2 }).most, 6 + 40 + 120);
});

test('a change whose lines left are all folded says Show more, and its button shows them', () => {
  const kept = F.fold(edit(rows(20, '-'), rows(1, '+')), AT_717);
  assert.equal(drawn(kept), '---[17]+');
  assert.deepEqual([kept.left, kept.behind], [17, 0]);
  assert.deepEqual(F.footWords(kept), { words: 'Show more', kind: 'more', less: false });
  assert.equal(F.pressOf(kept), 'removed');
  assert.equal(F.fold(edit(rows(20, '-'), rows(1, '+')), { ...AT_717, removed: 1 }).left, 0);
  assert.equal(F.fold({ ...edit(rows(20, '-'), rows(1, '+')), more: 30 }, AT_717).behind, 30, 'lines past those the page has are counted as before');
});

test('no row in place of removed lines side by side, in a whole file, or in a change shown whole', () => {
  const sides = F.fold(edit(rows(30, '-'), rows(30, '+')), { width: 1300, fontSize: 11.05, split: true });
  assert.ok(sides.change.rows.every((r) => r.k !== 'r'));
  assert.equal(sides.folded, 0);
  const file = F.fold({ kind: 'write', rows: rows(30, '+') }, { ...AT_346, whole: true });
  assert.ok(file.change.rows.every((r) => r.k !== 'r'));
  assert.equal(F.fold(whole(4), AT_717).change.rows.length, 8);
});

test('what a fold draws counts its folded row, so that a width that changes the row is followed', () => {
  const change = whole(14);
  assert.notEqual(F.fold(change, AT_346).sig, F.fold(change, AT_566).sig);
  assert.equal(F.fold(change, AT_346).sig, F.fold(change, { ...AT_346, width: 360 }).sig);
  const a = F.fold(edit(rows(6, '-'), rows(2, '+'), rows(10, ' ', 3)), AT_717);
  const b = F.fold(edit(rows(7, '-'), rows(2, '+'), rows(10, ' ', 3)), AT_717);
  assert.equal(drawn(a), '---[3]++    ');
  assert.equal(a.change.rows.length, b.change.rows.length, 'as many rows drawn');
  assert.notEqual(a.sig, b.sig, 'but a row in place of 3 removed lines is not one in place of 4');
});

/* ---------- the page: a stand-in DOM, enough for folds() and the rows drawChange draws ---------- */

function standIn(width) {
  const doc = { activeElement: null, scrollingElement: { scrollTop: 0 }, scrolled: [] };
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
    scrollIntoView() { doc.scrolled.push(this); }
    querySelector(sel) {
      const path = /^:scope((?: > \.[\w-]+)+)$/.exec(sel);
      if (path) {
        let at = [this];
        for (const cls of path[1].split(' > .').slice(1)) at = at.flatMap((e) => e.children.filter((c) => c.classList.contains(cls)));
        return at[0] || null;
      }
      const tag = sel.toUpperCase();
      const walk = (e) => { for (const c of e.children) { if (c.tagName === tag) return c; const d = walk(c); if (d) return d; } return null; };
      return walk(this);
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
  return { doc, win, box, El };
}

/* A row's box drawn as media/chat.js drawChange draws it: its rows, the row in place of removed lines DF's, then the
   buttons under them. */
function rowOf(width, change, notApplied = () => false) {
  const { doc, win, box } = standIn(width);
  const DF = F.folds(win);
  DF.hold(box, notApplied);
  const shown = [];
  const draw = () => {
    box.clear();
    const kept = DF.fold(box, change, false, false);
    const list = doc.createElement('div');
    list.className = 'diff-rows';
    for (const r of kept.change.rows) {
      if (r.k === 'r') { list.appendChild(DF.foldRow(box, r)); continue; }
      const row = doc.createElement('div');
      row.className = `diff-row ${r.k === '+' ? 'd-add' : r.k === '-' ? 'd-del' : 'd-ctx'}`;
      list.appendChild(row);
    }
    box.appendChild(list);
    shown.push(drawn(kept));
    DF.foot(box, kept, draw);
  };
  draw();
  const list = () => box.children.find((c) => c.classList.contains('diff-rows'));
  const folds = () => list().children.filter((c) => c.classList.contains('d-removed'));
  const foot = () => box.children.find((c) => c.classList.contains('diff-foot'));
  return { doc, box, DF, draw, shown, folds, foot, words: () => foot().children.map((b) => b.textContent) };
}

test('the row in place of removed lines is a button saying how many, which shows them', () => {
  const r = rowOf(346, whole(14));
  assert.deepEqual(r.shown, ['--[12]+++']);
  const [fold] = r.folds();
  assert.equal(fold.className, 'diff-row d-removed');
  assert.equal(fold.dataset.hides, '12');
  const btn = fold.children[0];
  assert.deepEqual([btn.tagName, btn.type, btn.textContent], ['BUTTON', 'button', '12 more removed lines']);
  assert.equal(btn.getAttribute('aria-label'), 'Show 12 more removed lines');
  assert.equal(btn.children[0].getAttribute('class'), 'diff-fold-caret', "the new look's caret after its words (claude-fold-caret.test.js)");
  assert.deepEqual(r.words(), ['11 more lines']);
  btn.fire('click');
  assert.equal(r.shown.at(-1), '-'.repeat(14) + '+'.repeat(14));
  assert.deepEqual(r.words(), ['Show less']);
  assert.equal(r.doc.activeElement, r.foot().children[0], 'pressed with the pointer: the focus on the button under the lines');
  assert.deepEqual(r.doc.scrolled, [], 'not scrolled to');
  r.foot().children[0].fire('click');
  assert.equal(r.shown.at(-1), '--[12]+++', 'Show less: the removed lines folded again');
  assert.deepEqual(r.words(), ['11 more lines']);
});

test('a change not applied says "N more lines" in the row, of the old text', () => {
  const r = rowOf(717, whole(4), () => true);
  assert.deepEqual(r.shown, ['-[3]++']);
  const btn = r.folds()[0].children[0];
  assert.equal(btn.textContent, '3 more lines');
  assert.equal(btn.getAttribute('aria-label'), 'Show 3 more lines of the old text');
});

test('pressed with a key, the focus goes to the first button of the rows from its place on, else the one under them', () => {
  const two = rowOf(346, edit(rows(50, '-'), rows(50, '+'), rows(50, '-', 51), rows(50, '+', 51)));
  assert.deepEqual(two.shown, ['--[48]+++']);
  two.folds()[0].children[0].fire('click', { detail: 0 });
  assert.equal(two.shown.at(-1), `${'-'.repeat(42)}[8]+++`, 'the 2 and 40 more, a row for the other 8');
  const now = two.folds()[0].children[0];
  assert.equal(two.doc.activeElement, now, 'the row now in its place');
  assert.deepEqual(two.doc.scrolled, [now], 'scrolled into view');
  const one = rowOf(346, whole(14));
  one.folds()[0].children[0].fire('click', { detail: 0 });
  assert.equal(one.doc.activeElement, one.foot().children[0], 'no row left: the button under the lines');
  assert.deepEqual(one.doc.scrolled, [one.foot().children[0]]);
});

test('the button under the lines presses the row once it would count none, and a search shows every line', () => {
  const r = rowOf(717, edit(rows(20, '-'), rows(1, '+')));
  assert.deepEqual(r.words(), ['Show more']);
  r.foot().children[0].fire('click');
  assert.equal(r.shown.at(-1), `${'-'.repeat(20)}+`);
  assert.deepEqual(r.words(), ['Show less']);
  const s = rowOf(346, edit(rows(50, '-'), rows(10, '+')));
  assert.deepEqual([s.shown.at(-1), s.words()], ['--[48]+++', ['7 more lines']]);
  s.foot().children[0].fire('click');
  assert.equal(s.shown.at(-1), `--[48]${'+'.repeat(10)}`);
  assert.deepEqual(s.words(), ['Show more', 'Show less']);
  s.foot().children[0].fire('click');
  assert.equal(s.shown.at(-1), `${'-'.repeat(50)}${'+'.repeat(10)}`);
  assert.deepEqual(s.words(), ['Show less']);
  const f = rowOf(346, edit(rows(50, '-'), rows(10, '+')));
  assert.equal(f.DF.showAll(f.box), true);
  assert.equal(f.shown.at(-1), `${'-'.repeat(50)}${'+'.repeat(10)}`, 'both pressed till none is left');
  assert.equal(f.DF.showAll(f.box), false);
});

/* ---------- the page's wiring and style sheet ---------- */

test('drawChange draws a row in place of removed lines as the fold\'s row', () => {
  const src = fs.readFileSync(path.join(MEDIA, 'chat.js'), 'utf8');
  assert.match(src, /if \(r\.k === 'r'\) \{ rows\.push\(DF\.foldRow\(box, r\)\); continue; \}/);
});

/* The rules of a style sheet, each with the at-rules it is in: { at, selector, decl }. */
function rulesOf(css, within = []) {
  const body = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  let i = 0;
  while (i < body.length) {
    const open = body.indexOf('{', i);
    if (open < 0) break;
    const head = body.slice(i, open).trim().replace(/\s+/g, ' ');
    let depth = 1, j = open + 1;
    while (j < body.length && depth) { if (body[j] === '{') depth++; else if (body[j] === '}') depth--; j++; }
    const inner = body.slice(open + 1, j - 1);
    if (head.startsWith('@')) out.push(...rulesOf(inner, [...within, head]));
    else {
      const decl = {};
      for (const part of inner.split(/;(?![^(]*\))/)) {
        const colon = part.indexOf(':');
        if (colon > 0) decl[part.slice(0, colon).trim()] = part.slice(colon + 1).trim().replace(/\s+/g, ' ');
      }
      for (const selector of head.split(/,(?![^(]*\))/).map((s) => s.trim())) out.push({ at: within, selector, decl });
    }
    i = j;
  }
  return out;
}
const RULES = rulesOf(fs.readFileSync(path.join(MEDIA, 'claude-removed-fold.css'), 'utf8'));
const declOf = (selector, within = []) => Object.assign({}, ...RULES.filter((r) => r.selector === selector && r.at.join('|') === within.join('|')).map((r) => r.decl));

test('the row is drawn as the panel draws it, between two hairlines, its words the button at the row\'s height', () => {
  const FOLDED = `${ROW} .diff-row.d-removed`;
  const row = declOf(FOLDED);
  assert.deepEqual([row.display, row['align-items'], row.gap, row.padding, row.color, row['font-family'], row['font-size'], row['white-space'], row['user-select']],
    ['flex', 'center', '8px', '0 10px', 'var(--cc-quiet)', 'var(--at-page-font)', 'calc(var(--vscode-chat-font-size, 13px) * .85)', 'nowrap', 'none']);
  for (const side of ['::before', '::after']) {
    const h = declOf(`${FOLDED}${side}`);
    assert.equal(h['border-top'], '1px solid var(--at-hairline)', side);
    assert.equal(h.content, '""');
  }
  assert.equal(declOf(`${FOLDED}::before`).flex, '0 1 12px');
  assert.equal(declOf(`${FOLDED}::after`).flex, '1', 'the second runs to the row\'s end');
  const b = declOf(`${FOLDED} > .diff-fold-more`);
  assert.deepEqual([b.flex, b['max-width'], b.margin, b['padding-block'], b['line-height'], b['text-align'], b['white-space'], b['text-wrap']],
    ['none', '100%', '-1px -7px', '0', 'inherit', 'start', 'normal', 'balance']);
  assert.equal(declOf(`${FOLDED} > .diff-fold-more::before`).inset, 'min(-4px, 50% - 12px) 0', 'found 4px over and under its words');
  /* A light theme draws the row's words darker by the rule of the change's lines (claude-card-diff.css), which the row
     is in and the words inherit, as the panel's one rule for those lines: the sheet has none of its own. */
  assert.ok(!RULES.some((r) => r.decl['-webkit-text-fill-color']), 'no fill colour of the words\' own');
  for (const r of RULES) assert.ok(r.selector.startsWith(P), r.selector);
});

test('the style sheet comes after the fold\'s, once', () => {
  assert.ok(at('claude-removed-fold.css') > at('claude-diff-fold.css'));
  assert.equal(pageFiles.STYLES.filter((s) => s[1] === 'claude-removed-fold.css').length, 1);
});
