// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn that ended with quiet replies only (a dash or [[quiet]] after its last tool call) leaves nothing to read, so
 * the session list does not mark its conversation unread, as Claude Code Plus leaves such a reply out of its list's
 * last reply: the session manager says when such a turn ended (`quietAt`), a later reading of the engine's list at
 * that reply does not move the last reply, and the Claude Code and Codex rows (engine-source.js toSession) leave the
 * engine's reply of that turn out, whether the conversation is open here or runs in the conversation host
 * (host-states.js). A turn that says something is a reply as before.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createSessionManager } = require('../../src/host/session-manager');
const { toSession } = require('../../src/host/engine-source');
const { hostConversations } = require('../../src/host/host-states');

const A = '3f2b6c1e-0000-4000-8000-00000000000b';

function manager() {
  const convs = [];
  const clock = { at: 500 };
  const m = createSessionManager({
    info: async (id) => ({ id, cwd: '/w', status: 'idle' }),
    makeConversation: async () => {
      const listeners = new Set();
      const c = { on(fn) { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; }, fire(ev) { for (const fn of [...listeners]) fn(ev); }, dispose() {} };
      convs.push(c);
      return c;
    },
    isLooking: () => false,
    now: () => clock.at,
  });
  return { m, convs, clock };
}

/* A turn from `at`, its events `middle`, ending at `end` as the window gets the end at `seen`. */
function turn(c, clock, id, at, middle, end, seen = end) {
  c.fire({ type: 'turnStart', turnId: id, at });
  for (const ev of middle) c.fire(ev);
  clock.at = seen;
  c.fire({ type: 'turnEnd', turnId: id, reason: 'endTurn', at: end });
}

test('a quiet turn says when it ended and keeps the last reply; the engine\'s list read at its reply does not move it; a reply clears the mark', async () => {
  const { m, convs, clock } = manager();
  await m.open(A);
  const c = convs[0];
  turn(c, clock, 't1', 1000, [{ type: 'text', delta: 'Here it is.' }], 1010);
  assert.deepEqual([m.snapshot(A).lastReplyAt, 'quietAt' in m.snapshot(A)], [1010, false], 'a reply: no mark');
  m.seen(A);
  turn(c, clock, 't2', 2000, [{ type: 'toolCall', id: 'x', name: 'Bash', input: {} }, { type: 'text', delta: '[[quiet]]' }], 2010, 2015);
  assert.deepEqual([m.snapshot(A).lastReplyAt, m.snapshot(A).quietAt, m.snapshot(A).unseen], [1010, 2015, false],
    'the quiet turn keeps the last reply and says it ended when the window learned of it');
  m.update([{ id: A, lastReplyAt: 2008, lastActiveAt: 2008 }]);
  assert.equal(m.snapshot(A).lastReplyAt, 1010, 'the engine\'s list, which counts the quiet reply, does not move the last reply');
  turn(c, clock, 't3', 3000, [{ type: 'text', delta: 'Done.' }], 3010);
  assert.deepEqual([m.snapshot(A).lastReplyAt, 'quietAt' in m.snapshot(A), m.snapshot(A).unseen], [3010, false, true], 'a turn that says something is a reply');
});

test('Claude Code and Codex rows leave out the engine\'s reply of a quiet turn, open here or in the conversation host; a reply counts as before', async () => {
  const { m, convs, clock } = manager();
  await m.open(A);
  const c = convs[0];
  turn(c, clock, 't1', 1000, [{ type: 'text', delta: 'Here it is.' }], 1010);
  turn(c, clock, 't2', 2000, [{ type: 'text', delta: '-' }], 2010, 2015);
  const quiet = m.snapshot(A);
  for (const engine of ['claude', 'codex']) {
    const row = { id: A, engine, title: 'Lead', cwd: '/w', createdAt: 100, lastActiveAt: 2008, lastReplyAt: 2008 };
    const here = toSession(row, quiet);
    assert.deepEqual([here.lastReplyAt, here.quietAt], [1010, 2015], `${engine}: open here`);
    const hosted = toSession(row, null, { host: { lastReplyAt: 1010, quietAt: 2015 } });
    assert.deepEqual([hosted.lastReplyAt, hosted.quietAt], [1010, 2015], `${engine}: in the conversation host with no page here`);
    const later = toSession({ ...row, lastReplyAt: 2600 }, null, { host: { lastReplyAt: 1010, quietAt: 2015 } });
    assert.equal(later.lastReplyAt, 2600, `${engine}: a reply the engine lists after the quiet turn counts`);
  }
  turn(c, clock, 't3', 3000, [{ type: 'text', delta: 'Done.' }], 3010);
  for (const engine of ['claude', 'codex']) {
    const loud = toSession({ id: A, engine, title: 'Lead', cwd: '/w', createdAt: 100, lastActiveAt: 3008, lastReplyAt: 3008 }, m.snapshot(A));
    assert.deepEqual([loud.lastReplyAt, 'quietAt' in loud], [3010, false], `${engine}: a reply`);
    const plain = toSession({ id: A, engine, title: 'Lead', cwd: '/w', createdAt: 100, lastActiveAt: 3008, lastReplyAt: 3008 }, null, { host: { lastReplyAt: 3008 } });
    assert.deepEqual([plain.lastReplyAt, 'quietAt' in plain], [3008, false], `${engine}: one the host saw answer`);
  }
});

test('the conversation host\'s state gives each conversation\'s quietAt to the windows', () => {
  const states = [{ pid: 7, conversations: {
    'claude:a': { engine: 'claude', id: 'a', state: 'stopped', lastReplyAt: 1010, quietAt: 2015 },
    'claude:b': { engine: 'claude', id: 'b', state: 'stopped', lastReplyAt: 3010 },
  } }];
  const rows = hostConversations({ instancesDir: '/x', engine: 'claude', readStates: () => states, alive: () => true });
  assert.deepEqual(rows, [{ id: 'a', state: 'stopped', lastReplyAt: 1010, quietAt: 2015 }, { id: 'b', state: 'stopped', lastReplyAt: 3010 }]);
});
