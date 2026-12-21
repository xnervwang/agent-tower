// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A running subagent's `progress`, its step and tool as the engine's progress messages give them
 * (src/engines/claude/subagent-data.js), goes from its events through the session manager's snapshot to its card on the
 * agent map, where a Claude Code page shows it as text (media/claude-subagent-progress.js); a later event without it
 * keeps the last one, and an ended subagent has none.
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

const A = '3f2b6c1e-0000-4000-8000-0000000000b2';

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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sub-progress-'));
  const made = [];
  const locks = createLocks({ dir, pid: fakePid(1), alive: () => true });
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

test("a running subagent's progress reaches its card on the agent map, and a later event with none keeps the last", async () => {
  const { manager, c, done } = await opened();
  c.fire({ type: 'turnStart', turnId: 't1', at: 100000 });
  c.fire({ type: 'subagent', childId: 'a1', title: 'Survey the sources', status: 'running', startedAt: 101000, at: 110000,
    progress: { step: 'Reading src/a.js', tool: 'Read', toolUses: 1 } });
  const card = () => mapOf(manager.snapshot(A), null).subagents.find((s) => s.id === 'a1');
  assert.deepEqual(card().progress, { step: 'Reading src/a.js', tool: 'Read', toolUses: 1 });
  c.fire({ type: 'subagent', childId: 'a1', title: 'Survey the sources', status: 'running', at: 120000,
    progress: { step: 'Running List files', tool: 'Bash', toolUses: 2 } });
  assert.deepEqual(card().progress, { step: 'Running List files', tool: 'Bash', toolUses: 2 }, 'the next one takes its place');
  c.fire({ type: 'subagent', childId: 'a1', title: 'Survey the sources', status: 'running', at: 130000, tokens: 900 });
  assert.deepEqual([card().progress, card().tokens], [{ step: 'Running List files', tool: 'Bash', toolUses: 2 }, 900], 'an event with no progress leaves it as it was');
  c.fire({ type: 'subagent', childId: 'a1', title: 'Survey the sources', status: 'running', at: 140000,
    progress: { step: 'x', tool: 7, summary: '', toolUses: -3, other: 'y' } });
  assert.deepEqual(card().progress, { step: 'x' }, 'only its known fields of the right kind are kept');
  c.fire({ type: 'subagent', childId: 'a1', title: 'Survey the sources', status: 'done', at: 150000 });
  const ended = mapOf(manager.snapshot(A), null).subagents.find((s) => s.id === 'a1');
  assert.ok(!ended || !('progress' in ended), 'an ended subagent has no progress');
  done();
});

test('a change of progress alone still changes the snapshot, so that the map is sent again', async () => {
  const { manager, c, done } = await opened();
  c.fire({ type: 'turnStart', turnId: 't1', at: 100000 });
  c.fire({ type: 'subagent', childId: 'a2', title: 'Check', status: 'running', startedAt: 101000, at: 110000, progress: { step: 'Searching for TODO', tool: 'Grep', toolUses: 1 } });
  const before = JSON.stringify(manager.snapshot(A).background);
  c.fire({ type: 'subagent', childId: 'a2', title: 'Check', status: 'running', at: 110000, progress: { step: 'Finding **/*.md', tool: 'Glob', toolUses: 2 } });
  assert.notEqual(JSON.stringify(manager.snapshot(A).background), before);
  done();
});
