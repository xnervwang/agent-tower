// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * OpenCode that exits while conversations are open here starts again on its own, sooner after one that ran a while
 * than after one that did not: the wait doubles after each start that did not last, up to a most. One the engine
 * stopped itself, or that exits with no conversation open, does not. A turn whose OpenCode does not finish starting
 * ends as not started, and its message goes back to the page's message box.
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
const vm = require('../../src/ui/view-model');
const { fakePid } = require('../../../test/lib/fake-pids');

const V2 = { major: 2, minor: 4, patch: 1, text: '2.4.1' };
const CWD = '/work/project';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(cond, what) {
  for (let i = 0; i < 500; i++) { if (cond()) return; await sleep(10); }
  throw new Error(`timed out waiting for ${what}`);
}

function fakeAcp(n, { answersInit = true, exitsAfterInit = false, lists = false } = {}) {
  const child = new EventEmitter();
  child.stdin = new PassThrough();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  child.pid = fakePid(n);
  child.exitCode = null;
  child.signalCode = null;
  const got = [];
  const send = (m) => { if (child.exitCode === null) child.stdout.write(`${JSON.stringify(m)}\n`); };
  const reply = (id, result) => send({ jsonrpc: '2.0', id, result });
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
      const p = msg.params || {};
      if (msg.method === 'initialize') {
        if (!answersInit) continue;
        reply(msg.id, { protocolVersion: 1, agentCapabilities: { loadSession: true, sessionCapabilities: lists ? { list: {} } : {} } });
        if (exitsAfterInit) exit(1);
      } else if (msg.method === 'session/new') reply(msg.id, { sessionId: 'ses_restartTest0001', configOptions: [] });
      else if (msg.method === 'session/list') reply(msg.id, { sessions: lists ? [{ sessionId: 'ses_restartTest0001', cwd: p.cwd || CWD, title: 'Restart test' }] : [] });
      else if (msg.method === 'session/prompt') {
        send({ jsonrpc: '2.0', method: 'session/update', params: { sessionId: p.sessionId, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'OK.' } } } });
        reply(msg.id, { stopReason: 'end_turn' });
      } else if (msg.id !== undefined) reply(msg.id, {});
    }
  });
  child.stdin.on('finish', () => exit(0));
  return { child, got, exit, initialized: () => got.some((m) => m.method === 'initialize') };
}

function setup(t, { plans = [], ...opts } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-chat-restart-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const agents = [];
  const lines = [];
  const start = () => {
    const a = fakeAcp(agents.length + 1, plans[agents.length] || plans[plans.length - 1] || {});
    agents.push(a);
    return { child: a.child, stderrTail: () => '', args: ['acp'] };
  };
  const oc = opencode.createOpenCode({ root, findOpenCode: () => ({ path: '/fake/bin/opencode', version: V2 }), startAcp: start, idleStopMs: 0,
    execFile: (f, a, o, cb) => cb(new Error('no')), isAlive: () => false, log: (l) => lines.push(l), restartFirstMs: 5, ...opts });
  t.after(() => oc.dispose());
  const waits = () => lines.map((l) => /starting it again in (\d+) ms/.exec(l)).filter(Boolean).map((m) => Number(m[1]));
  return { oc, agents, lines, waits };
}
const exited = (a) => new Promise((r) => { if (a.child.exitCode !== null) setImmediate(r); else a.child.once('exit', () => setImmediate(r)); });

test('OpenCode that exits while a conversation is open starts again on its own, before any message', async (t) => {
  const { oc, agents } = setup(t);
  const conv = await oc.createSession(CWD);
  agents[0].exit(143);
  await until(() => agents.length === 2 && agents[1].initialized(), 'OpenCode started again');
  assert.equal(agents.flatMap((a) => a.got).filter((m) => m.method === 'session/prompt').length, 0);
  const end = await conv.send('Still there?');
  assert.equal(end && end.reason, 'endTurn');
  assert.equal(agents.length, 2, 'the message goes to the one started again');
});

test('the wait doubles after each start that did not last, up to the most, and starts at the first again after one that did', async (t) => {
  let clock = 1000;
  const { oc, agents, waits } = setup(t, { plans: [{}, { exitsAfterInit: true }], restartMostMs: 40, stableMs: 60000, now: () => clock });
  await oc.createSession(CWD);
  agents[0].exit(143);
  await until(() => waits().length >= 6, 'six restarts');
  assert.deepEqual(waits().slice(0, 6), [5, 10, 20, 40, 40, 40]);
});

