// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A subagent's card in the agent map takes when it started from its call's own time (`startedAt`), so that a window
 * reloaded after a background subagent ended, whose replay gives only its end, says how long it ran; and its details
 * name the model it ran on (`model`), as the Claude Code panel's do.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createLocks } = require('../../src/host/locks');
const { createSessionManager } = require('../../src/host/session-manager');
const { mapOf } = require('../../src/host/agent-map');
const { fakePid } = require('../../../test/lib/fake-pids');
const chatText = require('../ui/page-text');

const A = '3f2b6c1e-0000-4000-8000-0000000000a1';
const PAGE = chatText.script();

function fakeConversation() {
  const listeners = new Set();
  return {
    on(fn) { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
    fire(ev) { for (const fn of [...listeners]) fn(ev); },
    send() { return Promise.resolve(); },
    abort() {},
    dispose() {},
  };
}

/* done() releases the locks, which closes their watch on the folder, before it removes the folder: on Windows a
   process with a worker thread (../hang-guard.js watch) does not end while an fs.watch stays open on a removed folder. */
async function opened() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sub-start-'));
  const pid = fakePid(1);
  const made = [];
  const locks = createLocks({ dir, pid, alive: () => true });
  const manager = createSessionManager({
    locks,
    info: async (id) => ({ id, cwd: '/work/folder', status: 'idle' }),
    makeConversation: async ({ id }) => { const c = fakeConversation(); c.id = id; made.push(c); return c; },
    isLooking: () => false,
    keepInterrupted: () => {},
    keepUnsent: () => {},
    now: () => 900000,
  });
  await manager.open(A);
  return { manager, c: made[0], done: () => { manager.dispose(); locks.releaseAll(); locks.dispose(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

test("a running subagent starts at its call's time and keeps the model it runs on", async () => {
  const { manager, c, done } = await opened();
  c.fire({ type: 'turnStart', turnId: 't1', at: 100000 });
  c.fire({ type: 'subagent', childId: 'a1', title: 'Look for the bug', status: 'running', startedAt: 101000, at: 130000, model: 'claude-sonnet-5-5-20251001', tokens: 900 });
  const sub = () => manager.snapshot(A).background.find((b) => b.kind === 'subagent');
  assert.deepEqual(sub(), { kind: 'subagent', id: 'a1', title: 'Look for the bug', pid: 0, since: 101000, tokens: 900, model: 'claude-sonnet-5-5-20251001' });
  c.fire({ type: 'subagent', childId: 'a1', title: 'Look for the bug', status: 'running', at: 140000, tokens: 1200 });
  assert.deepEqual([sub().since, sub().model, sub().tokens], [101000, 'claude-sonnet-5-5-20251001', 1200], 'a later event without them keeps them');
  const m = mapOf(manager.snapshot(A), null);
  const card = m.subagents.find((s) => s.id === 'a1');
  assert.deepEqual([card.startMs, card.model], [101000, 'claude-sonnet-5-5-20251001']);
  done();
});

test("a message the conversation sent a running Codex sub-agent leaves it running, and one that ended Codex calls interrupted or unavailable ends it", async () => {
  const { manager, c, done } = await opened();
  c.fire({ type: 'turnStart', turnId: 't1', at: 100000 });
  c.fire({ type: 'subagent', childId: 'th_1', title: 'Verify totals', status: 'running', at: 110000 });
  c.fire({ type: 'subagent', childId: 'th_1', title: 'Verify totals', sent: true, at: 120000 });
  const sub = () => manager.snapshot(A).background.find((b) => b.kind === 'subagent' && b.id === 'th_1');
  assert.deepEqual([!!sub(), sub() && sub().since], [true, 110000], 'still running, as it was');
  c.fire({ type: 'subagent', childId: 'th_1', title: 'Verify totals', status: 'interrupted', at: 130000 });
  assert.equal(sub(), undefined, 'interrupted is an end');
  done();
});

test('a background subagent that ended, heard of first at its end as a replay gives it, still starts at its call', async () => {
  const { manager, c, done } = await opened();
  c.fire({ type: 'subagent', childId: 'a2', title: 'Write the notes', status: 'done', summary: 'Wrote them.', startedAt: 200000, at: 236000, model: 'claude-haiku-4-5-20251001' });
  const card = mapOf(manager.snapshot(A), null).subagents.find((s) => s.id === 'a2');
  assert.deepEqual([card.ended, card.startMs, card.endMs, card.model], [true, 200000, 236000, 'claude-haiku-4-5-20251001']);
  c.fire({ type: 'subagent', childId: 'a3', title: 'Old one', status: 'done', summary: 'Done.', at: 300000 });
  const old = mapOf(manager.snapshot(A), null).subagents.find((s) => s.id === 'a3');
  assert.deepEqual([old.startMs, 'model' in old], [300000, false], 'without startedAt, when it was heard of; without a model, none');
  done();
});

test("the subagent's details name its kind but for the default ones, then its model, as the Claude Code panel's", () => {
  assert.match(PAGE, /const kind = \[typeof type === 'string' && !SUB_DEFAULT_KINDS\.includes\(type\) \? type : '', e\.model \? P\.modelLabel\(e\.model\) : '', place\]\.filter\(Boolean\);/);
  assert.match(PAGE, /const place = e\.backgrounded === true \? 'background' : e\.backgrounded === false \? 'foreground' : inputField\(item, 'run_in_background'\) === true \? 'background' : '';/,
    'then background or foreground where the engine says, else background where the call asked for it');
  assert.match(PAGE, /const SUB_DEFAULT_KINDS = Object\.freeze\(\['general-purpose', 'worker'\]\);/);
  const P = require('../../media/chat.js');
  assert.equal(P.modelLabel('claude-sonnet-5-5-20251001'), 'Sonnet 5.5');
});
