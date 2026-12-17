// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation keeps each subagent that ended for its agent map, one the turn waited for and one with no
 * report too (src/host/session-manager.js keepsEveryEnd()), as Claude Code's panel keeps them: once nothing runs the
 * map's pill stays, its dot grey, "Agents" on it, and the map lists each one "Finished · 45s · 13.7k tokens". Another
 * engine's conversation keeps only the background subagents that ended with a report, as before. Ids are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createSessionManager } = require('../../src/host/session-manager');
const { mapOf, NO_MAP } = require('../../src/host/agent-map');
const C = require('../../media/composer.js');
const MX = require('../../media/agent-map-detail.js');
const MS = require('../../media/claude-map-states.js');

const A = '3f2b6c1e-0000-4000-8000-0000000000e1';
const T = 1700000000000;

function fakeConversation(engine) {
  const listeners = new Set();
  return {
    engine,
    on(fn) { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
    fire(ev) { for (const fn of [...listeners]) fn(ev); },
    send: () => Promise.resolve(),
    abort() {},
    dispose() {},
  };
}

async function open(engine, more = {}) {
  const made = [];
  const manager = createSessionManager({
    info: async (id) => ({ id, cwd: '/work/folder', status: 'idle' }),
    makeConversation: async ({ id }) => { const c = Object.assign(fakeConversation(engine), more); c.id = id; made.push(c); return c; },
    now: () => T + 100000,
  });
  const changes = [];
  manager.onDidChange((e) => changes.push(e.sessionId));
  await manager.open(A);
  return { manager, c: made[0], changes };
}

test('a subagent the turn waited for stays on the map once it ends, with how long it ran and its tokens, and the pill stays grey', async () => {
  const { manager, c } = await open('claude');
  c.fire({ type: 'turnStart', turnId: 't1', at: T });
  c.fire({ type: 'subagent', childId: 'toolu_f1', title: 'List expense files', status: 'running', toolId: 'toolu_f1', startedAt: T + 10, tokens: 4000, at: T + 10 });
  c.fire({ type: 'subagent', childId: 'toolu_f1', title: 'List expense files', status: 'done', toolId: 'toolu_f1', tokens: 13700, at: T + 45010 });
  c.fire({ type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: T + 46000 });
  const s = manager.snapshot(A);
  assert.deepEqual([s.activity, s.background], ['stopped', []], 'it runs nothing');
  assert.deepEqual(s.ended, [{ kind: 'subagent', id: 'toolu_f1', title: 'List expense files', pid: 0, since: T + 10, status: 'done', endedAt: T + 45010, tokens: 13700 }]);
  const m = mapOf(s, null);
  assert.equal(m.shown, true, 'the map is there with only an ended subagent');
  assert.deepEqual(m.subagents.map((x) => [x.key, x.ended, x.status, x.summary, x.endMs - x.startMs, x.tokens, x.stop]),
    [['subagent:0:toolu_f1', true, 'done', '', 45000, 13700, '']]);
  /* What the Claude Code page draws from it (media/chat.js paintMap and subItem). */
  assert.equal(C.mapDot(m, 0, C.mapFailures(m, T), 'Claude Code'), 'idle', 'a grey dot');
  assert.equal(MX.pillWords(m, 0, 0), 'Agents', 'the pill says "Agents"');
  assert.equal(C.claudePillTip(m, 0), '', 'no word of work running');
  assert.equal(MS.idleTip(m), 'No agents are working · Click to open the agent map', 'and on hover that no agent works');
  assert.deepEqual(C.endedSubagentMeta(m.subagents[0]), ['Finished', '45s', '13.7k tokens'], 'its card: Finished · 45s · 13.7k tokens');
  assert.equal(MS.finished(m.subagents[0]), true, 'its dot the colour of one that finished');
});

test('one that failed or was stopped stays too; the pill tells of a failure since the last message, as the panel does', async () => {
  const { manager, c } = await open('claude');
  c.fire({ type: 'subagent', childId: 'toolu_f2', title: 'Count lines', status: 'running', toolId: 'toolu_f2', at: T + 1 });
  c.fire({ type: 'subagent', childId: 'toolu_f3', title: 'Sleep', status: 'running', toolId: 'toolu_f3', at: T + 2 });
  c.fire({ type: 'subagent', childId: 'toolu_f2', title: 'Count lines', status: 'failed', toolId: 'toolu_f2', at: T + 3000 });
  c.fire({ type: 'subagent', childId: 'toolu_f3', title: 'Sleep', status: 'stopped', toolId: 'toolu_f3', at: T + 4000 });
  const m = mapOf(manager.snapshot(A), null);
  assert.deepEqual(m.subagents.map((x) => [x.id, x.status, x.endMs - x.startMs]), [['toolu_f2', 'failed', 2999], ['toolu_f3', 'stopped', 3998]]);
  assert.equal(C.mapFailures(m, T), 1, 'one failed since the last message');
  assert.equal(C.mapFailures(m, T + 5000), 0, 'none after a later message');
  assert.equal(MX.pillWords(m, 0, 0), 'Agents');
  assert.deepEqual(C.endedSubagentMeta(m.subagents[1]).slice(0, 1), ['Stopped']);
});

test('an end heard again changes nothing, and keeps when it first ended and the report an earlier end gave', async () => {
  const { manager, c, changes } = await open('claude');
  c.fire({ type: 'subagent', childId: 'toolu_f1', title: 'List', status: 'running', toolId: 'toolu_f1', at: T + 1 });
  c.fire({ type: 'subagent', childId: 'toolu_f1', title: 'List', status: 'done', toolId: 'toolu_f1', at: T + 2000 });
  changes.length = 0;
  c.fire({ type: 'subagent', childId: 'toolu_f1', title: 'List', status: 'done', toolId: 'toolu_f1', at: T + 9000 });
  assert.deepEqual([changes, manager.snapshot(A).ended.map((b) => [b.id, b.endedAt])], [[], [['toolu_f1', T + 2000]]], 'not announced, and its end where it was');
  c.fire({ type: 'subagent', childId: 'toolu_b1', title: 'Look for the bug', status: 'running', toolId: 'toolu_b1', at: T + 10 });
  c.fire({ type: 'subagent', childId: 'toolu_b1', title: 'Look for the bug', status: 'done', toolId: 'toolu_b1', summary: 'REPORT-OK', at: T + 3000 });
  c.fire({ type: 'subagent', childId: 'toolu_b1', title: 'Look for the bug', status: 'done', toolId: 'toolu_b1', at: T + 3500 });
  const b1 = manager.snapshot(A).ended.find((b) => b.id === 'toolu_b1');
  assert.deepEqual([b1.summary, b1.endedAt], ['REPORT-OK', T + 3000], 'a later end without a report keeps the report');
});

test('one started again runs, and leaves the ended ones', async () => {
  const { manager, c } = await open('claude');
  c.fire({ type: 'subagent', childId: 'toolu_f1', title: 'List', status: 'running', toolId: 'toolu_f1', at: T + 1 });
  c.fire({ type: 'subagent', childId: 'toolu_f1', title: 'List', status: 'done', toolId: 'toolu_f1', at: T + 2000 });
  c.fire({ type: 'subagent', childId: 'toolu_f1', title: 'List', status: 'running', toolId: 'toolu_f1', at: T + 3000 });
  const s = manager.snapshot(A);
  assert.deepEqual([s.background.map((b) => b.id), 'ended' in s, s.activity], [['toolu_f1'], false, 'background']);
});

test('a Claude Code conversation opened again keeps the subagents that ended in the events it gave so far', async () => {
  const saved = { events: [
    { type: 'turnStart', turnId: 't1', at: T },
    { type: 'subagent', childId: 'toolu_f1', title: 'List expense files', status: 'running', toolId: 'toolu_f1', startedAt: T + 10, at: T + 10 },
    { type: 'subagent', childId: 'toolu_f1', title: 'List expense files', status: 'done', toolId: 'toolu_f1', startedAt: T + 10, tokens: 13700, at: T + 45010 },
    { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: T + 46000 },
  ] };
  const { manager } = await open('claude', { saved });
  const s = manager.snapshot(A);
  assert.deepEqual(s.ended.map((b) => [b.id, b.since, b.endedAt, b.tokens]), [['toolu_f1', T + 10, T + 45010, 13700]]);
  assert.equal(mapOf(s, null).shown, true, 'its map, and so its pill, is there');
});

test('another engine\'s conversation keeps only the background subagents that ended with a report', async () => {
  for (const engine of ['opencode', 'codex', undefined]) {
    const { manager, c } = await open(engine);
    c.fire({ type: 'subagent', childId: 'toolu_f1', title: 'List', status: 'running', toolId: 'toolu_f1', at: T + 1 });
    c.fire({ type: 'subagent', childId: 'toolu_f1', title: 'List', status: 'done', toolId: 'toolu_f1', at: T + 2000 });
    const s = manager.snapshot(A);
    assert.equal('ended' in s, false, `${engine || 'no engine'}: one without a report is not kept`);
    assert.equal(mapOf(s, null), NO_MAP, `${engine || 'no engine'}: and there is no map`);
  }
});

test("on a Claude Code page the pill's dot once nothing runs is the quiet ink at three quarters, as the panel's idle dot", () => {
  const css = require('fs').readFileSync(require('path').join(__dirname, '../../media/claude-map-states.css'), 'utf8');
  const sel = 'body[data-agent="Claude Code"] #background[data-dot="idle"] > summary::before';
  const at = css.indexOf(sel);
  assert.ok(at >= 0, 'the rule is there, for a Claude Code page only');
  const body = css.slice(css.indexOf('{', at) + 1, css.indexOf('}', at));
  assert.match(body, /background:\s*var\(--cc-quiet\)/);
  assert.match(body, /opacity:\s*\.75/);
});
