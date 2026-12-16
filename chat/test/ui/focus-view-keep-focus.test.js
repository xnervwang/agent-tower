// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the keyboard's focus on Focus view's rows while they move (media/focus-view.js rows, place): once a turn's
 * last reply comes, the reply that opened the turn is folded too and the turn's row goes in front of it, and an open
 * turn's Collapse row goes after the turn's new last row. A row taken out and put back loses the focus in a browser, so
 * place() gives it back to the element that held it, without scrolling, while the window has the focus. A Collapse row
 * that folds its turn goes from the page; holding the focus, it hands it to the turn's row, as the Claude Code panel
 * focuses the folded row once Collapse is pressed. The page here drops the focus to the body when the element holding
 * it is taken out, as a browser does. The ids are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const FV = require('../../media/focus-view.js');
const { fakeEl, fakeDocument, fire } = require('./codex-fake-page');

/* A page with a log of made-up rows (`items`, in order) and Focus view's rows for them: `doc.at` is the element holding
   the focus and `doc.windowFocused` whether the window has it; every element records the options it was focused with
   (`focused`). `place(before, last)` places turn t1's row as the page's focusLines() would give it. */
function page(items) {
  const doc = fakeDocument();
  doc.at = doc.body;
  doc.windowFocused = true;
  Object.defineProperty(doc, 'activeElement', { get() { return doc.at; } });
  doc.hasFocus = () => doc.windowFocused;
  const make = (tag) => {
    const e = fakeEl(tag);
    const remove = e.remove;
    e.remove = function () { if (doc.at && this.contains(doc.at)) doc.at = doc.body; remove.call(this); };
    e.focused = [];
    e.focus = function (opts) { this.focused.push(opts); doc.at = this; };
    return e;
  };
  doc.createElement = make;
  const log = make('div');
  doc.body.append(log);
  const rows = {};
  const add = (it) => { rows[it.id] = { el: make('div'), item: it }; rows[it.id].el.dataset.id = it.id; log.append(rows[it.id].el); };
  for (const it of items) add(it);
  const open = new Set();
  const posted = [];
  let placed = null;
  /* A click or Enter on the turn's row or its Collapse row opens or folds the turn and places the rows again, as the
     page's toggle draws them again. */
  const toggle = (turn) => {
    if (open.has(turn)) open.delete(turn); else open.add(turn);
    if (placed) place(...placed);
  };
  const lines = FV.rows({ doc, entry: (id) => rows[id] || null, isOpen: (turn) => open.has(turn), toggle, post: (m) => posted.push(m) });
  const ids = () => items.filter((it) => it.kind === 'tool' && rows[it.id]).map((it) => it.id);
  function place(before, last) {
    placed = [before, last];
    lines.place(new Map([['t1', { before, last, ids: ids() }]]));
  }
  const of = (re) => log.children.find((c) => re.test(c.className));
  /* The log's rows in order: an item's id, or Focus view's row by its part. */
  const nameOf = (c) => (c === doc.body ? 'body' : c.dataset.id || (/^focus-line /.test(c.className) ? 'line' : /^focus-bg /.test(c.className) ? 'bg' : /^focus-end /.test(c.className) ? 'end' : '?'));
  const order = () => log.children.map(nameOf);
  return {
    doc, rows, open, posted, lines, place, order, log,
    /* The element holding the focus, by the same names. */
    who: () => nameOf(doc.activeElement),
    add: (it) => { items.push(it); add(it); },
    line: () => of(/^focus-line /),
    bg: () => of(/^focus-bg /),
    btn: () => of(/^focus-bg /).children.find((c) => c.className === 'focus-bg-btn'),
    end: () => of(/^focus-end /),
  };
}
/* A turn that opens with a reply, then runs a command that can move to the background. */
const turn = () => [
  { id: 'u1', kind: 'user', turn: 't1', text: 'Run the tests.' },
  { id: 'r1', kind: 'text', turn: 't1', text: 'I will run the tests.' },
  { id: 'c1', kind: 'tool', turn: 't1', name: 'Bash', toolId: 'toolu_keep_1', state: 'running', movable: true, at: 1001 },
];

test("the turn's row keeps the focus, without scrolling, when the turn's last reply comes and the row moves in front of the reply that opened the turn", () => {
  const p = page(turn());
  p.place('c1', 'c1');
  assert.deepEqual(p.order(), ['u1', 'r1', 'line', 'bg', 'c1'], 'the row goes in front of the first row it hides');
  p.doc.at = p.line();
  p.add({ id: 'r2', kind: 'text', turn: 't1', text: 'The tests passed.' });
  p.lines.paintAll();
  p.place('r1', 'c1');
  assert.deepEqual(p.order(), ['u1', 'line', 'bg', 'r1', 'c1', 'r2'], 'the row now goes in front of the opening reply it hides');
  assert.equal(p.doc.activeElement, p.line(), 'the focus is on the row');
  assert.deepEqual(p.line().focused, [{ preventScroll: true }], 'given back once, without scrolling');
});

