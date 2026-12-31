// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the thinking rows a Claude Code or OpenCode page draws after a Ctrl+O, kept for each conversation as the
 * Claude Code panel's new look keeps them (useOpenThoughts). A row drawn later, while it comes in or when the page
 * draws the conversation again, is open or folded as the last Ctrl+O left every row, even when there was no row for it
 * to set. A row the user opened or folded since stays as they left it. Once they open the last row while its turn runs,
 * the rows after it come open too, until they fold it again or press the key. Rows on a Codex page do not follow
 * Ctrl+O.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');
const chatText = require('./page-text');

const PAGE = chatText.script();
const row = (id, at = 1) => ({ id, at });

test('a row is folded until Ctrl+O opens the rows; one drawn after a Ctrl+O is open or folded as the key left the rows', () => {
  let s = P.thoughtsShown();
  assert.equal(P.thoughtShownOpen(s, row('i3')), false, 'folded, as the panel draws a thought at first');
  s = P.thoughtsAfterKey(s, [false, true]);
  assert.equal(s.all, true, 'one row folded: every row opens');
  assert.equal(P.thoughtShownOpen(s, row('i9', 50)), true, 'a row drawn after it comes open');
  s = P.thoughtsAfterKey(s, [true, true, true]);
  assert.equal(s.all, false, 'all open: every row folds');
  assert.equal(P.thoughtShownOpen(s, row('i11', 60)), false, 'and one drawn after it comes folded');
  /* With no row on the page, the key still sets how the next rows are drawn, as the panel flips its state. */
  let none = P.thoughtsAfterKey(P.thoughtsShown(), []);
  assert.equal(P.thoughtShownOpen(none, row('i2')), true, 'no row: the next comes open');
  none = P.thoughtsAfterKey(none, []);
  assert.equal(P.thoughtShownOpen(none, row('i2')), false, 'pressed again with no row: folded');
});

test('a row the user opened or folded keeps how they left it, until the next Ctrl+O; a later row still follows the key', () => {
  let s = P.thoughtsAfterKey(P.thoughtsShown(), [false]);
  s = P.thoughtsAfterClick(s, row('i3', 10), false, { last: false, live: false, rows: [row('i3', 10), row('i6', 20)] });
  assert.equal(P.thoughtShownOpen(s, row('i3', 10)), false, 'the row folded by the user stays folded, drawn again too');
  assert.equal(P.thoughtShownOpen(s, row('i6', 20)), true, 'another row is as the key left it');
  assert.equal(P.thoughtShownOpen(s, row('i9', 30)), true, 'and so is one drawn later');
  assert.equal(P.thoughtShownOpen(s, row('i3', 99)), true, 'a row of another item that took the same id after a rewind is not the one the user folded');
  s = P.thoughtsAfterKey(s, [false, true]);
  assert.equal(P.thoughtShownOpen(s, row('i3', 10)), true, 'Ctrl+O sets that row with the others');
  assert.equal(s.byKey.size, 0, 'and forgets what the user did to the rows');
});

test('opening the last row while its turn runs has the rows after it come open, until the user folds the last row again or presses Ctrl+O', () => {
  const rows = [row('i3', 10), row('i6', 20)];
  let s = P.thoughtsShown();
  s = P.thoughtsAfterClick(s, row('i6', 20), true, { last: true, live: true, rows });
  assert.equal(s.readsAlong, true, 'the last row opened while the model is at it');
  assert.equal(P.thoughtShownOpen(s, row('i3', 10)), false, 'a row before it keeps how it was shown');
  assert.equal(P.thoughtShownOpen(s, row('i9', 30)), true, 'one that comes after it is open');
  s = P.thoughtsAfterClick(s, row('i9', 30), true, { last: true, live: false, rows: [...rows, row('i9', 30)] });
  assert.equal(s.readsAlong, true, 'opened again once the turn is over, the rows go on reading along');
  s = P.thoughtsAfterClick(s, row('i9', 30), false, { last: true, live: false, rows: [...rows, row('i9', 30)] });
  assert.equal(s.readsAlong, false, 'folding the last row ends it');
  assert.equal(P.thoughtShownOpen(s, row('i9', 30)), false);
  assert.equal(P.thoughtShownOpen(s, row('i6', 20)), true, 'the rows drawn open meanwhile stay open');
  assert.equal(P.thoughtShownOpen(s, row('i12', 40)), false, 'and the next row is folded');
  let t = P.thoughtsAfterClick(P.thoughtsShown(), row('i6', 20), true, { last: true, live: false, rows });
  assert.equal(t.readsAlong, false, 'the last row opened once its turn is over: the rows after it are not opened');
  t = P.thoughtsAfterClick(P.thoughtsShown(), row('i3', 10), true, { last: false, live: true, rows });
  assert.equal(t.readsAlong, false, 'nor for a row that is not the last');
  const u = P.thoughtsAfterKey(P.thoughtsAfterClick(P.thoughtsShown(), row('i6', 20), true, { last: true, live: true, rows }), [false, true]);
  assert.equal(u.readsAlong, false, 'Ctrl+O ends it');
});

