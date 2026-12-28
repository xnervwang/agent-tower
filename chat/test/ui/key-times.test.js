// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat pages' timing of the keys typed into the message box (media/key-times.js), with a fake frame callback, clock
 * and message channel: each key is timed from its keydown's time stamp to the message posted by the frame after it, the
 * keys of one frame share one callback and one message, the latest SIZE times are kept and the oldest overwritten, a
 * key over the threshold is reported to the extension with its kind and the log's rows and one under it is not, a key's
 * kind never holds what it typed, and with the setting off, or before the page is told it is on, nothing is timed. Also
 * that a key asks for nothing else: no timer, no observer, no query of the page.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const KT = require('../../media/key-times');

const SOURCE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'key-times.js'), 'utf8');

/* A page's frames, clock and channel: frame(ms) runs the frame callbacks asked for, at `ms`, then hands over the
   messages posted from them, as the browser does once the frame is drawn. */
function fakePage({ rows = 7 } = {}) {
  const f = { t: 0, rafs: [], channels: 0, messages: [], posted: [], rowsAsked: 0 };
  let onmessage = null;
  const api = KT.create({
    raf: (fn) => { f.rafs.push(fn); return f.rafs.length; },
    now: () => f.t,
    channel: () => {
      f.channels++;
      const port1 = { set onmessage(fn) { onmessage = fn; }, get onmessage() { return onmessage; } };
      const port2 = { postMessage: (data) => f.messages.push(data) };
      return { port1, port2 };
    },
    post: (m) => f.posted.push(m),
    rows: () => { f.rowsAsked++; return rows; },
    size: 5,
  });
  f.api = api;
  f.frame = (ms, drawnAt = ms) => {
    f.t = ms;
    const run = f.rafs.splice(0);
    for (const fn of run) fn(ms);
    f.t = drawnAt;
    for (const data of f.messages.splice(0)) onmessage({ data });
  };
  return f;
}
const keyAt = (timeStamp, key, mods = {}) => ({ isTrusted: true, timeStamp, key, ...mods });

test('a key\'s kind names the key, never the character it typed', () => {
  const cases = [
    [{ key: 'a' }, 'letter'], [{ key: 'Z', shiftKey: true }, 'letter'], [{ key: '7' }, 'letter'], [{ key: '?' }, 'letter'], [{ key: 'é' }, 'letter'],
    [{ key: ' ' }, 'Space'], [{ key: 'Enter' }, 'Enter'], [{ key: 'Enter', shiftKey: true }, 'Shift+Enter'], [{ key: 'Backspace' }, 'Backspace'],
    [{ key: 'Delete' }, 'Delete'], [{ key: 'ArrowUp' }, 'ArrowUp'], [{ key: 'Tab', shiftKey: true }, 'Shift+Tab'],
    [{ key: 'v', ctrlKey: true }, 'Ctrl+letter'], [{ key: 'Enter', metaKey: true }, 'Cmd+Enter'], [{ key: 'Enter', ctrlKey: true, shiftKey: true }, 'Ctrl+Shift+Enter'],
    [{ key: 'F5' }, 'other'], [{ key: 'Unidentified' }, 'other'],
    [{ key: 'a', isComposing: true }, 'composition'], [{ key: 'Process', keyCode: 229 }, 'composition'], [{ key: 'Dead' }, 'composition'],
    [{ key: 'Shift', shiftKey: true }, ''], [{ key: 'Control', ctrlKey: true }, ''], [{ key: 'Meta' }, ''], [{ key: 'Alt' }, ''], [{ key: 'CapsLock' }, ''],
  ];
  for (const [e, want] of cases) assert.equal(KT.kindOf(e), want, JSON.stringify(e));
  for (const [e, want] of cases) if (want) assert.ok(KT.isKind(KT.kindOf(e)), `${want} is one of the kinds`);
  for (const k of ['a', 'password', 'Shift+letter', 'Enter ', '', null, 7]) assert.equal(KT.isKind(k), false, String(k));
  for (const ch of ['a', 'Z', '7', '?', 'é', 'v']) {
    for (const e of [{ key: ch }, { key: ch, ctrlKey: true }, { key: ch, altKey: true }]) assert.ok(!KT.kindOf(e).replace(/letter/g, '').includes(ch), `${JSON.stringify(e)} keeps the character out`);
  }
});

