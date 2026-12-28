// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The two parts of the OpenCode engine the Antigravity engine runs on: the transport (src/opencode/client.js), whose
 * errors name the program it was given as `label`, and the event mapper (src/opencode/mapper.js), whose `dialect`
 * 'antigravity' leaves out what only OpenCode sends. Without either, OpenCode's engine gets what it always got: the
 * errors' words, and for the updates only OpenCode sends the events recorded in fixtures/opencode-only-updates.json
 * from the mapper before it had a dialect. test/opencode/ holds the rest of OpenCode's behaviour.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');
const { createConnection } = require('../../src/opencode/client');
const { createMapper } = require('../../src/opencode/mapper');
const RECORDED = require('./fixtures/opencode-only-updates.json');

function pipePair() {
  const child = new EventEmitter();
  child.stdin = new PassThrough();
  child.stdout = new PassThrough();
  child.stdin.resume();
  return child;
}

const clock = () => { let t = 1000; return () => (t += 10); };

/* The errors a connection to `child` gives: a request cut off by the program's exit, requests after it, and a program
   that could not start. */
async function errorsOf(opts) {
  const child = pipePair();
  const conn = createConnection(child, opts);
  const waiting = conn.request('session/prompt', {}, { timeoutMs: 0 });
  child.emit('exit', 1, null);
  const said = [];
  for (const p of [waiting, conn.request('session/list', {}), conn.expect(7, 'session/prompt')]) {
    try { await p; said.push(''); } catch (e) { said.push(e.message); }
  }
  const other = pipePair();
  createConnection(other, { ...opts, onExit: (info) => said.push(info.message) });
  other.emit('error', new Error('spawn ENOENT'));
  return said;
}

test('without a label the transport\'s errors read as they always have', async () => {
  assert.deepEqual(await errorsOf({}), ['OpenCode exited (code 1)', 'OpenCode is not running', 'OpenCode is not running', 'OpenCode could not run: spawn ENOENT']);
});

test('the transport names the program it was given in its errors', async () => {
  assert.deepEqual(await errorsOf({ label: 'Antigravity' }),
    ['Antigravity exited (code 1)', 'Antigravity is not running', 'Antigravity is not running', 'Antigravity could not run: spawn ENOENT']);
});

test("a write to a closed input says the program's name", async () => {
  const child = pipePair();
  child.stdin.write = () => { throw new Error('EPIPE'); };
  const conn = createConnection(child, { label: 'Antigravity' });
  await assert.rejects(conn.request('initialize', {}), (e) => e.message === 'Antigravity is not running');
});


test('without a dialect the mapper gives the updates only OpenCode sends the events it always gave them', () => {
  const live = createMapper({ now: clock() });
  const liveEvents = live.begin('t1', 'go', 500);
  for (const u of RECORDED.live.updates) liveEvents.push(...live.update(u));
  liveEvents.push(...live.end({ stopReason: 'end_turn' }));
  assert.deepEqual(liveEvents, RECORDED.live.events);
  const replay = createMapper({ now: clock() });
  replay.replayStart();
  const replayEvents = [];
  for (const u of RECORDED.replay.updates) replayEvents.push(...replay.update(u));
  replayEvents.push(...replay.replayEnd());
  assert.deepEqual(replayEvents, RECORDED.replay.events);
  /* What the recording holds: each of the parts the other dialect leaves out. */
  const all = [...RECORDED.live.events, ...RECORDED.replay.events];
  assert.equal(all.filter((e) => e.type === 'retry').length, 2);
  assert.deepEqual(all.filter((e) => e.type === 'title').map((e) => e.title), ['Fix the test']);
  assert.equal(all.filter((e) => e.type === 'question').length, 2);
  assert.equal(all.filter((e) => e.type === 'userMessage' && e.synthetic === true).length, 2);
  assert.ok(all.some((e) => Array.isArray(e.attachments) && e.attachments.some((a) => a.kind === 'selection')));
  const results = RECORDED.live.events.filter((e) => e.type === 'toolResult');
  assert.deepEqual(results.map((e) => [e.id, e.display.exitCode, e.display.created, e.display.childId]),
    [['c1', 1, undefined, undefined], ['c2', 0, undefined, undefined], ['c3', undefined, true, undefined], ['c4', undefined, undefined, 'ses_child00000001']]);
  assert.deepEqual(all.filter((e) => e.outcome === 'declined').map((e) => e.id), ['d1', 'd2']);
});