test('after one that lasted, the wait is the first again', async (t) => {
  let clock = 1000;
  const { oc, agents, waits } = setup(t, { plans: [{}, { exitsAfterInit: true }, {}], stableMs: 60000, now: () => clock });
  await oc.createSession(CWD);
  agents[0].exit(143);
  await until(() => agents.length === 3 && agents[2].initialized(), 'the third OpenCode');
  await until(() => waits().length === 2, 'two waits');
  clock += 60000;
  agents[2].exit(143);
  await until(() => waits().length === 3, 'a third wait');
  assert.deepEqual(waits(), [5, 10, 5]);
});

test('no new OpenCode when none of the conversations is open, or when the engine stopped it itself', async (t) => {
  const { oc, agents, lines } = setup(t);
  const conv = await oc.createSession(CWD);
  await oc.restart({});
  await exited(agents[0]);
  assert.equal(lines.some((l) => /starting it again/.test(l)), false, 'a restart for new settings starts it with the next message');
  await conv.send('Hello.');
  conv.dispose();
  agents[1].exit(143);
  await exited(agents[1]);
  assert.equal(lines.some((l) => /starting it again/.test(l)), false, 'no conversation open');
  assert.equal(agents.length, 2);
});

test('listing the conversations, as each window does about once a minute, neither keeps OpenCode with no conversation open from stopping nor starts it again', async (t) => {
  const { oc, agents } = setup(t, { plans: [{ lists: true }], idleStopMs: 40 });
  const conv = await oc.createSession(CWD);
  const id = conv.id;
  conv.dispose();
  const gone = () => agents[0].child.exitCode !== null;
  /* A listing every few milliseconds, far more often than idleStopMs: each used to put the stop off again. */
  let listings = 0;
  while (!gone() && listings < 400) {
    await oc.listSessions({ cwd: CWD });
    listings += 1;
    await sleep(5);
  }
  assert.equal(gone(), true, `OpenCode stopped while the conversations were listed ${listings} times`);
  await exited(agents[0]);
  const rows = await oc.listSessions({ cwd: CWD });
  assert.equal(agents.length, 1, 'a listing after the stop does not start OpenCode again');
  assert.deepEqual(rows.map((r) => r.id), [id], 'it answers with what the last listing of the folder returned');
  const again = await oc.openSession(id, { cwd: CWD });
  assert.equal(agents.length, 2, 'opening a conversation starts OpenCode');
  again.dispose();
});

test('the start a turn waits for may take minutes', () => {
  assert.equal(opencode.INITIALIZE_TIMEOUT_MS >= 180000, true);
});

test('a turn whose OpenCode does not finish starting ends as not started, and its words go back to the message box', async (t) => {
  const { oc, agents } = setup(t, { plans: [{}, { answersInit: false }], initializeTimeoutMs: 50, restartFirstMs: 60000 });
  const conv = await oc.createSession(CWD);
  await oc.restart({});
  await exited(agents[0]);
  const events = [];
  conv.on((ev) => events.push(ev));
  const end = await conv.send('Hello there');
  assert.deepEqual([end.reason, end.error.kind], ['error', 'notStarted']);
  assert.match(end.error.message, /^OpenCode did not start: initialize timed out after 0s/);
  await until(() => events.some((e) => e.type === 'userMessageWithdrawn'), 'the message withdrawn');
  const shown = events.find((e) => e.type === 'userMessage');
  const gone = events.find((e) => e.type === 'userMessageWithdrawn');
  assert.deepEqual(gone, { type: 'userMessageWithdrawn', messageId: shown.messageId, reason: 'unsent' });
  assert.equal(shown.ownId, true);
  /* The page: the row goes and its words come back. */
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'opencode' });
  for (const ev of events.filter((e) => e.type !== 'userMessageWithdrawn')) s = vm.reduce(s, ev);
  assert.deepEqual(vm.withdrawnOf(s, gone), { kind: 'shown', id: s.items.find((i) => i.kind === 'user').id, text: 'Hello there', typed: true, queued: false });
  s = vm.reduce(s, gone);
  assert.equal(s.items.find((i) => i.kind === 'user').hidden, true);
});
