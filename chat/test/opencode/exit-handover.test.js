// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A message sent as OpenCode exits, which OpenCode stopped before it started on (it answers the prompt as cancelled on
 * its way out, or exits without answering), goes to the next OpenCode in the same turn, once; one OpenCode recorded or
 * began on is not sent again. The stand-in for `opencode acp` is told by the test when to go: `dying()` answers each
 * prompt as cancelled and then exits, `hang()` leaves prompts unanswered until the test calls exit().
 */
const nodeTest = require('node:test');
const test = (name, fn) => nodeTest(name, { timeout: 15000 }, fn);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');
const { createOpenCode } = require('../../src/opencode');
const { receive } = require('../../../src/delivery-receipt');
const { fakePid } = require('../../../test/lib/fake-pids');

const V2 = { major: 2, minor: 4, patch: 1, text: '2.4.1' };
const CWD = '/work/project';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(cond, what) {
  for (let i = 0; i < 500; i++) { if (cond()) return; await sleep(10); }
  throw new Error(`timed out waiting for ${what}`);
}

function fakeAcp(n, how = {}) {
  const child = new EventEmitter();
  child.stdin = new PassThrough();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  child.pid = fakePid(n);
  child.exitCode = null;
  child.signalCode = null;
  const got = [];
  let mode = how.mode || 'live';
  let initHeld = how.holdInit ? [] : null;
  const send = (m) => { if (child.exitCode === null) child.stdout.write(`${JSON.stringify(m)}\n`); };
  const reply = (id, result) => send({ jsonrpc: '2.0', id, result });
  const update = (sessionId, u) => send({ jsonrpc: '2.0', method: 'session/update', params: { sessionId, update: u } });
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
        const answer = () => reply(msg.id, { protocolVersion: 1, agentCapabilities: { loadSession: true, sessionCapabilities: {} } });
        if (initHeld) initHeld.push(answer); else answer();
      } else if (msg.method === 'session/new') reply(msg.id, { sessionId: 'ses_exitHandover01', configOptions: [] });
      else if (msg.method === 'session/load') {
        for (const u of how.replay || []) update(p.sessionId, u);
        reply(msg.id, { configOptions: [] });
      } else if (msg.method === 'session/prompt') {
        if (mode === 'dying') { reply(msg.id, { stopReason: 'cancelled' }); exit(143); } else if (mode === 'began') {
          update(p.sessionId, { sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: 'Thinking.' } });
          setImmediate(() => exit(143));
        } else if (mode === 'refuses') {
          send({ jsonrpc: '2.0', id: msg.id, error: { code: -32603, message: 'Internal error: The provided model identifier is invalid.' } });
        } else if (mode === 'live') {
          update(p.sessionId, { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'OK.' } });
          reply(msg.id, { stopReason: 'end_turn' });
        }
      } else if (msg.id !== undefined) reply(msg.id, {});
    }
  });
  child.stdin.on('finish', () => exit(0));
  return {
    child,
    got,
    dying: () => { mode = 'dying'; },
    hang: () => { mode = 'hang'; },
    refuse: () => { mode = 'refuses'; },
    exit,
    releaseInit: () => { const list = initHeld || []; initHeld = null; for (const a of list) a(); },
    prompts: () => got.filter((m) => m.method === 'session/prompt').map((m) => (m.params.prompt || []).map((b) => b.text).join('')),
  };
}

function setup(t, plans = []) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-chat-exit-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const agents = [];
  const start = () => {
    const a = fakeAcp(agents.length + 1, plans[agents.length] || {});
    agents.push(a);
    return { child: a.child, stderrTail: () => '', args: ['acp'] };
  };
  const oc = createOpenCode({ root, findOpenCode: () => ({ path: '/fake/bin/opencode', version: V2 }), startAcp: start, idleStopMs: 0, execFile: (f, a, o, cb) => cb(new Error('no')), isAlive: () => false });
  t.after(() => oc.dispose());
  return { oc, agents };
}

async function conversation(t, plans) {
  const { oc, agents } = setup(t, plans);
  const conv = await oc.createSession(CWD);
  const events = [];
  conv.on((ev) => events.push(ev));
  return { oc, agents, conv, events };
}

test('a message that comes as OpenCode exits, which it answers as cancelled, goes to the next OpenCode in the same turn', async (t) => {
  const { agents, conv, events } = await conversation(t);
  agents[0].dying();
  const got = receive(conv, () => conv.send('From the lead: carry on.'), { engine: 'opencode', text: 'From the lead: carry on.', graceMs: 5000 });
  const end = await got.end;
  assert.equal(end && end.reason, 'endTurn');
  assert.deepEqual(await got.result, { taken: true, how: 'taken' }, 'taken once the next OpenCode began on it');
  assert.deepEqual(agents.map((a) => a.prompts()), [['From the lead: carry on.'], ['From the lead: carry on.']]);
  assert.deepEqual(events.filter((e) => e.type === 'turnStart' || e.type === 'turnEnd' || e.type === 'userMessage').map((e) => e.type), ['turnStart', 'userMessage', 'turnEnd'], 'one turn, the message shown once');
});

