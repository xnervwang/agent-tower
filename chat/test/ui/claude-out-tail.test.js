// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for how the Claude Code panel's new look folds a long command output on Claude Code and OpenCode pages
 * (media/claude-out-tail.js and .css, the wiring in media/chat.js), for any command but one that lists what it found.
 * The fold shows the first 3 lines, a row with "N more lines", a line across and Open in editor, then the last 5
 * lines, the last of them wrapping. An output of 11 lines or fewer does not fold. The button shows 40, 120, 280...
 * rows of the middle in all, with Show less at the top right and beside the count. A listing command's output keeps
 * the listing fold, and a Codex page has none of it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const T = require('../../media/claude-out-tail.js');
const OL = require('../../media/claude-out-lines.js');
const pageFiles = require('../../src/ui/page-files');
const { at } = require('./page-order');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const C = 'body:not([data-agent="Codex"])';
/* `n` lines "row01 xxx…" of `w` x's each, as a script prints them. */
const rows = (n, w) => `${Array.from({ length: n }, (_, i) => `row${String(i + 1).padStart(2, '0')} ${'x'.repeat(w)}`).join('\n')}\n`;
const shape = (f) => (f ? [f.head, f.tail - f.head, f.lines.length - f.tail] : null);

test('the first 3 lines, the middle folded, the last 5; nothing folded for 11 lines or fewer', () => {
  assert.deepEqual(shape(T.foldOf(rows(30, 200))), [3, 22, 5], 'the panel: row01-03, "22 more lines", row26-30');
  assert.deepEqual(shape(T.foldOf(rows(12, 40))), [3, 4, 5], 'the panel: "4 more lines"');
  for (const n of [11, 9, 8, 3, 1]) assert.equal(T.foldOf(rows(n, 40)), null, `${n} lines show whole, as the panel shows them`);
  assert.deepEqual(shape(T.foldOf(rows(70, 40))), [3, 62, 5]);
  assert.deepEqual(shape(T.foldOf(`\n  \n${rows(30, 10)}\n\n`)), [3, 22, 5], 'the blank lines it starts and ends with are not its lines');
});

test('a blank line where the tail would start is left to the middle, as is one at the end of the head', () => {
  const lines = rows(30, 10).trimEnd().split('\n');
  lines[25] = '';
  lines[2] = '   ';
  const f = T.foldOf(lines.join('\n'));
  assert.deepEqual([f.head, f.tail], [2, 26], 'the tail from the line after the blank one, the head before the blank one');
});

test('each press shows 40, 120, 280... rows of the middle from its top, all of it once no more than 3 are left', () => {
  const f = T.foldOf(rows(200, 40));
  const middle = f.lines.slice(f.head, f.tail);
  const left = (p) => middle.length - T.shownOf(middle, p, 75, T.sharersOf(f.lines, 75));
  assert.deepEqual([left(1), left(2), left(3)], [152, 72, 0], 'the panel: 192, then 152, 72, then all');
  const wide = T.foldOf(rows(30, 200));
  const wideMiddle = wide.lines.slice(wide.head, wide.tail);
  assert.equal(T.shownOf(wideMiddle, 1, 75, 1), 14, 'a line counts the rows it takes: lines of 3 rows until the 40 are spent');
  assert.equal(T.shownOf(wideMiddle, 1, 170, 1), wideMiddle.length, 'of 2 rows, 20 lines, and the 2 left go with them');
  assert.equal(T.shownOf(wideMiddle, 0, 75, 1), 0, 'none before a press');
  assert.equal(T.sharersOf(['a'.repeat(800), 'b'.repeat(900), 'c'], 75), 2, 'lines over 10 rows share the rows');
  assert.equal(T.sharersOf(Array.from({ length: 9 }, () => 'd'.repeat(800)), 75), 4, 'at most 4 of them');
  assert.equal(T.columnsOf(513, 11.05), 75);
  assert.equal(T.columnsOf(0, 11.05), 40, 'a box not laid out is taken to hold 40');
});

