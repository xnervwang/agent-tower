// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation that counts as busy because a word of OpenCode's never came: a turn OpenCode began itself with a tool
 * call whose end never came, a turn whose prompt is never answered, a subagent whose last status never came, a command
 * in the background whose process ended while no turn ran. Once it has heard nothing for quietStallMs, OpenCode's own
 * record of its sessions (`opencode api session.list`, here the stand-in's answer to execFile) says whether the turn or
 * subagent is over, and it ends here when so; a command's process gone is found without a turn. A record that says the
 * session is busy, or one that went idle before the turn began, ends nothing, nor does anything end while a permission
 * request waits for the user; OpenCode 1, which keeps no such record, is not asked for one. A turn taken on from an
 * earlier host ends the same way. The stand-in `opencode acp` runs in this process; ids are made up.
 */
const nodeTest = require('node:test');
const test = (name, fn) => nodeTest(name, { timeout: 15000 }, fn);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');
const opencode = require('../../src/opencode');
const { fakePid } = require('../../../test/lib/fake-pids');

const V2 = { major: 2, minor: 4, patch: 1, text: '2.4.1' };
const V1 = { major: 1, minor: 14, patch: 0, text: '1.14.0' };
const CWD = '/work/project';
const SID = 'ses_quietBusyTest01';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(cond, what, ms = 5000) {
  const end = Date.now() + ms;
  for (;;) { if (cond()) return; if (Date.now() > end) throw new Error(`timed out waiting for ${what}`); await sleep(10); }
}

/* A stand-in `opencode acp` whose prompts wait until released (`hold`) or answer at once with what `reply` gives;
   push(msg) writes any message of its own. */
function fakeAcp(n, { hold = false, reply = null } = {}) {
  const child = new EventEmitter();
  child.stdin = new PassThrough();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  child.pid = fakePid(n);
  child.exitCode = null;
  child.signalCode = null;
  const got = [];
  const held = [];
  const push = (m) => { if (child.exitCode === null) child.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...m })}\n`); };
  const answer = (id, result) => push({ id, result });
  const alive = setInterval(() => {}, 1 << 30);
  const exit = (code = 143) => {
    if (child.exitCode !== null) return;
    clearInterval(alive);
    child.exitCode = code;
    setImmediate(() => { child.stdout.end(); child.emit('exit', code, null); });
  };
  child.kill = () => { exit(143); return true; };
  let buf = '';
  child.stdin.setEncoding('utf8');
  child.stdin.on('data', (d) => {
    buf += d;
    for (let i = buf.indexOf('\n'); i >= 0; i = buf.indexOf('\n')) {
      const msg = JSON.parse(buf.slice(0, i));
      buf = buf.slice(i + 1);
      got.push(msg);
      if (msg.method === 'initialize') answer(msg.id, { protocolVersion: 1, agentCapabilities: { loadSession: true, sessionCapabilities: {} } });
      else if (msg.method === 'session/new') answer(msg.id, { sessionId: SID, configOptions: [] });
      else if (msg.method === 'session/prompt') {
        if (hold) held.push(msg.id);
        else {
          for (const u of (reply ? reply() : [])) push({ method: 'session/update', params: { sessionId: SID, update: u } });
          answer(msg.id, { stopReason: 'end_turn' });
        }
      } else if (msg.id !== undefined && msg.method) answer(msg.id, {});
    }
  });
  child.stdin.on('finish', () => exit(0));
  return { child, got, push, exit, prompted: () => got.some((m) => m.method === 'session/prompt'), answers: () => got.filter((m) => !m.method && m.id !== undefined) };
}

/* An engine on the stand-in, whose record of the sessions (execFile `api session.list`) is what `records()` gives:
   [{ id, busy, idle }] with times in ms; `version` the OpenCode it is. */
function setup(t, { plan = {}, records = () => [], alive = new Set(), version = V2 } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-chat-quiet-busy-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const agents = [];
  const lines = [];
  const reads = [];
  const startAcp = () => {
    const a = fakeAcp(agents.length + 1, plan);
    agents.push(a);
    return { child: a.child, stderrTail: () => '', args: ['acp'] };
  };
  const execFile = (file, args, o, cb) => {
    if (args.includes('session.list')) {
      reads.push(Date.now());
      const data = records().map((r) => ({ id: r.id, directory: CWD, time: { created: 1, updated: 1, busy: r.busy, idle: r.idle } }));
      setImmediate(() => cb(null, JSON.stringify({ data }), ''));
      return;
    }
    setImmediate(() => cb(new Error('not here')));
  };
  const oc = opencode.createOpenCode({ root, findOpenCode: () => ({ path: '/fake/bin/opencode', version }), startAcp, idleStopMs: 0, baseEnv: () => ({ PATH: '/usr/bin' }),
    execFile, isAlive: (pid) => alive.has(pid), log: (l) => lines.push(l), quietCheckMs: 30, quietStallMs: 150, ownQuietMs: 60000, ownAfterTextMs: 60000 });
  t.after(() => oc.dispose());
  return { oc, agents, lines, reads };
}
const update = (u) => ({ method: 'session/update', params: { sessionId: SID, update: u } });
const openTool = (callId) => update({ sessionUpdate: 'tool_call', toolCallId: callId, title: 'bash', kind: 'execute', status: 'in_progress', rawInput: { command: 'make' } });
const busyNow = (conv) => !!(conv.running || conv.own || conv.worksNow());

test('a turn OpenCode began itself whose tool call never says it ended ends once the record says the session went idle', async (t) => {
  let idleAt = 0;
  const { oc, agents, lines } = setup(t, { records: () => [{ id: SID, busy: 1000, idle: idleAt }] });
  const conv = await oc.createSession(CWD);
  const ends = [];
  conv.on((ev) => { if (ev.type === 'turnEnd') ends.push(ev); });
  agents[0].push(openTool('call_never_ends'));
  await until(() => conv.own, 'the turn OpenCode began');
  await sleep(300);
  assert.equal(busyNow(conv), true, 'while the record has no idle time after the turn began, the turn goes on');
  idleAt = Date.now();
  await until(() => !busyNow(conv), 'the turn ended here');
  assert.equal(conv.status, 'idle');
  assert.equal(ends.length, 1);
  assert.ok(lines.some((l) => /record says the turn it began itself/.test(l)), lines.join('\n'));
});

test('a tool call the record says still runs keeps the turn going', async (t) => {
  const { oc, agents, reads } = setup(t, { records: () => [{ id: SID, busy: Date.now(), idle: 1000 }] });
  const conv = await oc.createSession(CWD);
  agents[0].push(openTool('call_long_build'));
  await until(() => conv.own, 'the turn OpenCode began');
  await until(() => reads.length >= 2, 'two looks at the record');
  assert.equal(busyNow(conv), true);
  assert.equal(conv.status, 'working');
});

test('OpenCode 1, which keeps no such record, is not asked for one: its turn goes on as before', async (t) => {
  const { oc, agents, reads, lines } = setup(t, { version: V1, records: () => [{ id: SID, busy: 1000, idle: Date.now() }] });
  const conv = await oc.createSession(CWD);
  agents[0].push(openTool('call_on_one'));
  await until(() => conv.own, 'the turn OpenCode began');
  await sleep(500);
  assert.equal(reads.length, 0, 'no `api session.list` on OpenCode 1');
  assert.equal(busyNow(conv), true);
  assert.ok(!lines.some((l) => /record of its sessions/.test(l)), lines.join('\n'));
});

test('a permission request waiting for the user keeps the turn going, whatever the record says', async (t) => {
  const { oc, agents, reads } = setup(t, { records: () => [{ id: SID, busy: 1000, idle: Date.now() }] });
  const conv = await oc.createSession(CWD);
  agents[0].push(openTool('call_asks'));
  agents[0].push({ id: 900, method: 'session/request_permission', params: { sessionId: SID, toolCall: { toolCallId: 'call_asks', title: 'make' },
    options: [{ optionId: 'once', kind: 'allow_once', name: 'Allow once' }, { optionId: 'no', kind: 'reject_once', name: 'Reject' }] } });
  await until(() => conv.status === 'waiting', 'the request');
  await sleep(500);
  assert.equal(conv.status, 'waiting', 'still waiting for the answer');
  assert.equal(busyNow(conv), true);
  assert.equal(reads.length, 0, 'the record is not read while the user is asked');
});

test('a turn whose prompt is never answered ends once the record says the session went idle after the prompt was sent', async (t) => {
  let idleAt = 0;
  const { oc, agents } = setup(t, { plan: { hold: true }, records: () => [{ id: SID, busy: 1000, idle: idleAt }] });
  const conv = await oc.createSession(CWD);
  const turn = conv.send('Build it');
  await until(() => agents[0].prompted(), 'the prompt');
  await sleep(300);
  assert.equal(busyNow(conv), true, 'a record from before the prompt ends nothing');
  idleAt = Date.now();
  const end = await turn;
  assert.equal(end && end.reason, 'endTurn');
  assert.equal(busyNow(conv), false);
});

test('a subagent whose last status never came is done once the record says its session went idle', async (t) => {
  let childIdle = 0;
  const { oc, agents } = setup(t, { plan: { reply: () => [] }, records: () => [{ id: SID, busy: 1000, idle: Date.now() }, { id: 'ses_quietBusyChild1', busy: 1000, idle: childIdle }] });
  const conv = await oc.createSession(CWD);
  const pending = [];
  conv.on((ev) => { if (ev.type === 'pending') pending.push(ev.items.length); });
  agents[0].push({ method: 'opencode/session/child_update', params: { rootSessionId: SID, parentSessionId: SID, childSessionId: 'ses_quietBusyChild1', type: 'status', status: 'running', title: 'Look' } });
  await until(() => conv.worksNow(), 'the subagent running');
  await sleep(300);
  assert.equal(conv.worksNow(), true);
  childIdle = Date.now();
  await until(() => !conv.worksNow(), 'the subagent done');
  assert.equal(pending[pending.length - 1], 0, 'the pending list empties');
});

test('a command in the background whose process ended while no turn runs is found done', async (t) => {
  const alive = new Set([4321]);
  const { oc, reads } = setup(t, { alive, plan: { reply: () => [
    { sessionUpdate: 'tool_call', toolCallId: 'call_bg', title: 'bash', kind: 'execute', status: 'in_progress', rawInput: { command: 'sleep 600' } },
    { sessionUpdate: 'tool_call_update', toolCallId: 'call_bg', status: 'completed', rawOutput: { output: '', metadata: { shellID: 'shell_1', pid: 4321, status: 'running' } } },
  ] } });
  const conv = await oc.createSession(CWD);
  const end = await conv.send('Start it in the background');
  assert.equal(end && end.reason, 'endTurn');
  assert.equal(conv.worksNow(), true, 'the command runs after the turn');
  /* On a loaded machine the turn itself can stay quiet for longer than quietStallMs and have the record read while it
     runs; what is checked here is that, with the turn over, the command alone does not. */
  const readsAfterTurn = reads.length;
  await sleep(400);
  assert.equal(conv.worksNow(), true, 'while its process runs, it runs');
  assert.equal(reads.length, readsAfterTurn, 'a command in the background is looked for by its process: the record is not read for it');
  alive.delete(4321);
  await until(() => !conv.worksNow(), 'the command found done');
});

test('a turn taken on from an earlier host whose prompt is never answered ends once the record says the session went idle after it was sent', async (t) => {
  let idleAt = 0;
  const { oc } = setup(t, { records: () => [{ id: SID, busy: 1000, idle: idleAt }] });
  /* The program the earlier host left, with the checkpoint it wrote: the turn it sent runs (adopt-restart.test.js). */
  const left = fakeAcp(90, { hold: true });
  left.child.kept = { engine: 'opencode', format: 1, offset: 0, nextId: 12, permSeq: 0, turnSeq: 3, found: { path: '/fake/bin/opencode', version: V2 },
    info: { version: V2, agent: null, capabilities: { loadSession: true, sessionCapabilities: {} }, authMethods: [] },
    sessions: { [SID]: { id: SID, cwd: CWD, model: '', effortChoice: '', chosen: [], pendingOptions: [], choiceKept: false, base: null, turnFrom: 0,
      turn: { kind: 'user', turnId: 't3', promptId: 11, text: 'Build it', sentAt: Date.now() - 1000, attachments: [] }, asks: [] } } };
  left.child.follow = () => {};
  left.child.stop = () => left.exit(143);
  const r = await oc.adopt([left.child]);
  assert.equal(r.conversations.length, 1, 'the conversation of the checkpoint is taken on');
  const conv = r.conversations[0].conv;
  const ends = [];
  conv.on((ev) => { if (ev.type === 'turnEnd') ends.push(ev); });
  r.start();
  await until(() => conv.running, 'the turn taken on');
  await sleep(300);
  assert.equal(busyNow(conv), true, 'a record from before the turn was sent ends nothing');
  idleAt = Date.now();
  await until(() => !busyNow(conv), 'the turn ended here');
  assert.deepEqual(ends.map((e) => e.reason), ['endTurn']);
});
