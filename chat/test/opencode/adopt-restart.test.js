// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An OpenCode taken on from an earlier host (adopt()) reads that program's output from the byte its checkpoint names,
 * and leaves out what came before the turn the earlier host ran. Once that program has stopped, for new settings
 * (restart()) or on its own, the next one's output is counted from its own start: its replies and its requests reach
 * the conversation though they come before that byte.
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
const CWD = '/work/project';
const SID = 'ses_adoptRestartTest1';
/* Where the earlier host's checkpoint has the program taken on read up to, and its conversation's last turn begin:
   further than the next program's output gets in these tests. */
const FROM = 24200;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(cond, what) {
  for (let i = 0; i < 500; i++) { if (cond()) return; await sleep(10); }
  throw new Error(`timed out waiting for ${what}`);
}

/* A stand-in `opencode acp`. A prompt "ask" asks permission for a command first and then says "allowed" or "denied";
   any other prompt is answered with one reply, `reply`. Its own requests are numbered from 0, as OpenCode numbers them. */
function fakeAcp(n, reply = 'OK.') {
  const child = new EventEmitter();
  child.stdin = new PassThrough();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  child.pid = fakePid(n);
  child.exitCode = null;
  child.signalCode = null;
  const got = [];
  const waiting = new Map();
  let agentId = 0;
  const send = (m) => { if (child.exitCode === null) child.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...m })}\n`); };
  const update = (sessionId, u) => send({ method: 'session/update', params: { sessionId, update: u } });
  const alive = setInterval(() => {}, 1 << 30);
  const exit = (code = 143) => {
    if (child.exitCode !== null) return;
    clearInterval(alive);
    child.exitCode = code;
    setImmediate(() => { child.stdout.end(); child.emit('exit', code, null); });
  };
  child.kill = () => { exit(143); return true; };
  async function prompt(id, p) {
    const text = (p.prompt || []).map((b) => (b && b.type === 'text' ? b.text : '')).join('');
    let said = reply;
    if (text === 'ask') {
      const toolCall = { toolCallId: 'call_1', title: 'echo hi', kind: 'execute', status: 'pending', rawInput: { command: 'echo hi' } };
      update(p.sessionId, { sessionUpdate: 'tool_call', ...toolCall });
      const r = await new Promise((resolve) => {
        const rid = agentId++;
        waiting.set(rid, resolve);
        send({ id: rid, method: 'session/request_permission', params: { sessionId: p.sessionId, toolCall,
          options: [{ optionId: 'once', kind: 'allow_once', name: 'Allow once' }, { optionId: 'no', kind: 'reject_once', name: 'Reject' }] } });
      });
      const yes = r && r.outcome && r.outcome.outcome === 'selected' && r.outcome.optionId === 'once';
      update(p.sessionId, { sessionUpdate: 'tool_call_update', toolCallId: toolCall.toolCallId, status: yes ? 'completed' : 'failed' });
      said = yes ? 'allowed' : 'denied';
    }
    update(p.sessionId, { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: said } });
    send({ id, result: { stopReason: 'end_turn' } });
  }
  let buf = '';
  child.stdin.setEncoding('utf8');
  child.stdin.on('data', (d) => {
    buf += d;
    for (let i = buf.indexOf('\n'); i >= 0; i = buf.indexOf('\n')) {
      const msg = JSON.parse(buf.slice(0, i));
      buf = buf.slice(i + 1);
      got.push(msg);
      if (msg.id !== undefined && !msg.method) { const w = waiting.get(msg.id); if (w) { waiting.delete(msg.id); w(msg.result); } continue; }
      if (msg.method === 'initialize') send({ id: msg.id, result: { protocolVersion: 1, agentCapabilities: { loadSession: true, sessionCapabilities: {} } } });
      else if (msg.method === 'session/prompt') prompt(msg.id, msg.params || {});
      else if (msg.id !== undefined) send({ id: msg.id, result: {} });
    }
  });
  child.stdin.on('finish', () => exit(0));
  return { child, got, exit };
}

function setup(t, opts = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-chat-adopt-restart-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const agents = [];
  const lines = [];
  const startAcp = () => {
    const a = fakeAcp(agents.length + 1, `reply ${agents.length + 1}`);
    agents.push(a);
    return { child: a.child, stderrTail: () => '', args: ['acp'] };
  };
  const oc = opencode.createOpenCode({ root, findOpenCode: () => ({ path: '/fake/bin/opencode', version: V2 }), startAcp, idleStopMs: 0, restartFirstMs: 20,
    execFile: (f, a, o, cb) => cb(new Error('no')), isAlive: () => false, log: (l) => lines.push(l), ...opts });
  t.after(() => oc.dispose());
  return { oc, agents, lines };
}

/* The program an earlier host left, with the checkpoint it wrote: one conversation, idle, whose last turn began at FROM;
   `asks` the requests of that turn by OpenCode's ids. */
function leftProgram(asks = []) {
  const a = fakeAcp(90);
  a.child.kept = { engine: 'opencode', format: 1, offset: FROM, nextId: 12, permSeq: 1, turnSeq: 3, found: { path: '/fake/bin/opencode', version: V2 },
    info: { version: V2, agent: null, capabilities: { loadSession: true, sessionCapabilities: {} }, authMethods: [] },
    sessions: { [SID]: { id: SID, cwd: CWD, model: '', effortChoice: '', chosen: [], pendingOptions: [], choiceKept: false, base: null, turnFrom: FROM, turn: null, asks } } };
  a.child.follow = () => {};
  a.child.stop = () => a.exit(143);
  return a;
}

async function takeOn(oc, left) {
  const r = await oc.adopt([left.child]);
  assert.equal(r.conversations.length, 1, 'the conversation of the checkpoint is taken on');
  const conv = r.conversations[0].conv;
  const seen = [];
  conv.on((ev) => seen.push(ev));
  r.start();
  return { conv, seen };
}
const exited = (a) => new Promise((r) => { if (a.child.exitCode !== null) setImmediate(r); else a.child.once('exit', () => setImmediate(r)); });
const lastTurn = (seen) => seen.slice(seen.map((e) => e.type).lastIndexOf('turnStart'));
const said = (seen) => lastTurn(seen).filter((e) => e.type === 'text').map((e) => e.delta).join('');

test('restarted for new settings after it was taken on, OpenCode\'s reply reaches the conversation', async (t) => {
  const { oc, agents } = setup(t);
  const left = leftProgram();
  const { conv, seen } = await takeOn(oc, left);
  await oc.restart({ permissions: false });
  await exited(left);
  const end = await conv.send('Hello again');
  assert.equal(agents.length, 1, 'the next message starts OpenCode again');
  assert.equal(end && end.reason, 'endTurn');
  assert.equal(said(seen), 'reply 1', 'the reply of the program started again is in the conversation');
  const again = await conv.send('And once more');
  assert.equal(again && again.reason, 'endTurn');
  assert.equal(said(seen), 'reply 1', 'and so is the next one');
});

test('stopped on its own after it was taken on, OpenCode started again sends its reply to the conversation', async (t) => {
  const { oc, agents, lines } = setup(t);
  const left = leftProgram();
  const { conv, seen } = await takeOn(oc, left);
  left.exit(1);
  await until(() => agents.length === 1, 'OpenCode starting again on its own');
  assert.ok(lines.some((l) => /starting it again/.test(l)), lines.join('\n'));
  const end = await conv.send('Are you back?');
  assert.equal(end && end.reason, 'endTurn');
  assert.equal(said(seen), 'reply 1');
});

test('a permission request of the program started after the one taken on is asked, though the checkpoint names one of the same id', async (t) => {
  const { oc } = setup(t, { permissions: true });
  const left = leftProgram([{ rpcId: 0, requestId: 'p1', kind: 'permission', decision: 'allowOnce' }]);
  const { conv, seen } = await takeOn(oc, left);
  await oc.restart({});
  await exited(left);
  const turn = conv.send('ask');
  await until(() => lastTurn(seen).some((e) => e.type === 'permission'), 'the permission request');
  const perm = lastTurn(seen).find((e) => e.type === 'permission');
  assert.ok(!lastTurn(seen).some((e) => e.type === 'permissionSettled'), 'it is open, not shown as answered by the earlier host');
  assert.equal(conv.respondPermission(perm.requestId, 'allowOnce'), true);
  const end = await turn;
  assert.equal(end && end.reason, 'endTurn');
  assert.equal(said(seen), 'allowed', 'OpenCode got the answer');
});