test('earlier turns loaded above the rows move the ids of the rows the user set, as the bookmarks', () => {
  let s = P.thoughtsAfterClick(P.thoughtsShown(), row('i3', 10), true, { last: false, live: false, rows: [row('i3', 10)] });
  s = P.thoughtsShifted(s, 5);
  assert.equal(P.thoughtShownOpen(s, row('i8', 10)), true);
  assert.equal(P.thoughtShownOpen(s, row('i3', 10)), false);
  assert.equal(P.thoughtsShifted(s, 0), s, 'no shift, nothing to move');
});

/* The page's part that keeps the rows' state, cut out of chat.js and run on stand-ins for the log and its rows: each
   row a details element whose `open` the page or the user sets and whose toggle event comes after, as in the browser. */
function pagePart() {
  const from = PAGE.indexOf('  let thoughtsSeen = P.thoughtsShown();');
  const end = PAGE.indexOf('\n  }\n', PAGE.indexOf('  function keyThoughts(rows) {', from)) + 4;
  assert.ok(from > 0 && end > from, 'chat.js has the part that keeps the thinking rows\' state');
  const rows = [];
  const due = new Set();
  const details = (id) => {
    let open = false;
    const on = [];
    const d = { dataset: { id }, addEventListener: (type, fn) => { if (type === 'toggle') on.push(fn); }, fire: () => on.forEach((fn) => fn()) };
    Object.defineProperty(d, 'open', { get: () => open, set: (v) => { if (!!v !== open) due.add(d); open = !!v; } });
    return d;
  };
  const nodes = new Map();
  const ordered = [];
  const log = { querySelectorAll: () => rows.slice() };
  const make = new Function('P', 'log', 'nodes', 'ordered', `let head = null;\n${PAGE.slice(from, end)}\nreturn { followThoughts, keyThoughts, setHead: (h) => { head = h; }, seen: () => thoughtsSeen };`);
  const part = make(P, log, nodes, ordered);
  /* The browser's toggle events, which come after the page's script. */
  const flush = () => { const all = [...due]; due.clear(); all.forEach((d) => d.fire()); };
  /* A row of item `item` as the page draws one: made (create), then given its item (fill). */
  const draw = (item) => {
    const entry = { item: null, el: details(item.id) };
    part.followThoughts(entry, item);
    entry.item = item;
    nodes.set(item.id, entry);
    ordered.push(entry);
    rows.push(entry.el);
    return entry;
  };
  const click = (entry) => { entry.el.open = !entry.el.open; flush(); };
  return { part, draw, click, flush, rows, ordered, nodes };
}

