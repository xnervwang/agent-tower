// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The indent of an edit's or a write's lines on its call row, on a Claude Code or OpenCode page, as the Claude Code
 * panel's new look draws it (media/claude-line-cut.js sharedIndent, indentOf, dress and painterOf, its .css, and the
 * fold that hands it the lines shown in media/claude-diff-fold.js): the indent all the lines drawn share takes no room,
 * counted over those that are not blank and not cut off their start; each line's `--hang` is the rest of its indent;
 * a line whose own indent is 8 columns or less, all spaces or all tabs, with no changed word in it, that holds a word
 * of 20 characters or more, has its indent drawn as room instead, never an unchanged line of an edit.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const L = require('../../media/claude-line-cut.js');
const F = require('../../media/claude-diff-fold.js');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const ROW = 'body:not([data-agent="Codex"]) .tool-diff.cc-row';
const FONT = 13 * 0.85;

const sp = (n) => ' '.repeat(n);
/* An edit inside a loop: two lines above it, the line changed, one below. */
const LOOP = () => [
  { k: ' ', t: `${sp(8)}for item in items:`, o: 4, n: 4 },
  { k: ' ', t: `${sp(12)}if item.kind == "grocery":`, o: 5, n: 5 },
  { k: '-', t: `${sp(16)}amount = item.price * item.count`, o: 6 },
  { k: '+', t: `${sp(16)}amount = item.unit_price_in_cents * item.count`, n: 6 },
  { k: ' ', t: '', o: 7, n: 7 },
  { k: ' ', t: `${sp(12)}total += amount`, o: 8, n: 8 },
];

test('the indent the lines share: tabs then spaces, over the lines that are not blank and not cut off their start', () => {
  assert.equal(L.sharedIndent(LOOP()), sp(8));
  assert.equal(L.sharedIndent([{ k: '+', t: '\t\t  a' }, { k: '-', t: '\t\t b' }, { k: ' ', t: '\t\t\tc' }]), '\t\t', 'the longest start all of them have');
  assert.equal(L.sharedIndent([{ k: '+', t: '    a' }, { k: '+', t: '\tb' }]), '', 'spaces and a tab share nothing');
  assert.equal(L.sharedIndent([{ k: '+', t: '    a' }, { k: '+', t: '  \r' }, { k: '+', t: '' }, { k: '+', t: '\t' }]), sp(4), 'blank lines do not count');
  assert.equal(L.sharedIndent([{ k: '+', t: '    a' }, { k: '+', t: 'middle', cut: [30, 0] }]), sp(4), 'a line cut off its start does not count');
  assert.equal(L.sharedIndent([{ k: 'f', t: 'Update a.py' }, { k: '~', count: 3 }, { k: 'r', count: 2 }, { k: '@', t: '@@' }, { k: '+', t: '      x' }]), sp(6), 'nor a row that is not a line');
  assert.equal(L.sharedIndent([{ k: '+', t: '  ' }, { k: ' ', t: '' }]), '', 'blank lines only: none');
  assert.equal(L.sharedIndent([]), '');
  assert.equal(L.sharedIndent([{ k: '+', t: '  x' }, { k: '+', t: '    y' }]), sp(2), 'never more than a line\'s own');
});