test('the ring keeps the latest times, overwriting the oldest, and lists them oldest first', () => {
  const r = KT.ring(3);
  assert.deepEqual(r.list(), []);
  r.push(1, 'letter');
  r.push(2, 'Enter');
  assert.deepEqual(r.list(), [{ ms: 1, kind: 'letter' }, { ms: 2, kind: 'Enter' }]);
  r.push(3, 'letter');
  r.push(4, 'Backspace');
  r.push(5, 'letter');
  assert.equal(r.size, 3);
  assert.deepEqual(r.list(), [{ ms: 3, kind: 'letter' }, { ms: 4, kind: 'Backspace' }, { ms: 5, kind: 'letter' }]);
  r.clear();
  assert.deepEqual([r.size, r.list()], [0, []]);
  assert.equal(KT.SIZE, 300, 'a page keeps 300');
});

test('the figures: count, median and 95th percentile by nearest rank, how many were slow, and the slowest five', () => {
  const list = Array.from({ length: 20 }, (_, i) => ({ ms: i + 1, kind: i % 2 ? 'letter' : 'Enter' }));
  const f = KT.figures(list, 15);
  assert.deepEqual([f.count, f.median, f.p95, f.slow], [20, 10, 19, 5]);
  assert.deepEqual(f.slowest, [{ ms: 20, kind: 'letter' }, { ms: 19, kind: 'Enter' }, { ms: 18, kind: 'letter' }, { ms: 17, kind: 'Enter' }, { ms: 16, kind: 'letter' }]);
  assert.deepEqual(KT.figures([]), { count: 0, median: null, p95: null, slow: 0, slowest: [] });
  assert.equal(KT.figures([{ ms: 3.14159, kind: 'letter' }]).median, 3.1, 'to a tenth');
});

test('until the page is told the setting is on, a key is not timed', () => {
  const f = fakePage();
  assert.equal(f.api.key(keyAt(10, 'a')), false);
  assert.deepEqual([f.rafs.length, f.channels], [0, 0], 'no frame asked for, no channel made');
  assert.equal(f.api.figures().on, false);
});

test('a key is timed from its time stamp to the message after its frame, and the keys of one frame share one callback and one message', () => {
  const f = fakePage();
  f.api.set({ on: true, slowMs: 50 });
  assert.equal(f.api.key(keyAt(100, 'a')), true);
  assert.equal(f.api.key(keyAt(104, 'b')), true);
  assert.equal(f.rafs.length, 1, 'one frame callback for both');
  f.frame(110, 121);
  assert.equal(f.channels, 1, 'one channel for the page');
  const r = f.api.figures();
  assert.equal(r.count, 2);
  assert.deepEqual(r.slowest.map((x) => x.ms), [21, 17], 'to the end of the frame, not to its callback (10 and 6)');
  /* A key after the frame's callback goes with the next frame. */
  f.api.key(keyAt(130, 'Enter', { shiftKey: true }));
  f.frame(140, 141);
  f.api.key(keyAt(150, 'Backspace'));
  f.frame(160, 165);
  assert.equal(f.channels, 1, 'the channel is made once');
  assert.deepEqual(f.api.figures().slowest.map((x) => [x.ms, x.kind]), [[21, 'letter'], [17, 'letter'], [15, 'Backspace'], [11, 'Shift+Enter']]);
  assert.deepEqual(f.posted, [], 'nothing over the threshold, nothing reported');
  assert.equal(f.rowsAsked, 0, 'and the log is not counted');
  /* A modifier alone and an untrusted key are not timed. */
  assert.equal(f.api.key(keyAt(170, 'Shift', { shiftKey: true })), false);
  assert.equal(f.api.key({ ...keyAt(171, 'a'), isTrusted: false }), false);
  assert.equal(f.rafs.length, 0);
});