/* The same session/update payloads mapped live in each dialect. */
function live(dialect, updates) {
  const m = createMapper({ now: clock(), ...(dialect ? { dialect } : {}) });
  const out = m.begin('t1', 'go', 500);
  for (const u of updates) out.push(...m.update(u));
  out.push(...m.end({ stopReason: 'end_turn' }));
  return out;
}

/* And replayed. */
function replayed(dialect, updates) {
  const m = createMapper({ now: clock(), ...(dialect ? { dialect } : {}) });
  m.replayStart();
  const out = [];
  for (const u of updates) out.push(...m.update(u));
  out.push(...m.replayEnd());
  return out;
}

test("OpenCode's retry notice and placeholder title are OpenCode's alone", () => {
  const updates = [
    { sessionUpdate: 'session_info_update', _meta: { 'opencode/retry': { attempt: 1, error: { message: 'overloaded', status: 529 } } } },
    { sessionUpdate: 'session_info_update', title: 'New session - 2026-03-01T10:00:00.000Z' },
  ];
  const oc = live(undefined, updates);
  assert.equal(oc.filter((e) => e.type === 'retry').length, 1);
  assert.equal(oc.filter((e) => e.type === 'title').length, 0, "OpenCode's placeholder title is not shown");
  const ag = live('antigravity', updates);
  assert.equal(ag.filter((e) => e.type === 'retry').length, 0);
  assert.deepEqual(ag.filter((e) => e.type === 'title').map((e) => e.title), ['New session - 2026-03-01T10:00:00.000Z']);
});

test("OpenCode's question tool gets no settled form in a replay of the other dialect", () => {
  const input = { questions: [{ question: 'Which colour?', header: 'Colour', options: [{ label: 'Blue' }, { label: 'Red' }] }] };
  const updates = [
    { sessionUpdate: 'user_message_chunk', messageId: 'u1', content: { type: 'text', text: 'ask me' } },
    { sessionUpdate: 'tool_call', toolCallId: 'c1', name: 'question', status: 'pending', rawInput: input },
    { sessionUpdate: 'tool_call_update', toolCallId: 'c1', status: 'completed', rawOutput: { metadata: { answers: [['Blue']] } } },
  ];
  assert.equal(replayed(undefined, updates).filter((e) => e.type === 'question').length, 1);
  const ag = replayed('antigravity', updates);
  assert.deepEqual(ag.map((e) => e.type), ['turnStart', 'userMessage', 'toolCall', 'toolResult', 'turnEnd']);
});

test("a user chunk that starts with OpenCode's <system-update> is the user's own text in the other dialect", () => {
  const updates = [
    { sessionUpdate: 'user_message_chunk', messageId: 'u1', content: { type: 'text', text: '<system-update> a note </system-update>' } },
    { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'ok' } },
  ];
  const oc = replayed(undefined, updates).filter((e) => e.type === 'userMessage');
  assert.deepEqual(oc.map((e) => e.synthetic === true), [true]);
  const ag = replayed('antigravity', updates).filter((e) => e.type === 'userMessage');
  assert.deepEqual(ag.map((e) => [e.text, e.synthetic === true]), [['<system-update> a note </system-update>', false]]);
});

