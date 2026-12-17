// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * When an edit's or a write's row draws its change side by side, as the Claude Code panel's new look decides it
 * (media/claude-row-sides.js, wired in media/chat.js): a change that both adds and removes lines in a box at least
 * 1200 pixels wide; in one column otherwise, and for a change with lines on one side only. The box's width taken before
 * it is measured, and followed once it is, as the panel follows it; the row drawn again as the width crosses the line,
 * what fills its lines made once. A Codex page draws a change side by side whenever it removes lines.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const RS = require('../../media/claude-row-sides.js');
const { at } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

const EDIT = Object.freeze({ kind: 'edit', path: '/w/a.js', added: 1, removed: 1, more: 0,
  rows: [{ k: ' ', t: 'a' }, { k: '-', t: 'b = 1' }, { k: '+', t: 'b = 2' }] });
const WRITE = Object.freeze({ kind: 'write', path: '/w/n.js', added: 2, removed: 0, more: 0, rows: [{ k: '+', t: 'x' }, { k: '+', t: 'y' }] });
const CUT = Object.freeze({ kind: 'edit', path: '/w/a.js', added: 0, removed: 2, more: 0, rows: [{ k: '-', t: 'x' }, { k: '-', t: 'y' }] });

/* A window `innerWidth` wide whose page sets --dock to `dock` ('' for none), with a ResizeObserver whose
   notifications the test sends (fire), unless `observer` is false. */
function fakeWindow({ innerWidth = 1600, dock = '1280px', observer = true } = {}) {
  const watchers = [];
  class ResizeObserver {
    constructor(cb) { this.cb = cb; this.targets = new Set(); this.observed = 0; watchers.push(this); }
    observe(t) { this.targets.add(t); this.observed++; }
    unobserve(t) { this.targets.delete(t); }
  }
  const win = {
    innerWidth,
    document: { body: {} },
    getComputedStyle: () => ({ getPropertyValue: (n) => (n === '--dock' ? dock : '') }),
    ...(observer ? { ResizeObserver } : {}),
  };
  const fire = (list) => { for (const w of watchers) w.cb(list.map(([target, width]) => ({ target, contentRect: { width } }))); };
  return { win, watchers, fire };
}
const box = () => ({ isConnected: true });

test("the Claude Code panel's numbers: side by side from 1200 pixels, widths within 32 not followed, the width taken before measuring", () => {
  assert.deepEqual([RS.WIDE, RS.STEP, RS.PAGE_ROOM, RS.DOCK_ROOM, RS.DOCK], [1200, 32, 52, 20, 1280]);
});

test('a change has two sides when it both adds and removes lines; a new file, a change that only removes, or none has one', () => {
  assert.equal(RS.hasTwoSides(EDIT), true);
  assert.equal(RS.hasTwoSides(WRITE), false);
  assert.equal(RS.hasTwoSides(CUT), false);
  assert.equal(RS.hasTwoSides({ added: 3, removed: 0 }), false);
  assert.equal(RS.hasTwoSides(null), false);
  assert.equal(RS.hasTwoSides({}), false);
});

test("before its box is measured, the box is taken as wide as the page less 52 or the column less 20, whichever is less", () => {
  const wide = RS.sides(fakeWindow({ innerWidth: 1600 }).win);
  const b = box();
  assert.equal(wide.widthOf(b), 1260, 'the column, 1280 less 20');
  assert.equal(wide.of(b, EDIT), true, 'side by side in a full-width page');
  assert.equal(wide.of(b, WRITE), false, 'a new file in one column however wide');
  const narrow = RS.sides(fakeWindow({ innerWidth: 800 }).win);
  assert.equal(narrow.widthOf(b), 748, 'the page, 800 less 52');
  assert.equal(narrow.of(b, EDIT), false, 'one column in a page of half the width');
  const bare = RS.sides(fakeWindow({ innerWidth: 1600, dock: '' }).win);
  assert.equal(bare.widthOf(b), 1260, 'the widest transcript when the page sets no --dock');
  const set = RS.sides(fakeWindow({ innerWidth: 1600, dock: '960px' }).win);
  assert.equal(set.widthOf(b), 940, "the page's --dock when it sets one");
});

test('one observer watches every box, each box once; a later follow takes the place of the earlier flip', () => {
  const w = fakeWindow();
  const s = RS.sides(w.win);
  const a = box();
  const b = box();
  let first = 0;
  let second = 0;
  s.follow(a, () => first++);
  s.follow(b, () => {});
  s.follow(a, () => second++);
  assert.equal(w.watchers.length, 1);
  assert.equal(w.watchers[0].observed, 2);
  w.fire([[a, 800]]);
  assert.deepEqual([first, second], [0, 1]);
});

