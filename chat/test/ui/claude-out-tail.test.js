// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A long output of a command that does not only list what it found, on a Claude Code page, as the Claude Code panel's
 * new look folds it (media/claude-out-tail.js and .css, the wiring in media/chat.js): its first 3 lines, a row with
 * "N more lines", a line across and Open in editor, then its last 5 lines, the last of them wrapping; no fold for an
 * output of 11 lines or fewer; the button showing 40, 120, 280... rows of the middle in all, with Show less at the top
 * right and beside the count; a listing command's output folds as before.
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
const C = 'body[data-agent="Claude Code"]';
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

test('folded, the last line wraps unless the last two are laid out in columns', () => {
  const f = T.foldOf(rows(30, 200));
  assert.equal(T.wrapsFromOf(f.lines), 29);
  const table = [...rows(28, 10).trimEnd().split('\n'), 'name  size', 'a.txt  12'];
  assert.equal(T.wrapsFromOf(table), table.length, 'a table\'s last rows keep a row each');
});

test('the box shows the head, the row and the tail, and shows more of the middle when its button is pressed', () => {
  const doc = standIn();
  const entry = doc.entry();
  let drawn = 0;
  const redraw = () => { drawn++; T.show(entry, rows(70, 40), 'python3 rows.py 70 40', redraw); };
  assert.equal(T.show(entry, rows(70, 40), 'python3 rows.py 70 40', redraw), true);
  const lines = (pre) => pre.children.filter((c) => /out-line/.test(c.className)).map((c) => [c.textContent.slice(0, 5), c.className]);
  assert.deepEqual(lines(entry.outPre), [['row01', 'out-line'], ['row02', 'out-line'], ['row03', 'out-line']]);
  const tail = entry.outTailParts.tail;
  assert.deepEqual(lines(tail), [['row66', 'out-line'], ['row67', 'out-line'], ['row68', 'out-line'], ['row69', 'out-line'], ['row70', 'out-line out-wraps out-clamp']]);
  assert.deepEqual([entry.outMore.textContent, entry.outMore.hidden, entry.outOpen.hidden, tail.hidden], ['62 more lines', false, false, false]);
  assert.deepEqual([entry.foot.classList.has('out-fold'), entry.outPre.classList.has('out-head'), entry.outBox.classList.has('out-tailed')], [true, true, true]);
  assert.deepEqual(entry.wrap.childNodes.map((n) => n.className), ['out-head', 'out-foot out-fold out-folded', 'out-tail'], 'the row between the head\'s box and the tail\'s');
  assert.equal(T.press(entry), true);
  redraw();
  assert.deepEqual(lines(entry.outPre).map((l) => l[0]).slice(-2), ['row42', 'row43'], 'the head and 40 lines of the middle');
  assert.ok(lines(entry.outPre).every((l) => /out-wraps/.test(l[1])), 'every line wrapping');
  assert.deepEqual([entry.outMore.textContent, entry.outTailParts.beside.hidden, entry.outTailParts.top.parentNode === entry.outPre], ['22 more lines', false, true]);
  assert.equal(entry.outPre.childNodes[0], entry.outTailParts.top, 'Show less first in the box, at its top right');
  T.press(entry);
  redraw();
  assert.deepEqual([entry.outMore.hidden, entry.foot.classList.has('out-fold'), tail.hidden, entry.outTailParts.beside.hidden], [true, false, true, false], 'all of it: Show less and Open in editor under the lines');
  assert.equal(lines(entry.outPre).length, 70);
  entry.outTailParts.beside.click({ detail: 1 });
  assert.equal(entry.outPresses, 0, 'Show less folds it again');
  assert.equal(lines(entry.outPre).length, 3);
  const before = drawn;
  T.show(entry, rows(70, 40), 'python3 rows.py 70 40', redraw);
  assert.equal(entry.outPre.childNodes.length, 3, 'shown again unchanged, it is not drawn again');
  assert.equal(drawn, before);
});