test("OpenCode's inline lines for a selection stay in the replayed text of the other dialect", () => {
  const text = 'look at this\n[/work/project/a.js:3]\nconst a = 1;';
  const updates = [
    { sessionUpdate: 'user_message_chunk', messageId: 'u1', content: { type: 'text', text } },
    { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'ok' } },
  ];
  const oc = replayed(undefined, updates).find((e) => e.type === 'userMessage');
  assert.equal(oc.text, 'look at this');
  assert.equal(oc.attachments[0].kind, 'selection');
  const ag = replayed('antigravity', updates).find((e) => e.type === 'userMessage');
  assert.equal(ag.text, text);
  assert.equal('attachments' in ag, false);
});

test("OpenCode's tool result metadata and its bash and shell names count in its dialect alone", () => {
  const updates = [
    { sessionUpdate: 'tool_call', toolCallId: 'c1', name: 'bash', title: 'false', kind: 'other', status: 'pending', rawInput: { command: 'false' } },
    { sessionUpdate: 'tool_call_update', toolCallId: 'c1', status: 'completed', content: [], rawOutput: { output: '', metadata: { exit: 1 } } },
    { sessionUpdate: 'tool_call', toolCallId: 'c2', name: 'write', kind: 'edit', status: 'pending', rawInput: { filePath: '/w/new.txt' } },
    { sessionUpdate: 'tool_call_update', toolCallId: 'c2', status: 'completed', content: [], rawOutput: { metadata: { exists: false } } },
    { sessionUpdate: 'tool_call', toolCallId: 'c3', name: 'task', kind: 'other', status: 'pending', rawInput: { description: 'look' } },
    { sessionUpdate: 'tool_call_update', toolCallId: 'c3', status: 'completed', content: [], rawOutput: { metadata: { sessionID: 'ses_child00000001' } } },
  ];
  const results = (evs) => Object.fromEntries(evs.filter((e) => e.type === 'toolResult').map((e) => [e.id, e]));
  const oc = results(live(undefined, updates));
  assert.equal(oc.c1.display.exitCode, 1);
  assert.equal(oc.c1.isError, true);
  assert.equal(oc.c2.display.created, true);
  assert.equal(oc.c3.display.childId, 'ses_child00000001');
  const ag = results(live('antigravity', updates));
  assert.equal('exitCode' in ag.c1.display, false);
  assert.equal(ag.c1.isError, false);
  assert.equal('created' in ag.c2.display, false);
  assert.equal('childId' in ag.c3.display, false);
});

test("OpenCode's words for a declined call mark a replayed result declined in its dialect alone", () => {
  const updates = [
    { sessionUpdate: 'user_message_chunk', messageId: 'u1', content: { type: 'text', text: 'run it' } },
    { sessionUpdate: 'tool_call', toolCallId: 'c1', title: 'ls', kind: 'execute', status: 'pending', rawInput: { command: 'ls' } },
    { sessionUpdate: 'tool_call_update', toolCallId: 'c1', status: 'failed', rawOutput: { error: 'The user declined this tool call' } },
  ];
  assert.equal(replayed(undefined, updates).find((e) => e.type === 'toolResult').outcome, 'declined');
  assert.equal('outcome' in replayed('antigravity', updates).find((e) => e.type === 'toolResult'), false);
});

test('the mapper knows the two dialects, and maps what they share the same: text, thinking, tools, usage and the end of the turn', () => {
  assert.throws(() => createMapper({ dialect: 'gemini' }), /dialect/);
  const updates = [
    { sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: 'thinking' } },
    { sessionUpdate: 'tool_call', toolCallId: 'c1', title: 'Read a.js', kind: 'read', status: 'in_progress', rawInput: { path: '/w/a.js' } },
    { sessionUpdate: 'tool_call_update', toolCallId: 'c1', status: 'completed', content: [{ type: 'content', content: { type: 'text', text: 'body' } }] },
    { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'done' } },
    { sessionUpdate: 'usage_update', used: 1200, size: 100000 },
  ];
  const strip = (evs) => evs.map((e) => { const { at, durationMs, ...rest } = e; return rest; });
  assert.deepEqual(strip(live('antigravity', updates)), strip(live(undefined, updates)));
});