test("the box's first width is taken as measured, and its change drawn again when that crosses 1200", () => {
  const w = fakeWindow({ innerWidth: 1262 });
  const s = RS.sides(w.win);
  const b = box();
  let flips = 0;
  assert.equal(s.widthOf(b), 1210);
  s.follow(b, () => flips++);
  assert.equal(s.of(b, EDIT), true);
  w.fire([[b, 1190]]);
  assert.equal(s.widthOf(b), 1190, 'measured 20 pixels less than taken');
  assert.equal(s.of(b, EDIT), false);
  assert.equal(flips, 1);
  const c = box();
  let cflips = 0;
  s.follow(c, () => cflips++);
  w.fire([[c, 1250]]);
  assert.equal(s.widthOf(c), 1250);
  assert.equal(cflips, 0, 'side by side before and after: not drawn again');
});

test('once measured, a change of 32 pixels or less is followed only when the page changed width with it and it crossed 1200', () => {
  const w = fakeWindow({ innerWidth: 1600 });
  const s = RS.sides(w.win);
  const b = box();
  let flips = 0;
  s.follow(b, () => flips++);
  w.fire([[b, 1210]]);
  w.fire([[b, 1190]]);
  assert.equal(s.widthOf(b), 1210, 'a scroll bar that came: the page the same width');
  assert.equal(s.of(b, EDIT), true);
  assert.equal(flips, 0);
  w.fire([[b, 1230]]);
  assert.equal(s.widthOf(b), 1210, 'within 32, the same side of 1200');
  w.win.innerWidth = 1580;
  w.fire([[b, 1190]]);
  assert.equal(s.widthOf(b), 1190, 'the page narrower and the box across 1200');
  assert.equal(s.of(b, EDIT), false);
  assert.equal(flips, 1);
  w.win.innerWidth = 1570;
  w.fire([[b, 1180]]);
  assert.equal(s.widthOf(b), 1190, 'the page narrower again but the box still under 1200, within 32');
  w.fire([[b, 1100]]);
  assert.equal(s.widthOf(b), 1100, 'more than 32 is followed');
  assert.equal(flips, 1, 'still one column: not drawn again');
  w.fire([[b, 1300]]);
  assert.equal(s.of(b, EDIT), true);
  assert.equal(flips, 2);
});

test('a box of no width keeps its width; one taken off the page is no longer watched', () => {
  const w = fakeWindow();
  const s = RS.sides(w.win);
  const b = box();
  let flips = 0;
  s.follow(b, () => flips++);
  w.fire([[b, 1300]]);
  w.fire([[b, 0]]);
  assert.equal(s.widthOf(b), 1300, 'a closed row');
  assert.equal(flips, 0);
  assert.ok(w.watchers[0].targets.has(b));
  b.isConnected = false;
  w.fire([[b, 0]]);
  assert.ok(!w.watchers[0].targets.has(b), 'off the page');
});

test('the boxes that crossed 1200 are drawn again in the next frame, once each, not while the observer reports', () => {
  const w = fakeWindow({ innerWidth: 1600 });
  const frames = [];
  w.win.requestAnimationFrame = (fn) => { frames.push(fn); return frames.length; };
  const s = RS.sides(w.win);
  const a = box();
  const b = box();
  const drawn = [];
  s.follow(a, () => drawn.push(['a', s.of(a, EDIT)]));
  s.follow(b, () => drawn.push(['b', s.of(b, EDIT)]));
  w.fire([[a, 900], [b, 900]]);
  assert.deepEqual(drawn, [], 'nothing drawn while the observer reports');
  assert.equal(frames.length, 1, 'one frame asked for');
  w.fire([[a, 1300]]);
  assert.equal(frames.length, 1, 'a box that crosses back before then is not asked for again');
  frames.shift()();
  assert.deepEqual(drawn, [['a', true], ['b', false]], 'each drawn once, as wide as it is by then');
  w.fire([[b, 1300]]);
  assert.equal(frames.length, 1, 'a later crossing asks for another frame');
  frames.shift()();
  assert.deepEqual(drawn.slice(2), [['b', true]]);
});

test('without a ResizeObserver a box keeps the width it was first taken to have', () => {
  const s = RS.sides(fakeWindow({ innerWidth: 1000, observer: false }).win);
  const b = box();
  s.follow(b, () => assert.fail('never drawn again'));
  assert.equal(s.widthOf(b), 948);
  assert.equal(s.of(b, EDIT), false);
});