test('an output that does not fold is left to the page, and the box is put back as it was', () => {
  const doc = standIn();
  const entry = doc.entry();
  T.show(entry, rows(30, 40), 'python3 x.py', () => {});
  assert.equal(T.show(entry, rows(9, 40), 'python3 x.py', () => {}), false);
  assert.deepEqual([entry.outTailParts.tail.hidden, entry.foot.classList.has('out-fold'), entry.outPre.classList.has('out-head'), entry.outBox.classList.has('out-tailed')], [true, false, false, false]);
  entry.outAll = true;
  assert.equal(T.footOf(entry, () => {}), true, 'once its Show more was pressed');
  assert.deepEqual([entry.outMore.hidden, entry.outTailParts.beside.hidden, entry.outOpen.hidden], [true, false, false], 'Show less and Open in editor under it');
  assert.equal(entry.outBox.classList.has('out-unfolded'), true, 'and it grows with the whole output');
});

test('the page folds a command that does not only list this way on a Claude Code page, and the button presses it', () => {
  const page = fs.readFileSync(path.join(MEDIA, 'chat.js'), 'utf8');
  assert.ok(page.includes("const TF = OL && AGENT === 'Claude Code' && window.ClaudeOutTail ? window.ClaudeOutTail : null;"));
  assert.ok(page.includes('const tailed = TF && !OL.listsOnly(command);'));
  assert.ok(page.includes('if (tailed && TF.show(entry, result, command, again)) return;'));
  assert.ok(page.includes('const fold = shell && !entry.outAll && !live && !tailed ? P.headFold(result) : null;'), 'a listing command, and any command on another page, folds as before');
  assert.ok(page.includes('if (!(window.ClaudeOutTail && window.ClaudeOutTail.press(entry))) entry.outAll = true;'));
  assert.equal(OL.listsOnly('cat a.py'), true);
  assert.equal(OL.listsOnly('python3 rows.py 30 200'), false);
});

test('the row looks as the panel\'s: 1px above, 2px below, a hairline across, Open in editor at the right', () => {
  const css = fs.readFileSync(path.join(MEDIA, 'claude-out-tail.css'), 'utf8');
  const rule = (sel) => { const i = css.indexOf(`${sel} {`); assert.ok(i >= 0, sel); return css.slice(i, css.indexOf('}', i)); };
  assert.match(rule(`${C} .tool-out.out-tailed .out-foot.out-fold`), /align-items: center;\n  margin: 1px 0 2px;/);
  assert.match(rule(`${C} .tool-out.out-tailed .out-foot.out-fold::after`), /content: '';\n  flex: 1;\n  margin-left: -6px;\n  border-top: 1px solid var\(--at-hairline\);/);
  assert.match(rule(`${C} .tool-out.out-tailed .out-foot.out-fold > .out-open`), /order: 1;/);
  assert.match(rule(`${C} .tool-out .out-less-top`), /float: right;\n  margin: -3px -6px -8px 6px;/);
  assert.match(rule(`${C} .tool-out:is(.out-tailed, .out-unfolded) .out-wrap > pre`), /max-height: none;\n  overflow: visible;/, 'it grows, not scrolling in itself');
  assert.ok(!/:has\(/.test(css), 'no :has in the log');
  assert.ok(pageFiles.SCRIPTS.some((e) => e[1] === 'claude-out-tail.js') && at('claude-out-tail.js') > at('claude-out-lines.js'));
  assert.ok(at('claude-out-tail.css') > at('claude-out-lines.css') && at('claude-out-tail.css') > at('chat.css'));
});

/* ---------- a stand-in DOM, enough for show ---------- */

function standIn() {
  class Text {
    constructor(v) { Object.assign(this, { nodeType: 3, nodeValue: String(v), parentNode: null }); }
    get textContent() { return this.nodeValue; }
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
    remove() { const p = this.parentNode; if (!p) return; p.childNodes.splice(p.childNodes.indexOf(this), 1); this.parentNode = null; }
    addEventListener(k, f) { (this.listeners[k] = this.listeners[k] || []).push(f); }
    click(e = { detail: 1 }) { for (const f of this.listeners.click || []) f({ detail: e.detail, stopPropagation() {} }); }
    focus() {}
  }
  const doc = {
    createElement: (tag) => new El(tag),
    createTextNode: (v) => new Text(v),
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
