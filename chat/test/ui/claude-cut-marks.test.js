// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The characters a changed line changed, on a call row that cuts the line short, as the Claude Code panel's new look
 * marks them (media/claude-card-diff.js changedIn and marksOf, media/claude-line-cut.js cutTo, the fold's painter in
 * media/claude-diff-fold.js painterOf): a line cut short keeps in its `follows` what its end lost, up to FOLLOWS
 * characters and as many more as it is longer than the line across from it; two lines are alike enough when they keep
 * half of what they say with those, or half of what each of them shows. So a line that gained a long comment is marked
 * on a narrow row, which shows little of the comment, and not on a wide one, which shows more of it, nor whole.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const CD = require('../../media/claude-card-diff.js');
const L = require('../../media/claude-line-cut.js');
const F = require('../../media/claude-diff-fold.js');

const OLD = 'TOTAL = sum(item.price * item.count for item in basket_list)';
const NEW = `${OLD}  # ${'a'.repeat(240)}`;
const rows = () => [{ k: '-', t: OLD, o: 1 }, { k: '+', t: NEW, n: 1 }, { k: ' ', t: 'COUNT = 1', o: 2, n: 2 }];
/* The rows as a call row whose rows hold `per` characters draws them. */
const drawnAt = (per) => L.cut(L.capped(rows()).rows, { per }).rows;

test('a line cut short keeps what its end lost, as far as the panel tells a changed line by', () => {
  const [del, add] = drawnAt(24);
  assert.equal(add.t, NEW.slice(0, 72));
  assert.deepEqual(add.cut, [0, NEW.length - 72, 'changed']);
  assert.equal(add.follows, NEW.slice(72), 'all of what it lost: 200 characters and as many as it is longer');
  assert.equal(del.t, OLD, 'the line across, which is not cut, as it is');
  assert.equal('follows' in del, false);
  const long = [{ k: '-', t: `a = 1 ${'b'.repeat(900)}` }, { k: '+', t: `a = 2 ${'c'.repeat(1000)}` }];
  const [d, a] = L.capped(long).rows;
  assert.equal(d.t.length, L.LIMIT);
  assert.equal(d.follows, 'b'.repeat(200), 'FOLLOWS characters of what it lost');
  assert.equal(a.follows, 'c'.repeat(300), 'and as many more as it is longer than the line across');
  const same = [{ k: '-', t: `x ${'c'.repeat(700)}` }, { k: '+', t: `y ${'c'.repeat(700)}` }];
  assert.equal(L.capped(same).rows.some((r) => 'follows' in r), false, 'a line cut where the two end alike keeps none');
});

test('the line that gained a long comment is marked on a narrow row and not on a wide one, nor whole', () => {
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

test('the fold gives its painter the marks of the lines as shown where one is cut short, and none where none is', () => {
  const all = rows();
  const calls = [];
  const paint = (i, text, tokens, marked) => calls.push([i, text, tokens, marked]);
  paint.marksOf = (shown, index) => { calls.push(['marks', shown.length, index]); return new Map([[1, [[60, 72]]]]); };
  const shown = drawnAt(24);
  F.painterOf({ index: [0, 1, 2], change: { rows: shown } }, () => paint, all)()(1, 'x');
  assert.deepEqual(calls, [['marks', 3, [0, 1, 2]], [1, 'x', undefined, [[60, 72]]]]);
  calls.length = 0;
  F.painterOf({ index: [0, 1, 2], change: { rows: all } }, () => paint, all)()(1, 'y');
  assert.deepEqual(calls, [[1, 'y', undefined, undefined]], 'no line cut: the painter marks the whole change as before');
});

test('a painter marks a row with the characters it is given, else with its own', () => {
  const seen = [];
  const span = { replaceChildren: (...kids) => seen.push(kids.map((k) => (k.tag ? `<${k.tag}>${k.text}` : k.text)).join('')) };
  const doc = { createTextNode: (text) => ({ text }), createElement: (tag) => ({ tag, className: '', setAttribute() {}, set textContent(v) { this.text = v; } }) };
  CD.painter(null, 'a.py', doc)([{ k: '-', t: 'x = 1' }, { k: '+', t: 'x = 2' }])(1, span);
  CD.painter(null, 'a.py', doc)([{ k: '-', t: 'x = 1' }, { k: '+', t: 'x = 2' }])(1, span, undefined, [[0, 1]]);
  CD.painter(null, 'a.py', doc)([{ k: '-', t: 'x = 1' }, { k: '+', t: 'x = 2' }])(1, span, undefined, []);
  assert.deepEqual(seen, ['x = <ins>2', '<ins>x = 2'], 'its own marks, then those given; none given marks nothing and leaves the span');
});