test('a line keeps the rest of its indent as its hang, drawn as room where it holds a long word', () => {
  const rows = LOOP();
  const shared = L.sharedIndent(rows);
  assert.deepEqual(rows.map((r) => L.indentOf(r, shared)), [
    { skip: 8, hang: 0, padded: false },
    { skip: 8, hang: 4, padded: false },
    { skip: 8, hang: 8, padded: false },
    { skip: 16, hang: 8, padded: true },
    { skip: 0, hang: 0, padded: false },
    { skip: 8, hang: 4, padded: false },
  ], 'the added line\'s "item.unit_price_in_cents" is 24 characters: its 8 columns of own indent drawn as room');
  const long = 'x = aVeryLongIdentifierNameOfTheModule';
  assert.deepEqual(L.indentOf({ k: ' ', t: `${sp(12)}${long}` }, sp(4)), { skip: 4, hang: 8, padded: false }, 'an unchanged line of an edit is never padded');
  assert.deepEqual(L.indentOf({ k: ' ', t: `${sp(12)}${long}` }, sp(4), { whole: true }), { skip: 12, hang: 8, padded: true }, 'a whole file\'s is');
  assert.deepEqual(L.indentOf({ k: '+', t: `${sp(14)}${long}` }, sp(4)), { skip: 4, hang: 8, padded: false }, 'an own indent of 10 columns is over 8');
  assert.deepEqual(L.indentOf({ k: '+', t: `\t\t\t\t${long}` }, ''), { skip: 4, hang: 8, padded: true }, '4 tabs are 8 columns');
  assert.deepEqual(L.indentOf({ k: '+', t: `\t  ${long}` }, ''), { skip: 0, hang: 4, padded: false }, 'a tab then spaces is not padded');
  assert.deepEqual(L.indentOf({ k: '+', t: `\t ${long}` }, ''), { skip: 0, hang: 4, padded: false }, 'an odd count of spaces after tabs one column more');
  assert.deepEqual(L.indentOf({ k: '+', t: `${sp(8)}${long}` }, sp(4), { changedAt: 6 }), { skip: 4, hang: 4, padded: false }, 'a changed word in its own indent');
  assert.deepEqual(L.indentOf({ k: '+', t: `${sp(8)}${long}` }, sp(4), { changedAt: 8 }), { skip: 8, hang: 4, padded: true }, 'a changed word after it');
  assert.deepEqual(L.indentOf({ k: '+', t: `${sp(8)}${'short words '.repeat(50)}${long}` }, ''), { skip: 0, hang: 8, padded: false }, 'a long word past the first 500 characters');
  assert.deepEqual(L.indentOf({ k: '+', t: `${sp(6)}${long}`, cut: [40, 0] }, sp(4)), { skip: 0, hang: 6, padded: false }, 'a line cut off its start keeps its indent');
  assert.deepEqual(L.indentOf({ k: '+', t: sp(10) }, sp(4)), { skip: 0, hang: 8, padded: false }, 'a blank line keeps its spaces');
  assert.deepEqual(L.indentOf({ k: '+', t: long }, ''), { skip: 0, hang: 0, padded: true }, 'no indent: padded, nothing to skip');
  assert.equal(L.indentOf({ k: '+', t: `    ${'y'.repeat(19)}` }, '').padded, false, '19 characters are not a long word');
  assert.deepEqual([L.LONG_WORD, L.WORD_REACH, L.HANG], [20, 500, 8], 'the panel\'s measures');
});

/* ---------- the page: a stand-in DOM ---------- */

class Text {
  constructor(v) { Object.assign(this, { nodeType: 3, nodeValue: String(v), parentNode: null }); }
  get textContent() { return this.nodeValue; }
}
class El {
  constructor(tag) {
    Object.assign(this, { nodeType: 1, tagName: tag.toUpperCase(), className: '', childNodes: [], parentNode: null, vars: {} });
    this.style = { setProperty: (k, v) => { this.vars[k] = v; } };
  }
  get children() { return this.childNodes.filter((n) => n.nodeType === 1); }
  get firstChild() { return this.childNodes[0] || null; }
  get classList() { return { contains: (c) => this.className.split(/\s+/).includes(c) }; }
  get textContent() { return this.childNodes.map((n) => n.textContent).join(''); }
  set textContent(v) { this.childNodes = []; this.append(new Text(v)); }
  append(...xs) { for (const x of xs) { x.parentNode = this; this.childNodes.push(x); } }
  appendChild(x) { this.append(x); return x; }
  insertBefore(x, ref) { x.parentNode = this; const i = this.childNodes.indexOf(ref); if (i < 0) this.childNodes.push(x); else this.childNodes.splice(i, 0, x); return x; }
  removeChild(x) { this.childNodes.splice(this.childNodes.indexOf(x), 1); x.parentNode = null; return x; }
}
const doc = { createElement: (tag) => new El(tag), createTextNode: (v) => new Text(v) };
/* A line's text span: plain text, or pieces { cls, text, tag } in that element. */
function span(...parts) {
  const s = new El('span');
  s.className = 'diff-text';
  for (const p of parts) {
    if (typeof p === 'string') { s.append(new Text(p)); continue; }
    const c = new El(p.tag || 'span');
    c.className = p.cls;
    c.append(new Text(p.text));
    s.append(c);
  }
  return s;
}
const shape = (s) => s.childNodes.map((n) => (n.nodeType === 3 ? n.nodeValue : [n.className, n.textContent]));