test('the page keeps only the latest keys', () => {
  const f = fakePage();
  f.api.set({ on: true, slowMs: 50 });
  for (let i = 0; i < 8; i++) { f.api.key(keyAt(100 * i + 1, 'a')); f.frame(100 * i + 1 + i, 100 * i + 1 + i); }
  const r = f.api.figures();
  assert.deepEqual([r.count, r.total, r.size], [5, 8, 5]);
  assert.deepEqual(r.slowest.map((x) => x.ms), [7, 6, 5, 4, 3], 'the first three went');
});

test('a key over the threshold is reported to the extension with its kind, its time and the log\'s rows; one at or under it is not', () => {
  const f = fakePage({ rows: 9365 });
  f.api.set({ on: true, slowMs: 50 });
  f.api.key(keyAt(1000, 'Enter', { shiftKey: true }));
  f.frame(1100, 1123.4);
  f.api.key(keyAt(2000, 'a'));
  f.frame(2040, 2050);
  assert.deepEqual(f.posted, [{ type: 'slowKey', kind: 'Shift+Enter', ms: 123, rows: 9365 }]);
  assert.equal(f.api.figures().slow, 1);
  /* The threshold follows the setting. */
  f.api.set({ on: true, slowMs: 200 });
  f.api.key(keyAt(3000, 'Backspace'));
  f.frame(3100, 3150);
  assert.equal(f.posted.length, 1, '150 ms is under 200');
  f.api.set({ on: true, slowMs: 5 });
  f.api.key(keyAt(4000, 'a'));
  f.frame(4005, 4006);
  assert.deepEqual(f.posted[1], { type: 'slowKey', kind: 'letter', ms: 6, rows: 9365 });
  /* A threshold the settings give that cannot be used falls back to 50 ms. */
  for (const bad of [0, -3, 'x', null, undefined, NaN]) { f.api.set({ on: true, slowMs: bad }); assert.equal(f.api.figures().slowMs, 50, String(bad)); }
  f.api.set({ on: true, slowMs: 1e9 });
  assert.equal(f.api.figures().slowMs, 10000);
});

test('turned off, it times nothing and drops what it kept; a frame it had requested is cancelled', () => {
  const f = fakePage();
  f.api.set({ on: true, slowMs: 1 });
  f.api.key(keyAt(10, 'a'));
  f.frame(20, 30);
  f.api.key(keyAt(40, 'b'));
  f.api.set({ on: false, slowMs: 1 });
  f.frame(50, 60);
  assert.equal(f.posted.length, 1, 'the key waiting for its frame is not reported');
  assert.deepEqual([f.api.figures().on, f.api.figures().count, f.api.figures().total], [false, 0, 0]);
  for (let i = 0; i < 5; i++) assert.equal(f.api.key(keyAt(100 + i, 'a')), false);
  assert.equal(f.rafs.length, 0, 'no frame asked for while off');
});

test('a key whose frame comes only after the page was hidden is not timed', () => {
  const f = fakePage();
  f.api.set({ on: true, slowMs: 50 });
  f.api.key(keyAt(10, 'a'));
  f.api.hidden();
  f.frame(5000, 5001);
  assert.deepEqual([f.api.figures().count, f.posted.length], [0, 0]);
  f.api.key(keyAt(6000, 'a'));
  f.frame(6010, 6012);
  assert.equal(f.api.figures().count, 1, 'and the next key is timed');
});

test('a key asks for one frame callback and one message, and nothing else: no timer, no observer, no query of the page', () => {
  for (const word of ['setTimeout', 'setInterval', 'requestIdleCallback', 'MutationObserver', 'ResizeObserver', 'IntersectionObserver', 'PerformanceObserver', 'querySelector', 'getElementsBy', 'getElementById', 'getBoundingClientRect', 'offsetHeight', 'localStorage', 'indexedDB']) {
    assert.ok(!SOURCE.replace(/\/\*[\s\S]*?\*\//g, '').includes(word), `key-times.js uses no ${word}`);
  }
});