test('the page draws the fold until its count is pressed, then more of the middle at each press, and Show less folds it again', () => {
  const doc = standIn();
  const entry = doc.entry();
  let drawn = 0;
  const redraw = () => { drawn++; T.show(entry, rows(70, 40), 'python3 rows.py 70 40', redraw); };
  assert.equal(T.show(entry, rows(70, 40), 'python3 rows.py 70 40', redraw), false, 'folded, the page draws it (claude-out-lines.js)');
  assert.equal(T.press(entry), false, 'no fold drawn, nothing to press');
  const row = doc.createElement('span');
  row.className = 'out-fold';
  row.append(entry.outMore, entry.outOpen);
  entry.outPre.append(row);
  assert.equal(T.press(entry), true, 'the count in the row the page drew');
  entry.foot.append(entry.outMore, entry.outOpen);
  row.remove();
  redraw();
  const lines = (pre) => pre.children.filter((c) => /out-line/.test(c.className)).map((c) => [c.textContent.slice(0, 5), c.className]);
  const tail = entry.outTailParts.tail;
  assert.deepEqual(lines(entry.outPre).map((l) => l[0]).slice(-2), ['row42', 'row43'], 'the head and 40 lines of the middle');
  assert.ok(lines(entry.outPre).every((l) => /out-wraps/.test(l[1])), 'every line wrapping');
  assert.deepEqual(lines(tail).map((l) => l[0]), ['row66', 'row67', 'row68', 'row69', 'row70'], 'the last 5 under the row');
  assert.deepEqual([entry.outMore.textContent, entry.outMore.hidden, entry.outTailParts.beside.hidden, entry.outTailParts.top.parentNode === entry.outPre], ['22 more lines', false, false, true]);
  assert.equal(entry.outPre.childNodes[0], entry.outTailParts.top, 'Show less first in the box, at its top right');
  assert.deepEqual(entry.wrap.childNodes.map((n) => n.className), ['out-head', 'out-foot out-midrow', 'out-tail'], 'the row between the head\'s box and the tail\'s');
  assert.equal(T.press(entry), true, 'its count pressed again');
  redraw();
  assert.deepEqual([entry.outMore.hidden, entry.foot.classList.has('out-midrow'), tail.hidden, entry.outTailParts.beside.hidden], [true, false, true, false], 'all of it: Show less and Open in editor under the lines');
  assert.equal(lines(entry.outPre).length, 70);
  const before = drawn;
  T.show(entry, rows(70, 40), 'python3 rows.py 70 40', redraw);
  assert.equal(drawn, before, 'shown again unchanged, it is not drawn again');
  entry.outTailParts.beside.click({ detail: 1 });
  assert.equal(entry.outPresses, 0, 'Show less folds it again');
  assert.deepEqual([tail.hidden, entry.outTailParts.top.parentNode, entry.foot.classList.has('out-midrow'), entry.outBox.classList.has('out-tailed')], [true, null, false, false], 'the box left for the page to fold again');
});

test('pressed while its count is in the row of the fold the page drew, the last lines show in their box under the row', () => {
  const doc = standIn();
  const entry = doc.entry();
  const text = rows(70, 40);
  const row = doc.createElement('span');
  row.className = 'out-fold';
  entry.outPre.append(row);
  OL.dock(entry, row);
  assert.equal(entry.outMore.parentElement, row, 'the count in the row, as claude-out-lines.js paint docks it');
  assert.equal(T.press(entry), true);
  const redraw = () => T.show(entry, text, 'python3 rows.py 70 40', redraw);
  assert.equal(redraw(), true);
  const tail = entry.outTailParts.tail;
  assert.equal(tail.parentElement, entry.wrap, 'the tail\'s box beside the head\'s, not among its lines');
  assert.deepEqual(entry.wrap.children.map((n) => n.className), ['out-head', 'out-foot out-midrow', 'out-tail'], 'the head, the row, the tail');
  assert.deepEqual(tail.children.map((c) => c.textContent.slice(0, 5)), ['row66', 'row67', 'row68', 'row69', 'row70'], 'the last 5 under the row');
  assert.deepEqual([entry.outMore.parentElement, entry.outTailParts.beside.parentElement], [entry.foot, entry.foot], 'the count and Show less in the row between');
});

