// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude Code page follows the panel's current design for highlighting changed characters on tool-call rows
 * (media/claude-card-diff.js changedIn and marksOf, media/claude-line-cut.js cutTo, and the fold's painter in
 * media/claude-diff-fold.js painterOf): when a line is cut to fit the row, `follows` holds up to FOLLOWS characters
 * from the omitted text plus one more for each character by which the line exceeds the other line's length;
 * highlighting requires a match across at least half of each line's text including `follows`, or at least half of each
 * line's visible text. A line with a long added comment gets character-level marks on a narrow row where little of the
 * comment is visible; the marks are absent on a wider row that shows more of the comment and when the full line is
 * shown.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const CD = require('../../media/claude-card-diff.js');
const L = require('../../media/claude-line-cut.js');
const F = require('../../media/claude-diff-fold.js');

const OLD = 'TOTAL = sum(item.price * item.count for item in basket_list)';
const NEW = `${OLD}  # ${'a'.repeat(240)}`;
const rows = () => [{ k: '-', t: OLD, o: 1 }, { k: '+', t: NEW, n: 1 }, { k: ' ', t: 'COUNT = 1', o: 2, n: 2 }];
/* The rows as drawn on a call row that fits `per` characters on a line. */
const drawnAt = (per) => L.cut(L.capped(rows()).rows, { per }).rows;

test('a line cut short keeps the text cut from its end, as much as the panel uses to tell a changed line', () => {
  const [del, add] = drawnAt(24);
  assert.equal(add.t, NEW.slice(0, 72));
  assert.deepEqual(add.cut, [0, NEW.length - 72, 'changed']);
  assert.equal(add.follows, NEW.slice(72), 'all of the cut text, within 200 characters plus its extra length over the paired line');
  assert.equal(del.t, OLD, 'the paired line is not cut');
  assert.equal('follows' in del, false);
  const long = [{ k: '-', t: `a = 1 ${'b'.repeat(900)}` }, { k: '+', t: `a = 2 ${'c'.repeat(1000)}` }];
  const [d, a] = L.capped(long).rows;
  assert.equal(d.t.length, L.LIMIT);
  assert.equal(d.follows, 'b'.repeat(200), 'FOLLOWS characters of what it lost');
  assert.equal(a.follows, 'c'.repeat(300), 'and as many more as it is longer than the paired line');
  const same = [{ k: '-', t: `x ${'c'.repeat(700)}` }, { k: '+', t: `y ${'c'.repeat(700)}` }];
  assert.equal(L.capped(same).rows.some((r) => 'follows' in r), false, 'a line cut where the two end alike keeps none');
});

test('the line that gained a long comment is marked on a narrow row, but not on a wide row or shown whole', () => {
  const marked = (per) => {
    const shown = drawnAt(per);
    const m = CD.changePainter(null, { path: 'marks/total.py' }, null)(rows()).marksOf(shown, shown.map((_, i) => i));
    return (m.get(1) || []).map(([a, b]) => NEW.slice(a, b));
  };
  assert.deepEqual(marked(24), [`  # ${'a'.repeat(8)}`], 'the comment as far as it is shown');
  assert.deepEqual(marked(43), [`  # ${'a'.repeat(65)}`]);
  assert.deepEqual(marked(58), [], 'more of the comment shown: not alike enough');
  assert.deepEqual(CD.marksOf(rows()).get(1), undefined, 'the whole line: not alike enough');
});

test('the ranges of a line cut off at its start are given in its whole text', () => {
  const head = 'w '.repeat(60);
  const pair = [{ k: '-', t: `${head}one` }, { k: '+', t: `${head}two` }];
  const shown = L.cut(pair, { per: 21 }).rows;
  assert.ok(shown[1].cut[0] > 0, 'cut off at its start');
  const m = CD.marksOf(pair, (i) => shown[i]);
  assert.deepEqual(m.get(1).map(([a, b]) => pair[1].t.slice(a, b)), ['two']);
  assert.deepEqual(m.get(0).map(([a, b]) => pair[0].t.slice(a, b)), ['one']);
});

test('the fold gives its painter the marks of the lines as shown when a line is cut short, and no marks when none is', () => {
  const all = rows();
  const calls = [];
  const paint = (i, text, tokens, marked) => calls.push([i, text, tokens, marked]);
  paint.marksOf = (shown, index) => { calls.push(['marks', shown.length, index]); return new Map([[1, [[60, 72]]]]); };
  const shown = drawnAt(24);
  F.painterOf({ index: [0, 1, 2], change: { rows: shown } }, () => paint, all)()(1, 'x');
  assert.deepEqual(calls, [['marks', 3, [0, 1, 2]], [1, 'x', undefined, [[60, 72]]]]);
  calls.length = 0;
  F.painterOf({ index: [0, 1, 2], change: { rows: all } }, () => paint, all)()(1, 'y');
  assert.deepEqual(calls, [[1, 'y', undefined, undefined]], 'no line cut: the painter marks the whole change itself');
});

test('a painter marks a row with the characters it is given, else with its own', () => {
  const seen = [];
  const span = { replaceChildren: (...kids) => seen.push(kids.map((k) => (k.tag ? `<${k.tag}>${k.text}` : k.text)).join('')) };
  const doc = { createTextNode: (text) => ({ text }), createElement: (tag) => ({ tag, className: '', setAttribute() {}, set textContent(v) { this.text = v; } }) };
  CD.painter(null, 'a.py', doc)([{ k: '-', t: 'x = 1' }, { k: '+', t: 'x = 2' }])(1, span);
  CD.painter(null, 'a.py', doc)([{ k: '-', t: 'x = 1' }, { k: '+', t: 'x = 2' }])(1, span, undefined, [[0, 1]]);
  CD.painter(null, 'a.py', doc)([{ k: '-', t: 'x = 1' }, { k: '+', t: 'x = 2' }])(1, span, undefined, []);
  assert.deepEqual(seen, ['x = <ins>2', '<ins>x = 2'], 'its own marks, then the ones passed in; an empty list marks nothing and leaves the span alone');
});
