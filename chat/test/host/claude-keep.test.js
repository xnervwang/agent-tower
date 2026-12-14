// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Keeping the session list's Claude Code conversations from the transcript cleanup (src/host/claude-keep.js). */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createClaudeKeep } = require('../../src/host/claude-keep');

const NOW = 1795590000000;
const A = '0b6a1c52-1111-4c7e-9d3a-0000000000a1';
const B = '0b6a1c52-1111-4c7e-9d3a-0000000000b2';
const C = '0b6a1c52-1111-4c7e-9d3a-0000000000c3';

function timers() {
  const list = [];
  return {
    list,
    set: (fn, ms) => { const t = { fn, ms, done: false }; list.push(t); return t; },
    clear: (t) => { if (t) t.done = true; },
    async fire(ms) { for (const t of list.filter((x) => !x.done && x.ms === ms)) { t.done = true; t.fn(); } await new Promise((r) => setImmediate(r)); },
  };
}
function setup(over = {}) {
  const asked = [];
  const listeners = new Set();
  const core = {
    features: ['sessionList'],
    sessionDeletionDue: (id) => (id === 'claude-code' ? { [A]: null, [B]: NOW + 86400000, [C]: NOW - 1 } : {}),
    temporaryIds: () => [B],
    onDidChangeSessionDeletionDue: (fn) => { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
    ...over.core,
  };
  const engine = { keepFromCleanup: async (ids, opts) => { asked.push([ids, opts]); return { moved: 1, errors: 0 }; } };
  const t = timers();
  const keep = createClaudeKeep({ core, engine: () => (over.noEngine ? null : engine), folders: () => ['/w'], trusted: () => over.trusted !== false,
    listSessions: async () => [{ sessionId: A, cwd: '/w/app' }, { id: C, cwd: '/elsewhere' }], marginDays: () => over.margin },
    { setTimer: t.set, clearTimer: t.clear, now: () => NOW });
  return { keep, asked, t, listeners };
}

test('a pass keeps the conversations the list will not delete, less the temporary ones and those it deletes by now', async () => {
  const { keep, asked } = setup();
  assert.deepEqual(await keep.pass(), { moved: 1, errors: 0 });
  assert.deepEqual(asked, [[[A], { folders: ['/w', '/w/app'] }]], 'with the window\'s folders and the one the kept conversation started in');
  keep.dispose();
});

test('the margin setting goes on to the engine when it is a number of days', async () => {
  const { keep, asked } = setup({ margin: 7 });
  await keep.pass();
  assert.deepEqual(asked[0][1], { folders: ['/w', '/w/app'], marginDays: 7 });
  keep.dispose();
});

test('nothing is asked without the session list, in an untrusted workspace, or while the engine is not loaded', async () => {
  for (const s of [setup({ core: { features: [] } }), setup({ trusted: false }), setup({ noEngine: true }), setup({ core: { sessionDeletionDue: () => ({}) } })]) {
    assert.equal(await s.keep.pass(), null);
    assert.deepEqual(s.asked, []);
    s.keep.dispose();
  }
});

test('the first pass comes a minute after the start, then every half hour, and one a few seconds after the deletion times change', async () => {
  const { keep, asked, t, listeners } = setup();
  assert.deepEqual(t.list.map((x) => x.ms), [60000]);
  await t.fire(60000);
  assert.equal(asked.length, 1);
  assert.ok(t.list.some((x) => !x.done && x.ms === 30 * 60000), 'the next pass is half an hour later');
  for (const fn of listeners) { fn({ sourceId: 'claude-code' }); fn({ sourceId: 'claude-code' }); fn({ sourceId: 'codex' }); }
  assert.equal(t.list.filter((x) => !x.done && x.ms === 5000).length, 1, 'one pass for a burst of changes, none for another source');
  await t.fire(5000);
  assert.equal(asked.length, 2);
  keep.dispose();
  assert.equal(listeners.size, 0);
  assert.ok(t.list.every((x) => x.done), 'dispose clears its timers');
});

test('a change of the margin setting is followed by a pass a few seconds later, with the new margin', async () => {
  const asked = [];
  let margin = 14;
  const core = { features: ['sessionList'], sessionDeletionDue: () => ({ [A]: null }), temporaryIds: () => [], onDidChangeSessionDeletionDue: () => ({ dispose() {} }) };
  const t = timers();
  const repeats = [];
  const keep = createClaudeKeep({ core, engine: () => ({ keepFromCleanup: async (ids, opts) => { asked.push(opts.marginDays); return { moved: 0, errors: 0 }; } }),
    folders: () => [], marginDays: () => margin },
  { setTimer: t.set, clearTimer: t.clear, setRepeat: (fn, ms) => { const r = { fn, ms, done: false }; repeats.push(r); return r; }, clearRepeat: (r) => { r.done = true; }, now: () => NOW });
  assert.deepEqual(repeats.map((r) => r.ms), [10000], 'the setting is read every ten seconds');
  repeats[0].fn();
  assert.equal(t.list.filter((x) => !x.done && x.ms === 5000).length, 0, 'an unchanged margin asks for nothing');
  margin = 13;
  repeats[0].fn();
  repeats[0].fn();
  assert.equal(t.list.filter((x) => !x.done && x.ms === 5000).length, 1);
  await t.fire(5000);
  assert.deepEqual(asked, [13]);
  keep.dispose();
  assert.equal(repeats[0].done, true, 'dispose stops reading it');
});