test('an output that does not fold is left to the page, with Show less once its Show more was pressed', () => {
  const doc = standIn();
  const entry = doc.entry();
  entry.outPresses = 1;
  assert.equal(T.show(entry, rows(9, 40), 'python3 x.py', () => {}), false);
  entry.outAll = true;
  assert.equal(T.footOf(entry, () => {}), true, 'once its Show more was pressed');
  assert.deepEqual([entry.outMore.hidden, entry.outTailParts.beside.hidden, entry.outOpen.hidden], [true, false, false], 'Show less and Open in editor under it');
  assert.equal(entry.outBox.classList.has('out-unfolded'), true, 'and it grows with the whole output');
});

test('on a Claude Code or OpenCode page the pressed fold of any command but a listing one is drawn this way', () => {
  const page = fs.readFileSync(path.join(MEDIA, 'chat.js'), 'utf8');
  assert.ok(page.includes('const TF = CF && window.ClaudeOutTail ? window.ClaudeOutTail : null;'), 'chat.js uses ClaudeOutTail on a Claude Code or OpenCode page');
  assert.ok(page.includes('const tailed = !!TF && !OL.listsOnly(command, true, ps ? CF.linesOf(result) : undefined);'));
  assert.ok(page.includes('if (tailed && TF.show(entry, result, command, again)) return;'));
  assert.ok(page.indexOf('if (tailed && TF.show(entry, result, command, again)) return;') < page.indexOf('let fold = shell && !entry.outAll && !live ? foldOf(result) : null;'), 'before the page folds it');
  assert.ok(page.includes('if (tailed) TF.footOf(entry, again);'));
  assert.ok(page.includes('if (whole || !(window.ClaudeOutTail && window.ClaudeOutTail.press(entry))) {'));
  assert.equal(OL.listsOnly('cat a.py'), true);
  assert.equal(OL.listsOnly('python3 rows.py 30 200'), false);
});