/* The page's code that draws a call's row's change, run with stand-ins for what it calls. */
const blockFrom = PAGE.indexOf('        if (entry.change !== change) {\n          entry.change = change;\n          const split = SIDES');
const blockTo = PAGE.indexOf('\n        }\n', blockFrom) + 10;
function rowBlock({ SIDES, MARKS = null, painter = null, seen = true }) {
  assert.ok(blockFrom > 0 && blockTo > blockFrom, "the page draws a row's change");
  const drawn = [];
  const painted = [];
  const flips = [];
  const CD = { whenSeen: (b, draw) => { if (seen) draw(); } };
  const rowPainter = () => (painter ? (rows) => { painted.push(rows); return painter; } : null);
  const drawChange = (b, change, split, signOf, p) => drawn.push({ change, split, signOf, paint: p ? p(change.rows) : null });
  const follow = SIDES ? { of: SIDES.of, follow: (b, flip) => { flips.push(flip); SIDES.follow(b, flip); } } : null;
  const run = new Function('entry', 'change', 'SIDES', 'MARKS', 'CD', 'rowPainter', 'drawChange', 'window',
    `${PAGE.slice(blockFrom, blockTo)}`);
  return { drawn, painted, flips, draw: (entry, change) => run(entry, change, follow, MARKS, CD, rowPainter, drawChange, { IntersectionObserver: function () {} }) };
}

test("a row's change is drawn side by side in a wide box, drawn again in one column when the box narrows, what fills its lines made once", () => {
  const w = fakeWindow({ innerWidth: 1600 });
  const sides = RS.sides(w.win);
  const paint = () => {};
  const r = rowBlock({ SIDES: sides, painter: paint });
  const entry = { diffBox: box(), change: undefined };
  r.draw(entry, EDIT);
  assert.deepEqual(r.drawn.map((d) => [d.split, d.paint === paint]), [[true, false], [true, true]], 'plain at once, then in colour once in view');
  assert.equal(r.painted.length, 1);
  w.fire([[entry.diffBox, 900]]);
  assert.deepEqual(r.drawn.slice(2).map((d) => [d.split, d.paint === paint]), [[false, true]], 'in one column, with the colours it had');
  assert.equal(r.painted.length, 1, 'not worked out again');
  w.fire([[entry.diffBox, 1340]]);
  assert.deepEqual(r.drawn.slice(3).map((d) => d.split), [true]);
});

test("a row whose change has been replaced is not drawn again with the old one, and a row not yet in view is drawn plain", () => {
  const w = fakeWindow({ innerWidth: 1600 });
  const sides = RS.sides(w.win);
  const r = rowBlock({ SIDES: sides, painter: () => {}, seen: false });
  const entry = { diffBox: box(), change: undefined };
  r.draw(entry, EDIT);
  assert.deepEqual(r.drawn.map((d) => [d.split, d.paint]), [[true, null]]);
  w.fire([[entry.diffBox, 900]]);
  assert.deepEqual(r.drawn.slice(1).map((d) => [d.split, d.paint]), [[false, null]], 'plain still, in one column');
  r.draw(entry, WRITE);
  w.fire([[entry.diffBox, 1340]]);
  assert.ok(r.drawn.slice(2).every((d) => d.change === WRITE && d.split === false), 'the write in one column, the edit not drawn again');
});

test("a Codex page draws a change side by side whenever it removes lines, whatever the width", () => {
  const r = rowBlock({ SIDES: null });
  const entry = { diffBox: box(), change: undefined };
  r.draw(entry, EDIT);
  r.draw(entry, WRITE);
  r.draw(entry, CUT);
  assert.deepEqual(r.drawn.map((d) => d.split), [true, false, true]);
  assert.equal(r.flips.length, 0);
});

test('the page follows the widths on a Claude Code or OpenCode page, not a Codex one, and loads the file before chat.js', () => {
  assert.match(PAGE, /const SIDES = AGENT !== 'Codex' && window\.ClaudeRowSides \? window\.ClaudeRowSides\.sides\(window\) : null;/);
  assert.match(PAGE, /if \(SIDES && change\) SIDES\.follow\(entry\.diffBox, \(\) => \{ if \(entry\.change === change\) draw\(\); \}\);/);
  assert.ok(at('claude-row-sides.js') > at('claude-card-diff.js') && at('claude-row-sides.js') < at('chat.js'), 'loaded after claude-card-diff.js, before chat.js');
});