test('a line drawn has the indent the lines share taken into an element that takes no room, its colours kept on the rest', () => {
  const rows = LOOP();
  const shared = L.sharedIndent(rows);
  const s = span(sp(12), { cls: 'cc-code-control', text: 'if' }, ' item.kind == ', { cls: 'cc-code-string', text: '"grocery"' }, ':');
  L.dress(doc, s, rows[1], shared);
  assert.deepEqual(shape(s), [['diff-indent', sp(8)], sp(4), ['cc-code-control', 'if'], ' item.kind == ', ['cc-code-string', '"grocery"'], ':']);
  assert.equal(s.textContent, rows[1].t, 'every character is still there, in order');
  assert.deepEqual([s.vars['--hang'], s.className], ['4', 'diff-text']);

  const added = span(sp(16), 'amount = item.', { cls: 'cc-word', tag: 'ins', text: 'unit_price_in_cents' }, ' * item.count');
  L.dress(doc, added, rows[3], shared);
  assert.deepEqual(shape(added), [['diff-indent', sp(16)], 'amount = item.', ['cc-word', 'unit_price_in_cents'], ' * item.count'], 'its own indent drawn as room too');
  assert.deepEqual([added.vars['--hang'], added.className], ['8', 'diff-text diff-padded']);

  const blank = span('');
  L.dress(doc, blank, rows[4], shared);
  assert.deepEqual([shape(blank), blank.vars['--hang']], [[''], '0'], 'a blank line as it is');

  const moved = span({ cls: 'cc-word', tag: 'ins', text: sp(10) }, 'x = aVeryLongIdentifierNameOfTheModule');
  L.dress(doc, moved, { k: '+', t: `${sp(10)}x = aVeryLongIdentifierNameOfTheModule` }, sp(4));
  assert.deepEqual(shape(moved), [['diff-indent', sp(4)], ['cc-word', sp(6)], 'x = aVeryLongIdentifierNameOfTheModule'], 'an indent changed: only what the lines share taken off');
  assert.deepEqual([moved.vars['--hang'], moved.className], ['6', 'diff-text']);
});

test('a line cut keeps its indent off its start, the words after it, and one cut off its start keeps all its indent', () => {
  const end = { k: '+', t: `${sp(12)}return compute(value)`, cut: [0, 40, 'changed'] };
  const s = span(`${sp(12)}return compute(value)${'x'.repeat(40)}`);
  L.dress(doc, s, end, sp(8));
  assert.deepEqual(shape(s), [['diff-indent', sp(8)], `${sp(4)}return compute(value)`, ['diff-cut diff-cut-end', '… 40 more characters, with changes']]);
  assert.equal(s.vars['--hang'], '4');
  const front = { k: '+', t: '  middle of it', cut: [30, 0] };
  const f = span(`${'y'.repeat(30)}  middle of it`);
  L.dress(doc, f, front, sp(8));
  assert.deepEqual(shape(f), [['diff-cut', '… '], '  middle of it']);
  assert.equal(f.vars['--hang'], '2');
});