test('the row of a pressed fold looks as the panel\'s: 1px above, 2px below, a hairline across, Open in editor at the right', () => {
  const css = fs.readFileSync(path.join(MEDIA, 'claude-out-tail.css'), 'utf8');
  const rule = (sel) => { const i = css.indexOf(`${sel} {`); assert.ok(i >= 0, sel); return css.slice(i, css.indexOf('}', i)); };
  assert.match(rule(`${C} .tool-out.out-tailed .out-foot.out-midrow`), /align-items: center;\n  margin: 1px 0 2px;/);
  assert.match(rule(`${C} .tool-out.out-tailed .out-foot.out-midrow::after`), /content: '';\n  flex: 1;\n  margin-left: -6px;\n  border-top: 1px solid var\(--at-hairline\);/);
  assert.match(rule(`${C} .tool-out.out-tailed .out-foot.out-midrow > .out-open`), /order: 1;/);
  assert.match(rule(`${C} .tool-out .out-less-top`), /float: right;\n  margin: -3px -6px -8px 6px;/);
  assert.match(rule(`${C} .tool-out:is(.out-tailed, .out-unfolded) .out-wrap > pre`), /max-height: none;\n  overflow: visible;/, 'it grows, not scrolling in itself');
  assert.ok(!/:has\(/.test(css), 'no :has in the log');
  const selectors = [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{/g)].map((m) => m[1].trim());
  assert.ok(selectors.length > 0 && selectors.every((x) => x.startsWith(`${C} `)), 'every rule is for Claude Code and OpenCode pages, which draw the pressed fold');
  assert.ok(!css.includes('data-agent="Claude Code"'), 'an OpenCode page draws a pressed fold as a Claude Code page does');
  assert.ok(pageFiles.SCRIPTS.some((e) => e[1] === 'claude-out-tail.js') && at('claude-out-tail.js') > at('claude-out-lines.js'));
  assert.ok(at('claude-out-tail.css') > at('claude-out-lines.css') && at('claude-out-tail.css') > at('chat.css'));
});

/* ---------- a stand-in DOM, enough for show ---------- */

function standIn() {
  class Text {
    constructor(v) { Object.assign(this, { nodeType: 3, nodeValue: String(v), parentNode: null }); }
    get textContent() { return this.nodeValue; }
    replaceWith(x) { const p = this.parentNode; if (x.parentNode) x.remove(); x.parentNode = p; p.childNodes.splice(p.childNodes.indexOf(this), 1, x); this.parentNode = null; }
    remove() { const p = this.parentNode; if (!p) return; p.childNodes.splice(p.childNodes.indexOf(this), 1); this.parentNode = null; }
  }
  /* A comment, which claude-out-lines.js dock leaves where the count was. */
  class Comment extends Text {
    constructor() { super(''); this.nodeType = 8; }
  }
  class El {
    constructor(tag) {
      Object.assign(this, { nodeType: 1, tagName: tag.toUpperCase(), childNodes: [], attrs: {}, parentNode: null, vars: {}, hidden: false, dataset: {}, listeners: {}, clientWidth: 513 });
      const names = new Set();
      this.classList = { add: (...c) => c.forEach((x) => names.add(x)), remove: (...c) => c.forEach((x) => names.delete(x)), has: (x) => names.has(x), contains: (x) => names.has(x), toggle: (x, on) => (on ? names.add(x) : names.delete(x)) };
      Object.defineProperty(this, 'className', { get: () => [...names].join(' '), set: (v) => { names.clear(); String(v).split(' ').filter(Boolean).forEach((x) => names.add(x)); } });
      this.style = { setProperty: (k, v) => { this.vars[k] = v; } };
    }
    get ownerDocument() { return doc; }
    get children() { return this.childNodes.filter((n) => n.nodeType === 1); }
    get parentElement() { return this.parentNode; }
    get textContent() { return this.childNodes.map((n) => n.textContent).join(''); }
    set textContent(v) { this.childNodes = []; this.append(new Text(v)); }
    append(...xs) { for (const x of xs) { if (x.parentNode) x.remove(); x.parentNode = this; this.childNodes.push(x); } }
    prepend(x) { if (x.parentNode) x.remove(); x.parentNode = this; this.childNodes.unshift(x); }
    replaceChildren(...xs) { for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; this.append(...xs); }
    after(x) { const p = this.parentNode; if (x.parentNode) x.remove(); x.parentNode = p; p.childNodes.splice(p.childNodes.indexOf(this) + 1, 0, x); }
    before(x) { const p = this.parentNode; if (x.parentNode) x.remove(); x.parentNode = p; p.childNodes.splice(p.childNodes.indexOf(this), 0, x); }
    remove() { const p = this.parentNode; if (!p) return; p.childNodes.splice(p.childNodes.indexOf(this), 1); this.parentNode = null; }
    addEventListener(k, f) { (this.listeners[k] = this.listeners[k] || []).push(f); }
    click(e = { detail: 1 }) { for (const f of this.listeners.click || []) f({ detail: e.detail, stopPropagation() {} }); }
    focus() {}
    querySelector(sel) { return sel === ':scope > .out-fold' ? this.children.find((c) => c.classList.has('out-fold')) || null : null; }
  }
  const doc = {
    createElement: (tag) => new El(tag),
    createTextNode: (v) => new Text(v),
    createComment: () => new Comment(),
    defaultView: { getComputedStyle: () => ({ fontSize: '11.05px' }) },
  };
  doc.entry = () => {
    const box = new El('div');
    const wrap = new El('div');
    const pre = new El('pre');
    const foot = new El('div');
    foot.className = 'out-foot';
    const more = new El('button');
    const open = new El('button');
    foot.append(more, open);
    wrap.append(pre, foot);
    box.append(wrap);
    return { outBox: box, outPre: pre, outMore: more, outOpen: open, foot, wrap };
  };
  return doc;
}