test('the page draws a row open or folded as Ctrl+O left the rows, before and after one was drawn, and keeps the rows the user set', () => {
  const p = pagePart();
  const a = p.draw({ id: 'i2', kind: 'reasoning', text: 'First.', at: 10 });
  p.flush();
  assert.equal(a.el.open, false, 'folded at first');
  p.part.keyThoughts(p.rows);
  p.flush();
  assert.equal(a.el.open, true, 'Ctrl+O opens it');
  const b = p.draw({ id: 'i4', kind: 'reasoning', text: 'Second.', at: 20 });
  p.flush();
  assert.equal(b.el.open, true, 'a row drawn after the key comes open');
  p.click(a);
  assert.equal(p.part.seen().byKey.get('i2').open, false, 'a row the user folded is kept folded');
  const c = p.draw({ id: 'i6', kind: 'reasoning', text: 'Third.', at: 30 });
  p.flush();
  assert.equal(c.el.open, true, 'the next row still follows the key');
  assert.equal(a.el.open, false, 'and the folded one stays so');
  p.part.keyThoughts(p.rows);
  p.flush();
  assert.deepEqual(p.rows.map((r) => r.open), [true, true, true], 'one row folded: Ctrl+O opens all three');
  p.part.keyThoughts(p.rows);
  p.flush();
  assert.deepEqual(p.rows.map((r) => r.open), [false, false, false], 'again: all fold');
  const d = p.draw({ id: 'i8', kind: 'reasoning', text: 'Fourth.', at: 40 });
  p.flush();
  assert.equal(d.el.open, false, 'and the row after that comes folded');
  assert.equal(p.part.seen().byKey.size, 0, 'the page\'s own changes are not taken for the user\'s');
});

test('the page has the rows after the last one come open once the user opens it while its turn runs', () => {
  const p = pagePart();
  p.ordered.push({ item: { id: 'i1', kind: 'user' } });
  p.part.setHead({ status: 'running' });
  const a = p.draw({ id: 'i2', kind: 'reasoning', text: 'Looking.', at: 10 });
  p.flush();
  p.click(a);
  assert.equal(p.part.seen().readsAlong, true);
  const b = p.draw({ id: 'i4', kind: 'reasoning', text: 'Still looking.', at: 20 });
  p.flush();
  assert.equal(b.el.open, true, 'the row after it comes open');
  p.part.setHead({ status: 'idle' });
  p.ordered.push({ item: { id: 'i5', kind: 'user' } });
  p.click(a);
  assert.equal(p.part.seen().readsAlong, true, 'folding a row before the last does not end it');
  p.click(b);
  assert.equal(p.part.seen().readsAlong, false, 'folding the last row does');
});

test('on a Claude Code or OpenCode page each thinking row is drawn from the state, Ctrl+O sets it, and earlier turns move it; a Codex page keeps its own rows', () => {
  assert.match(PAGE, /entry\.el\.append\(summary, entry\.body\);\n\s*if \(LOOK === 'panel'\) followThoughts\(entry, item\);\n\s*break;/,
    'a reasoning row of a page other than Codex\'s is drawn from the state as it is made, replayed or live');
  assert.match(PAGE, /if \(P\.thoughtsKey\(e, document\.activeElement, thoughtsAnywhere\)\) \{\n\s*const rows = \[\.\.\.log\.querySelectorAll\(THOUGHT_ROWS\)\];\n\s*if \(thoughtsAnywhere\) \{ e\.preventDefault\(\); keyThoughts\(rows\); return; \}\n\s*if \(rows\.length\) \{ e\.preventDefault\(\); const open = P\.thoughtsOpen\(rows\.map\(\(r\) => r\.open\)\); for \(const r of rows\) r\.open = open; \}\n\s*return;/,
    'Ctrl+O sets the state on a Claude Code or OpenCode page; a Codex page opens or folds the rows it has');
  assert.match(PAGE, /if \(shift\) thoughtsSeen = P\.thoughtsShifted\(thoughtsSeen, shift\);\n\s*if \(moves\) thoughtsSeen = P\.thoughtsMoved\(thoughtsSeen, moves\);\n\s*else if \(drop\) thoughtsSeen = P\.thoughtsDropped\(thoughtsSeen, drop\);\n[\s\S]{0,1600}nodes\.clear\(\);/, 'earlier turns move the rows the user set, and turns that went take theirs, before the rows are made again');
  assert.equal((PAGE.match(/thoughtsSeen = P\.thoughtsShown\(\)/g) || []).length, 1, 'the state is made once for the page, not each time the page draws the conversation again');
  assert.ok(!/function liveThought[\s\S]{0,900}thoughtsSeen/.test(PAGE), 'a Codex page\'s rows open while they stream and fold after');
});