test('the painter takes the indent once from the lines a row shows, and dresses a whole file\'s as one', () => {
  const rows = LOOP();
  const seen = [];
  const paint = L.painterOf(doc, rows, (given) => { seen.push(given.length); return () => {}; })(rows);
  const spans = rows.map((r) => span(r.t));
  rows.forEach((_, i) => paint(i, spans[i]));
  assert.deepEqual(seen, [6], 'the colours painted once for the rows');
  assert.deepEqual(spans.map((s) => (s.children[0] && s.children[0].className === 'diff-indent' ? s.children[0].textContent.length : 0)), [8, 8, 8, 16, 0, 8]);
  const file = [{ k: ' ', t: '    def total(self):' }, { k: ' ', t: '        return self.sums["grocery"] + self.sums["household"]' }];
  const own = span(file[1].t);
  L.painterOf(doc, file, null, true)(file)(1, own);
  assert.deepEqual([own.children[0].textContent, own.className], [sp(8), 'diff-text diff-padded'], 'an unchanged line of a whole file is padded');
  const edit = span(file[1].t);
  L.painterOf(doc, file, null)(file)(1, edit);
  assert.deepEqual([edit.children[0].textContent, edit.className], [sp(4), 'diff-text'], 'an edit\'s is not');
  const reader = { ...doc, body: new El('body') };
  reader.body.className = 'vscode-dark vscode-using-screen-reader';
  const spoken = span(file[1].t);
  L.painterOf(reader, file, null, true)(file)(1, spoken);
  assert.deepEqual([spoken.children[0].textContent, spoken.className, spoken.vars['--hang']], [sp(4), 'diff-text', '4'], 'laid out for a screen reader: the shared indent taken off, none drawn as room');
  assert.equal(L.indentOf({ k: '+', t: `${sp(8)}x = aVeryLongIdentifierNameOfTheModule` }, sp(4), { spoken: true }).padded, false);
});

test('the lines the row shows give the indent: those shown before the rest, all of them once all show', () => {
  const rows = [
    ...Array.from({ length: 12 }, (_, i) => ({ k: '+', t: `${sp(8)}value_${i} = ${i}`, n: i + 1 })),
    { k: '+', t: 'END = True', n: 13 },
  ];
  const change = { kind: 'write', rows };
  const o = { width: 339, fontSize: FONT, whole: true };
  const kept = F.fold(change, o);
  assert.ok(kept.left > 0 && !kept.change.rows.some((r) => r.t === 'END = True'), 'the last line is left out');
  assert.equal(L.sharedIndent(kept.change.rows), sp(8));
  const all = F.fold(change, { ...o, more: F.nextMore(change, kept) });
  assert.equal(all.left, 0);
  assert.equal(L.sharedIndent(all.change.rows), '', 'the unindented line shown: none shared');

  const win = { document: doc, navigator: { userAgent: 'Linux' }, getComputedStyle: () => ({ fontSize: '13px', getPropertyValue: () => '' }) };
  const DF = F.folds(win);
  const s = span(rows[0].t);
  DF.dressOf(kept, null)(kept.change.rows)(0, s);
  assert.deepEqual([s.children[0].className, s.children[0].textContent], ['diff-indent', sp(8)], 'the page\'s fold dresses its lines with it');
  const w = [{ k: ' ', t: '    x = aVeryLongIdentifierNameOfTheModule' }, { k: ' ', t: '  y' }];
  const pad = span(w[0].t);
  DF.dressOf({ change: { rows: w }, opts: { whole: true } }, null)(w)(0, pad);
  assert.equal(pad.className, 'diff-text diff-padded', 'and tells it the lines are a whole file\'s');
});

test('the indent that takes no room and the indent drawn as room are laid out as the panel\'s', () => {
  const css = fs.readFileSync(path.join(MEDIA, 'claude-line-cut.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const declOf = (selector) => {
    const out = {};
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (!m[1].split(',').map((x) => x.trim().replace(/\s+/g, ' ')).includes(selector)) continue;
      for (const part of m[2].split(';')) { const c = part.indexOf(':'); if (c > 0) out[part.slice(0, c).trim()] = part.slice(c + 1).trim(); }
    }
    return out;
  };
  assert.deepEqual(declOf(`${ROW} .diff-indent`), { 'tab-size': '0', 'white-space': 'pre', 'font-size': '0' });
  assert.deepEqual(declOf(`${ROW} .diff-text.diff-padded`), { 'text-indent': '-2ch' }, 'its first row where the indent ends, the rows it wraps onto 2 columns past it');
  const text = declOf(`${ROW} .diff-text`);
  assert.deepEqual([text['padding-left'], text['text-indent']], ['calc((var(--hang, 0) + 2) * 1ch)', 'calc((var(--hang, 0) + 2) * -1ch)']);
});
