// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A permission request a Claude Code background subagent makes outlives the turn of the conversation that started it,
 * as on the Claude Code panel: Claude Code sends the subagent's request and the end of the main turn in either order,
 * and in both the request can still be answered once the turn has ended, its subagent's card says Needs input, and
 * the map pill says an agent waits for a permission. A request of the conversation's own call still ends with its turn.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model');
const C = require('../../media/composer');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');

const START = [
  { type: 'ui.agent', engine: 'claude' },
  { type: 'turnStart', turnId: 't1', at: 1000 },
  { type: 'toolCall', id: 'ag1', name: 'Agent', input: { description: 'asker', prompt: 'Run touch', subagent_type: 'general-purpose', run_in_background: true }, at: 1100 },
  { type: 'toolResult', id: 'ag1', content: 'Async agent launched successfully.', at: 1150 },
];
const STEP = { type: 'subagent', childId: 'ag1', title: 'asker', status: 'running', toolId: 'ag1', event: { type: 'toolCall', id: 'sb1', name: 'Bash', input: { command: 'touch asked-by-sub.txt' } } };
const REPLY = { type: 'text', delta: 'W1DONE', at: 1200 };
const ASK = { type: 'permission', requestId: 'p1', toolId: 'sb1', request: { kind: 'command', tool: 'Bash', summary: 'touch asked-by-sub.txt', command: 'touch asked-by-sub.txt' } };
const END = { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 1300 };

const ask = (s, id = 'p1') => s.items.find((i) => i.kind === 'permission' && i.requestId === id);
const run = (evs) => vm.reduceAll([...START, ...evs], vm.initialState(), 2000);

test("a background subagent's request that comes before the main turn ends can still be answered after it", () => {
  const s = run([STEP, REPLY, ASK, END]);
  assert.equal(ask(s).decision, null, 'not The turn ended before an answer');
  assert.deepEqual(Object.keys(s.pending), ['p1']);
  assert.deepEqual(ask(s).subagent, { childId: 'ag1', title: 'asker' }, 'the request names its subagent, for its card');
  assert.equal(vm.toView(s).head.status, 'waiting', 'the conversation waits for the answer');
  const answered = vm.reduce(s, { type: 'permissionSettled', requestId: 'p1', decision: 'allowOnce' }, 2100);
  assert.equal(ask(answered).decision, 'allowOnce');
  assert.equal(vm.toView(answered).head.status, 'idle');
});

test('one that comes after the main turn ended can be answered as well', () => {
  const s = run([STEP, REPLY, END, ASK]);
  assert.equal(ask(s).decision, null);
  assert.deepEqual(ask(s).subagent, { childId: 'ag1', title: 'asker' });
});

test("one for a call of the subagent's whose step has not come yet is kept, and names the subagent once the step comes", () => {
  let s = run([REPLY, ASK, END]);
  assert.equal(ask(s).decision, null, 'a call the log does not hold is not the conversation\'s own');
  assert.equal(ask(s).subagent, undefined);
  s = vm.reduce(s, STEP, 1400);
  assert.deepEqual(ask(s).subagent, { childId: 'ag1', title: 'asker' });
});

test("a request of the conversation's own call still ends with its turn", () => {
  const s = run([
    { type: 'toolCall', id: 'm1', name: 'Bash', input: { command: 'ls' }, at: 1200 },
    { type: 'permission', requestId: 'p2', toolId: 'm1', request: { kind: 'command', tool: 'Bash', summary: 'ls', command: 'ls' } },
    { type: 'permission', requestId: 'p3', request: { kind: 'command', tool: 'Bash', summary: 'pwd', command: 'pwd' } },
    STEP, ASK, END,
  ]);
  assert.deepEqual(['p1', 'p2', 'p3'].map((id) => ask(s, id).decision), [null, 'cancelled', 'cancelled']);
  assert.deepEqual(Object.keys(s.pending), ['p1']);
});

test("on a page of another agent every request still ends with the turn", () => {
  const s = vm.reduceAll([{ type: 'ui.agent', engine: 'codex' }, { type: 'turnStart', turnId: 't1', at: 1000 },
    { type: 'permission', requestId: 'p1', toolId: 'elsewhere', request: { kind: 'command', tool: 'shell', summary: 'ls', command: 'ls' } }, END], vm.initialState(), 2000);
  assert.equal(ask(s).decision, 'cancelled');
});

test('the map pill says an agent waits for a permission while the conversation waits, whatever the host last said', () => {
  const host = { type: 'agentMap', shown: true, me: { title: 'T', dot: 'background' }, background: [], detached: [], runs: [],
    subagents: [{ kind: 'subagent', key: 'ag1', title: 'asker', startMs: 1 }] };
  assert.equal(C.claudePillTip(C.pillMap(host, 0, { status: 'idle' })), 'Agents are working · Click to open the agent map');
  const waits = C.pillMap(host, 0, { status: 'waiting' });
  assert.equal(C.mapDot(waits, 0), 'waiting');
  assert.equal(C.claudePillTip(waits), 'An agent is waiting for your permission · Click to open the agent map');
  assert.equal(host.me.dot, 'background', "the host's map is left as it is");
  assert.equal(C.pillMap(host, 0, { status: 'working' }), host);
  assert.match(PAGE, /const waitsChanged = \(h\.status === 'waiting'\) !== headWaits;\n\s*headWaits = h\.status === 'waiting';\n\s*if \(C\.inTurnOf\(h\) !== inTurn \|\| \(inTurn && !agentMap\)\) \{ inTurn = C\.inTurnOf\(h\); drawMap\(\); \}\n\s*else if \(waitsChanged\) drawMap\(\);/,
    'the page draws the pill again when the conversation starts or stops waiting');
});
