// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn OpenCode fails because its ACP no longer reads the events of its own server: an event larger than the 10 MB
 * its stream reader takes (an error named SseError), or the stream gone (ServerUnavailable). The turn's error is
 * 'disconnected', which the page shows with no label and not as Model unavailable, and OpenCode starts again once no
 * conversation runs a turn, the next message going to the new one. Any other internal failure stays 'unavailable' and
 * starts nothing again.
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

/* What OpenCode 2.4.1's ACP answers a prompt with when its event stream fails (packages/cli/src/acp/agent.ts and
   error.ts): an event too large dies as an unknown failure named by its error, the stream gone as an unavailable server. */
const FAILURES = {
  'too large': { code: -32603, message: 'Internal error: Internal service failure', data: { errorName: 'SseError' } },
  gone: { code: -32603, message: 'Internal error: OpenCode server is unavailable', data: { errorName: 'ServerUnavailable' } },
  other: { code: -32603, message: 'Internal error: Internal service failure', data: { errorName: 'TypeError' } },
};

/* A fake `opencode acp`: a prompt whose words name a failure of FAILURES fails so; one with "hold" waits for hold(). */
function fakeAcp(n) {
  const child = new EventEmitter();
  child.stdin = new PassThrough();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  child.pid = fakePid(n);
  child.exitCode = null;
  child.signalCode = null;
  const got = [];
  const held = [];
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
  let sessions = 0;
  child.stdin.setEncoding('utf8');
  child.stdin.on('data', (d) => {
    buf += d;
    for (let i = buf.indexOf('\n'); i >= 0; i = buf.indexOf('\n')) {
      const msg = JSON.parse(buf.slice(0, i));
      buf = buf.slice(i + 1);
      got.push(msg);
      const p = msg.params || {};
      if (msg.method === 'initialize') reply(msg.id, { protocolVersion: 1, agentCapabilities: { loadSession: true, sessionCapabilities: {} } });
      else if (msg.method === 'session/new') reply(msg.id, { sessionId: `ses_streamLost000${++sessions}`, configOptions: [] });
      else if (msg.method === 'session/prompt') {
        const words = (p.prompt || []).map((b) => b.text || '').join(' ');
        const failure = Object.keys(FAILURES).find((k) => words.includes(k));
        if (failure) { send({ jsonrpc: '2.0', id: msg.id, error: FAILURES[failure] }); continue; }
        const answer = () => {
          send({ jsonrpc: '2.0', method: 'session/update', params: { sessionId: p.sessionId, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'OK.' } } } });
          reply(msg.id, { stopReason: 'end_turn' });
        };
        if (words.includes('hold')) held.push(answer); else answer();
      } else if (msg.id !== undefined) reply(msg.id, {});
    }
  });
  child.stdin.on('finish', () => exit(0));
  return { child, got, exit, held, prompts: () => got.filter((m) => m.method === 'session/prompt').length };
}

function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-chat-stream-lost-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const agents = [];
  const lines = [];
  const start = () => {
    const a = fakeAcp(agents.length + 1);
    agents.push(a);
    return { child: a.child, stderrTail: () => '', args: ['acp'] };
  };
  const oc = opencode.createOpenCode({ root, findOpenCode: () => ({ path: '/fake/bin/opencode', version: V2 }), startAcp: start, idleStopMs: 0,
    execFile: (f, a, o, cb) => cb(new Error('no')), isAlive: () => false, log: (l) => lines.push(l), restartFirstMs: 5, exitWaitMs: 20 });
  t.after(() => oc.dispose());
  return { oc, agents, lines };
}

for (const [failure, why] of [['too large', /10 MB/], ['gone', /^OpenCode lost the connection to its own server\. /]]) {
  test(`a turn OpenCode fails as it stops reading its server's events (${failure}) is disconnected, and OpenCode starts again for the next message`, async (t) => {
    const { oc, agents } = setup(t);
    const conv = await oc.createSession(CWD);
    const end = await conv.send(`This is ${failure}.`);
    assert.equal(end && end.reason, 'error');
    assert.equal(end.error.kind, 'disconnected');
    assert.match(end.error.message, why);
    const shown = vm.errorText(end.error, 'opencode');
    assert.doesNotMatch(shown, /Model unavailable/);
    assert.match(shown, /^OpenCode lost the connection to its own server\b.*starts OpenCode again/);
    await until(() => agents[0].child.exitCode !== null, 'the first OpenCode stopped');
    const next = await conv.send('Hello again.');
    assert.equal(next && next.reason, 'endTurn');
    assert.equal(agents.length, 2, 'the next message goes to an OpenCode started again');
    assert.equal(agents[1].prompts(), 1);
  });
}

test('while another conversation runs a turn, OpenCode starts again only once that turn has ended', async (t) => {
  const { oc, agents } = setup(t);
  const a = await oc.createSession(CWD);
  const b = await oc.createSession(CWD);
  const running = b.send('Please hold.');
  await until(() => agents[0].held.length === 1, 'the other turn running');
  const end = await a.send('This is too large.');
  assert.equal(end.error.kind, 'disconnected');
  await sleep(50);
  assert.equal(agents[0].child.exitCode, null, 'not stopped under the turn that runs');
  agents[0].held.shift()();
  assert.equal((await running).reason, 'endTurn');
  await until(() => agents[0].child.exitCode !== null, 'stopped once that turn ended');
});

test('another internal failure of OpenCode stays Model unavailable and starts nothing again', async (t) => {
  const { oc, agents } = setup(t);
  const conv = await oc.createSession(CWD);
  const end = await conv.send('Something other.');
  assert.equal(end.error.kind, 'unavailable');
  await sleep(50);
  assert.equal(agents[0].child.exitCode, null);
  assert.equal((await conv.send('Hello.')).reason, 'endTurn');
  assert.equal(agents.length, 1);
});
