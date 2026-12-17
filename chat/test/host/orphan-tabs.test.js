// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Chat tabs no extension host answers are opened again (src/host/orphan-tabs.js). */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createOrphanTabs, windowStayed } = require('../../src/host/orphan-tabs');

const uri = (s) => ({ s, toString: () => `chat:/${s}` });
function setup({ resolved = [], now = 1000 } = {}) {
  const closed = [];
  const opened = [];
  const listeners = [];
  const tab = (s) => ({ input: { uri: uri(s) }, chat: true });
  const a = tab('a');
  const b = tab('b');
  const groups = [{ viewColumn: 1, isActive: true, activeTab: a, tabs: [a, b] }];
  const vscode = { window: { tabGroups: {
    all: groups,
    close: async (t) => { closed.push(String(t.input.uri)); return true; },
    onDidChangeTabs: (fn) => { listeners.push(fn); return { dispose() {} }; },
    onDidChangeTabGroups: (fn) => { listeners.push(fn); return { dispose() {} }; },
  } } };
  const timers = [];
  const delays = [];
  let clock = now;
  const o = createOrphanTabs({ vscode, isChatTab: (t) => t.chat === true, resolved: (u) => resolved.includes(String(u)),
    reopen: async (u, col, focus) => { opened.push([String(u), col, focus]); } },
  { setTimer: (fn, ms) => { timers.push(fn); delays.push(ms); return fn; }, clearTimer: () => {}, now: () => clock });
  const run = async () => { for (const fn of timers.splice(0)) fn(); await new Promise((r) => setImmediate(r)); };
  return { o, closed, opened, groups, a, b, run, listeners, delays, tick: (ms) => { clock += ms; } };
}

test('a chat tab in front that this extension host did not resolve is closed and opened again where it was', async () => {
  const t = setup();
  await t.run();
  assert.deepEqual([t.closed, t.opened], [['chat:/a'], [['chat:/a', 1, true]]]);
});

test('a resolved tab, and a chat tab behind another, are left as they are', async () => {
  const t = setup({ resolved: ['chat:/a'] });
  await t.run();
  assert.deepEqual([t.closed, t.opened], [[], []], 'the tab in front is resolved; the one behind is resolved when it comes to the front');
});

test('a tab that comes to the front is looked at a moment later, and one tab is opened again at most once a minute', async () => {
  const t = setup();
  await t.run();
  t.groups[0].activeTab = t.b;
  for (const fn of t.listeners) fn();
  await t.run();
  assert.deepEqual(t.opened.map((x) => x[0]), ['chat:/a', 'chat:/b']);
  t.groups[0].activeTab = t.a;
  for (const fn of t.listeners) fn();
  await t.run();
  assert.deepEqual(t.opened.map((x) => x[0]), ['chat:/a', 'chat:/b'], 'not again within the minute');
  t.tick(61000);
  for (const fn of t.listeners) fn();
  await t.run();
  assert.deepEqual(t.opened.map((x) => x[0]), ['chat:/a', 'chat:/b', 'chat:/a']);
});

test('the first look waits three seconds after the start, a look after a tab change one second', async () => {
  const t = setup({ resolved: ['chat:/a'] });
  t.listeners[0]();
  assert.deepEqual(t.delays, [3000, 1000]);
});

test('a look that comes late, the extension host too busy to run it on time, looks again a moment later instead', async () => {
  const t = setup();
  t.tick(3000 + 2000);
  await t.run();
  assert.deepEqual([t.closed, t.opened], [[], []], 'what VS Code asked meanwhile, the restored tab\'s resolving among it, goes first');
  assert.deepEqual(t.delays, [3000, 1000]);
  await t.run();
  assert.deepEqual(t.closed, ['chat:/a'], 'on time, it opens the tab again');
});

test('a look late again and again acts after the third time', async () => {
  const t = setup();
  for (let i = 0; i < 3; i++) { t.tick(5000); await t.run(); }
  assert.deepEqual(t.closed, []);
  t.tick(5000);
  await t.run();
  assert.deepEqual(t.closed, ['chat:/a']);
  assert.deepEqual(t.delays, [3000, 1000, 1000, 1000]);
});

test('the tabs are looked at only in an extension host that started again while its window stayed', () => {
  const kept = new Map();
  const memo = { get: (k, d) => (kept.has(k) ? kept.get(k) : d), update: async (k, v) => { kept.set(k, v); } };
  assert.equal(windowStayed(memo, 'k', 'window-1'), false, 'a window opened: VS Code resolves its tabs itself');
  assert.equal(windowStayed(memo, 'k', 'window-1'), true, 'the extension host started again in that window, its session id the same');
  assert.equal(windowStayed(memo, 'k', 'window-2'), false, 'the window reloaded, its session id another');
  assert.equal(kept.get('k'), 'window-2', 'each extension host records its window session for the next');
  assert.equal(windowStayed(memo, 'k', ''), true, 'without a session id the tabs are looked at, as before');
  assert.equal(windowStayed(null, 'k', 'window-3'), true, 'and without a memo');
  const broken = { get: () => { throw new Error('no state'); }, update: () => { throw new Error('no state'); } };
  assert.equal(windowStayed(broken, 'k', 'window-4'), false, 'a memo that cannot be read is taken for a new window');
});