test("the focus a moved button hands to the turn's row stays on it once the turn's last reply comes", () => {
  const p = page(turn());
  p.place('c1', 'c1');
  p.doc.at = p.btn();
  p.btn().click();
  p.lines.answer(p.posted[0].toolId, 'moved');
  assert.deepEqual([p.bg().hidden, p.doc.activeElement], [true, p.line()], 'the button went and handed the focus to the row');
  p.rows.c1.item = { ...p.rows.c1.item, state: 'done', movable: undefined };
  p.add({ id: 'r2', kind: 'text', turn: 't1', text: 'The tests run in the background.' });
  p.place('r1', 'c1');
  assert.deepEqual([p.order(), p.doc.activeElement], [['u1', 'line', 'bg', 'r1', 'c1', 'r2'], p.line()]);
  assert.deepEqual(p.line().focused, [{ preventScroll: true }, { preventScroll: true }], 'handed on once, then given back once');
});

test('Run in background keeps the focus while its row moves', () => {
  const p = page(turn());
  p.place('c1', 'c1');
  p.doc.at = p.btn();
  p.place('r1', 'c1');
  assert.deepEqual([p.order(), p.doc.activeElement, p.btn().focused], [['u1', 'line', 'bg', 'r1', 'c1'], p.btn(), [{ preventScroll: true }]]);
});

test("an open turn's Collapse row keeps the focus when the turn's next call comes and the row goes after it", () => {
  const p = page(turn());
  p.open.add('t1');
  p.place('c1', 'c1');
  assert.deepEqual(p.order(), ['u1', 'r1', 'line', 'bg', 'c1', 'end']);
  p.doc.at = p.end();
  p.add({ id: 'c2', kind: 'tool', turn: 't1', name: 'Read', toolId: 'toolu_keep_2', state: 'running', at: 1002 });
  p.place('c1', 'c2');
  assert.deepEqual([p.order(), p.doc.activeElement, p.end().focused], [['u1', 'r1', 'line', 'bg', 'c1', 'c2', 'end'], p.end(), [{ preventScroll: true }]]);
});

test('the focus is left alone when the window does not have it, when it is elsewhere on the page, or when nothing moves', () => {
  const away = page(turn());
  away.place('c1', 'c1');
  away.doc.at = away.line();
  away.doc.windowFocused = false;
  away.place('r1', 'c1');
  assert.deepEqual([away.line().focused, away.doc.activeElement], [[], away.doc.body], "a window in the background does not take the editor's focus");

  const elsewhere = page(turn());
  elsewhere.place('c1', 'c1');
  const input = elsewhere.rows.u1.el;
  elsewhere.doc.at = input;
  elsewhere.place('r1', 'c1');
  assert.deepEqual([elsewhere.doc.activeElement, elsewhere.line().focused, input.focused], [input, [], []], 'focus outside the rows stays where it is');

  const still = page(turn());
  still.place('c1', 'c1');
  still.doc.at = still.line();
  still.lines.paintAll();
  still.place('c1', 'c1');
  assert.deepEqual([still.doc.activeElement, still.line().focused], [still.line(), []], 'a row in place is not moved, so not focused again');
});

test("Enter on an open turn's Collapse row folds the turn, and the focus the row held as it went moves to the turn's row, without scrolling", () => {
  const p = page(turn());
  p.place('c1', 'c1');
  p.doc.at = p.line();
  fire(p.line(), 'keydown', { key: 'Enter' });
  assert.deepEqual(p.order(), ['u1', 'r1', 'line', 'bg', 'c1', 'end'], 'Enter on the row opens the turn, ended by its Collapse row');
  assert.deepEqual([p.who(), p.line().focused], ['line', []], 'the row keeps the focus as the turn opens');
  const end = p.end();
  p.doc.at = end;
  const ev = fire(end, 'keydown', { key: 'Enter' });
  assert.equal(ev.prevented, true);
  assert.deepEqual(p.order(), ['u1', 'r1', 'line', 'bg', 'c1'], 'the Collapse row goes');
  assert.deepEqual([p.who(), p.line().focused], ['line', [{ preventScroll: true }]], 'the turn\'s row has the focus');

  const q = page(turn());
  q.open.add('t1');
  q.place('c1', 'c1');
  q.doc.at = q.end();
  q.end().click();
  assert.deepEqual([q.order(), q.who(), q.line().focused], [['u1', 'r1', 'line', 'bg', 'c1'], 'line', [{ preventScroll: true }]],
    'a click, which in a browser focuses the Collapse row first, hands the focus on as well');
});

test("a Collapse row that goes without holding the focus, or while the window does not have it, leaves the focus alone", () => {
  const p = page(turn());
  p.open.add('t1');
  p.place('c1', 'c1');
  const input = p.rows.u1.el;
  p.doc.at = input;
  p.end().click();
  assert.deepEqual([p.order(), p.who(), p.line().focused, input.focused], [['u1', 'r1', 'line', 'bg', 'c1'], 'u1', [], []], 'focus elsewhere stays where it is');

  const away = page(turn());
  away.open.add('t1');
  away.place('c1', 'c1');
  away.doc.at = away.end();
  away.doc.windowFocused = false;
  away.open.delete('t1');
  away.place('c1', 'c1');
  assert.deepEqual([away.order(), away.who(), away.line().focused], [['u1', 'r1', 'line', 'bg', 'c1'], 'body', []], "a window in the background does not take the editor's focus");
});