test('and one OpenCode exits on without answering goes to the next OpenCode too', async (t) => {
  const { agents, conv } = await conversation(t);
  agents[0].hang();
  const sending = conv.send('Keep going.');
  await until(() => agents[0].prompts().length === 1, 'the prompt');
  agents[0].exit(143);
  const end = await sending;
  assert.equal(end && end.reason, 'endTurn');
  assert.deepEqual(agents.map((a) => a.prompts().length), [1, 1]);
});

test('a message OpenCode began on is not sent again when it exits', async (t) => {
  const { agents, conv } = await conversation(t, [{ mode: 'began' }]);
  const end = await conv.send('Think about it.');
  assert.equal(end && end.reason, 'error');
  assert.equal(agents.slice(1).reduce((n, a) => n + a.prompts().length, 0), 0, 'no later OpenCode got it');
});

test('it goes once more only: when the next OpenCode too exits before taking it, the turn ends as OpenCode stopping', async (t) => {
  const { agents, conv } = await conversation(t, [{}, { mode: 'dying' }]);
  agents[0].dying();
  const got = receive(conv, () => conv.send('Once more.'), { engine: 'opencode', text: 'Once more.', graceMs: 5000, waitMs: 10000 });
  const end = await got.end;
  assert.deepEqual([end && end.reason, end && end.error && end.error.message], ['error', 'OpenCode stopped']);
  assert.equal((await got.result).taken, false, 'whoever handed it on is told it did not arrive');
  assert.equal(agents.slice(2).reduce((n, a) => n + a.prompts().length, 0), 0);
  assert.deepEqual(agents.slice(0, 2).map((a) => a.prompts().length), [1, 1]);
});

test('stopped while it waits for the next OpenCode, the turn ends as stopped and nothing more is sent', async (t) => {
  const { agents, conv } = await conversation(t, [{}, { holdInit: true }]);
  agents[0].dying();
  const sending = conv.send('Wait for me.');
  await until(() => agents.length === 2 && agents[1].got.some((m) => m.method === 'initialize'), 'the next OpenCode starting');
  conv.abort();
  const end = await sending;
  assert.equal(end && end.reason, 'aborted');
  agents[1].releaseInit();
  await sleep(50);
  assert.equal(agents[1].prompts().length, 0);
});

test('the next OpenCode\'s replay ending with the message unanswered says the last one recorded it: not sent again', async (t) => {
  const recorded = [{ sessionUpdate: 'user_message_chunk', messageId: 'msg_exitHandover0001', content: { type: 'text', text: 'Only once.' } }];
  const { agents, conv } = await conversation(t, [{}, { replay: recorded }]);
  agents[0].dying();
  const end = await conv.send('Only once.');
  assert.deepEqual([end && end.reason, end && end.error && end.error.message], ['error', 'OpenCode stopped']);
  assert.equal(agents[1].prompts().length, 0);
});

test('an earlier answered message of the same words in the replay is not this one: it is sent', async (t) => {
  const earlier = [
    { sessionUpdate: 'user_message_chunk', messageId: 'msg_exitHandover0002', content: { type: 'text', text: 'Again.' } },
    { sessionUpdate: 'agent_message_chunk', messageId: 'msg_exitHandover0003', content: { type: 'text', text: 'Done.' } },
  ];
  const { agents, conv } = await conversation(t, [{}, { replay: earlier }]);
  agents[0].dying();
  const end = await conv.send('Again.');
  assert.equal(end && end.reason, 'endTurn');
  assert.equal(agents[1].prompts().length, 1);
});

test('whoever handed a message on hears it was taken once OpenCode began on it, and not taken when OpenCode refused it at once', async (t) => {
  const { agents, conv } = await conversation(t);
  const ok = receive(conv, () => conv.send('First.'), { engine: 'opencode', text: 'First.', graceMs: 5000, waitMs: 10000 });
  assert.deepEqual(await ok.result, { taken: true, how: 'taken' });
  await ok.end;
  agents[0].refuse();
  const no = receive(conv, () => conv.send('Second.'), { engine: 'opencode', text: 'Second.', graceMs: 5000, waitMs: 10000 });
  assert.deepEqual(await no.result, { taken: false, reason: 'the conversation could not start on it: Internal error: The provided model identifier is invalid.' });
});

test('a message whose next OpenCode fails to start after the grace is not taken: arriving late is not arriving', async (t) => {
  const { agents, conv } = await conversation(t, [{}, { holdInit: true }]);
  agents[0].dying();
  const got = receive(conv, () => conv.send('Late.'), { engine: 'opencode', text: 'Late.', graceMs: 1, waitMs: 10000 });
  await until(() => agents.length === 2 && agents[1].got.some((m) => m.method === 'initialize'), 'the next OpenCode starting');
  /* A timer set after the grace's expires after it. */
  await new Promise((r) => setTimeout(r, 5));
  agents[1].exit(1);
  const end = await got.end;
  assert.deepEqual([end.reason, end.error.kind], ['error', 'notStarted']);
  assert.equal((await got.result).taken, false);
});
