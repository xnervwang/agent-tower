// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * src/host/late-events.js: the events a conversation gives between its history and its first page are kept for that
 * page, once, each with the time it came, and the keeping ends when the page takes them, when the host gives the events
 * anew (dropLate), and on its own after a while or past a number of events.
 */
const test = require('node:test');
const assert = require('node:assert');
const { keepLate } = require('../../src/host/late-events');

/* A conversation whose on() returns an off function, as the conversation host's do, or { dispose } with `disposable`. */
function conversation({ disposable = false } = {}) {
  const listeners = new Set();
  const conv = {
    on(fn) {
      listeners.add(fn);
      const off = () => listeners.delete(fn);
      return disposable ? { dispose: off } : off;
    },
    give(ev) { for (const fn of [...listeners]) fn(ev); },
    listeners: () => listeners.size,
  };
  return conv;
}
/* A timer that runs only when told to. */
function timers() {
  const t = { due: null, cleared: 0 };
  t.set = (fn) => { t.due = fn; return { unref() {} }; };
  t.clear = () => { t.due = null; t.cleared++; };
  return t;
}

test('the events after it starts are kept for the first page, once, and nothing is kept after it takes them', () => {
  const conv = conversation();
  const t = timers();
  keepLate(conv, { setTimer: t.set, clearTimer: t.clear, now: () => 7 });
  conv.give({ type: 'text', delta: 'w5' });
  conv.give({ type: 'text', delta: 'w6', at: 5 });
  assert.deepStrictEqual(conv.takeLate(), [{ type: 'text', delta: 'w5', at: 7 }, { type: 'text', delta: 'w6', at: 5 }],
    'each with the time it came, or the one it had');
  conv.give({ type: 'text', delta: 'w7' });
  assert.deepStrictEqual(conv.takeLate(), [], 'a second page gets none');
  assert.strictEqual(conv.listeners(), 0, 'its listener is gone once they are taken');
  assert.strictEqual(t.due, null, 'and its timer');
});

test('events given anew by the host drop those kept so far, and the keeping goes on', () => {
  const conv = conversation({ disposable: true });
  const t = timers();
  keepLate(conv, { setTimer: t.set, clearTimer: t.clear, now: () => 7 });
  conv.give({ type: 'text', delta: 'old' });
  conv.dropLate();
  conv.give({ type: 'text', delta: 'new' });
  assert.deepStrictEqual(conv.takeLate(), [{ type: 'text', delta: 'new', at: 7 }]);
  assert.strictEqual(conv.listeners(), 0, 'a listener given as { dispose } is disposed too');
});

test('with no page, nothing is kept after the time, nor past the most events kept', () => {
  const late = conversation();
  const t = timers();
  keepLate(late, { setTimer: t.set, clearTimer: t.clear });
  late.give({ type: 'text', delta: 'a' });
  t.due();
  assert.deepStrictEqual([late.takeLate(), late.listeners()], [[], 0], 'after the time it keeps nothing and listens no more');

  const many = conversation();
  keepLate(many, { max: 2, setTimer: timers().set, clearTimer: () => {} });
  for (const d of ['a', 'b', 'c']) many.give({ type: 'text', delta: d });
  assert.deepStrictEqual([many.takeLate(), many.listeners()], [[], 0], 'past the most it keeps nothing: a page would show a part with a gap');
});

test('seeLate() shows the kept events without taking them, and they stay until takeLate()', () => {
  const conv = conversation();
  keepLate(conv, { setTimer: () => null, now: () => 9 });
  assert.deepStrictEqual(conv.seeLate(), []);
  conv.give({ type: 'userMessage', text: 'hi', at: 3 });
  const seen = conv.seeLate();
  assert.deepStrictEqual(seen, [{ type: 'userMessage', text: 'hi', at: 3 }]);
  seen.push({ type: 'text', delta: 'not kept' });
  assert.deepStrictEqual(conv.takeLate(), [{ type: 'userMessage', text: 'hi', at: 3 }], 'seeLate() left the events in place, unchanged');
  assert.deepStrictEqual(conv.seeLate(), [], 'once taken there is nothing to see');
});

test('a page is built for messages when its conversation got them all while the window was reloading', () => {
  const fs = require('fs');
  const path = require('path');
  const host = fs.readFileSync(path.join(__dirname, '..', '..', 'index.js'), 'utf8');
  assert.match(host, /const lateFirst = !twinFirst && typeof conv\.seeLate === 'function' \? conv\.seeLate\(\) : \[\];/);
  assert.match(host, /hasMessages\(conv\.saved\) \|\| \(lateFirst\.length > 0 && hasMessages\(historyFor\(lateFirst\)\)\)/);
});
