// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * New settings that come while a turn runs: OpenCode starts again with the last of them once the turn is over, and
 * restartState() says meanwhile that it waits, with onDidChangeRestart() telling each change, so that the windows can
 * say so. Settings changed back to those the running process started with, or a window's environment back to the one
 * it started from, drop the wait. A restart asked with the same settings (as after a sign-in) is not one to tell of.
 * restartNow() stops the running turn and starts OpenCode again at once with the settings as they are, and a process
 * that exits while it waits starts again with them too.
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
const WINDOW = { PATH: '/usr/bin', HOME: '/home/u', AWS_PROFILE: 'first', AWS_REGION: 'us-east-1' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(cond, what) {
  for (let i = 0; i < 500; i++) { if (cond()) return; await sleep(10); }
  throw new Error(`timed out waiting for ${what}`);
}

/* A stand-in `opencode acp`; `slowPrompt` answers a prompt only once release() is called, and with `checkpoints` the
   child takes checkpoints into that list, as a runner's does. */
function fakeAcp(n, { slowPrompt = false, checkpoints = null } = {}) {
  const child = new EventEmitter();
  child.stdin = new PassThrough();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  child.pid = fakePid(n);
  child.exitCode = null;
  child.signalCode = null;
  const got = [];
  let held = [];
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
  if (checkpoints) child.checkpoint = (v) => { checkpoints.push(JSON.parse(JSON.stringify(v))); };
  let buf = '';
  child.stdin.setEncoding('utf8');
  child.stdin.on('data', (d) => {
    buf += d;
    for (let i = buf.indexOf('\n'); i >= 0; i = buf.indexOf('\n')) {
      const msg = JSON.parse(buf.slice(0, i));
      buf = buf.slice(i + 1);
      got.push(msg);
      const p = msg.params || {};
      if (msg.method === 'initialize') reply(msg.id, { protocolVersion: 1, agentCapabilities: { loadSession: true, sessionCapabilities: {} } });
      else if (msg.method === 'session/new') reply(msg.id, { sessionId: 'ses_envRestartTest1', configOptions: [] });
      else if (msg.method === 'session/prompt') {
        const answer = () => {
          send({ jsonrpc: '2.0', method: 'session/update', params: { sessionId: p.sessionId, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'OK.' } } } });
          reply(msg.id, { stopReason: 'end_turn' });
        };
        if (slowPrompt) held.push(answer); else answer();
      } else if (msg.id !== undefined) reply(msg.id, {});
    }
  });
  child.stdin.on('finish', () => exit(0));
  const release = () => { const h = held; held = []; for (const f of h) f(); };
  return { child, got, exit, release, prompted: () => got.some((m) => m.method === 'session/prompt') };
}

/* `windowEnv()` is the environment the conversation host gives OpenCode to start from (its ctx.env); `env` is the one the
   settings give (createOpenCode's opts.env). */
function setup(t, { plans = [], windowEnv = () => WINDOW, ...opts } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-chat-env-restart-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const agents = [];
  const lines = [];
  const startAcp = (o) => {
    const a = fakeAcp(agents.length + 1, plans[agents.length] || {});
    a.baseEnv = o.baseEnv;
    a.env = o.env;
    agents.push(a);
    return { child: a.child, stderrTail: () => '', args: ['acp'] };
  };
  const oc = opencode.createOpenCode({ root, findOpenCode: () => ({ path: '/fake/bin/opencode', version: V2 }), startAcp, idleStopMs: 0, baseEnv: windowEnv,
    execFile: (f, a, o, cb) => cb(new Error('no')), isAlive: () => false, log: (l) => lines.push(l), ...opts });
  t.after(() => oc.dispose());
  return { oc, agents, lines };
}
const exited = (a) => new Promise((r) => { if (a.child.exitCode !== null) setImmediate(r); else a.child.once('exit', () => setImmediate(r)); });

const KEY = 'AWS_BEARER_TOKEN_BEDROCK';
const key = (a) => a.env && a.env[KEY];

/* A conversation whose turn runs until released, on settings with key k1. */
async function running(t, opts = {}) {
  const s = setup(t, { plans: [{ slowPrompt: true }, {}], env: { [KEY]: 'k1' }, ...opts });
  const states = [];
  s.oc.onDidChangeRestart((st) => states.push(st.pending));
  const conv = await s.oc.createSession(CWD);
  const turn = conv.send('A long one');
  await until(() => s.agents[0].prompted(), 'the prompt');
  return { ...s, conv, turn, states };
}

test('two changes while a turn runs: OpenCode waits, says so, and starts with the last once the turn is over', async (t) => {
  const { oc, agents, conv, turn, states } = await running(t);
  assert.deepEqual(oc.restartState(), { pending: false });
  const first = oc.restart({ env: { [KEY]: 'k2' } });
  assert.deepEqual(oc.restartState(), { pending: true }, 'it says it waits');
  const second = oc.restart({ env: { [KEY]: 'k3' } });
  await sleep(50);
  assert.equal(agents[0].child.exitCode, null, 'the turn is not cut off');
  agents[0].release();
  assert.equal((await turn).reason, 'endTurn');
  await first; await second;
  assert.deepEqual(oc.restartState(), { pending: false });
  assert.deepEqual(states, [true, false], 'each change of the wait is told once');
  await conv.send('And now?');
  assert.equal(agents.length, 2);
  assert.equal(key(agents[1]), 'k3', 'the next OpenCode has the last settings');
});

test('settings changed back while the turn runs: the wait is dropped and OpenCode goes on', async (t) => {
  const { oc, agents, turn, states } = await running(t);
  const r = oc.restart({ env: { [KEY]: 'k2' } });
  assert.equal(oc.restartState().pending, true);
  await oc.restart({ env: { [KEY]: 'k1' } });
  await r;
  assert.deepEqual(oc.restartState(), { pending: false }, 'nothing waits any more');
  assert.deepEqual(states, [true, false]);
  agents[0].release();
  await turn;
  await sleep(50);
  assert.equal(agents.length, 1);
  assert.equal(agents[0].child.exitCode, null, 'the OpenCode that runs with those settings goes on');
});

test('a restart asked with the settings OpenCode runs with waits for the turn without being told of', async (t) => {
  const { oc, agents, turn, states } = await running(t);
  const r = oc.restart({});
  assert.deepEqual(oc.restartState(), { pending: false });
  agents[0].release();
  await turn;
  await r;
  await exited(agents[0]);
  assert.deepEqual(states, []);
});

test('restartNow() stops the running turn and starts OpenCode again at once with the new settings, the message queued behind it going there', async (t) => {
  const { oc, agents, conv, turn } = await running(t);
  const queued = conv.send('Then this');
  oc.restart({ env: { [KEY]: 'k2' } });
  assert.equal(oc.restartState().pending, true);
  assert.ok(oc.remoteCalls.includes('restartNow'), 'a window can ask for it');
  assert.equal(await oc.restartNow(), true);
  const end = await turn;
  assert.notEqual(end.reason, 'endTurn', 'the turn is cut off');
  assert.equal(agents.length, 2, 'OpenCode is running again before any message');
  assert.equal(key(agents[1]), 'k2');
  assert.deepEqual(oc.restartState(), { pending: false });
  assert.equal((await queued).reason, 'endTurn', 'the message queued behind the turn is sent after the restart');
  const prompts = agents[1].got.filter((m) => m.method === 'session/prompt').map((m) => m.params.prompt.map((x) => x.text).join(''));
  assert.deepEqual(prompts, ['Then this'], 'to the OpenCode started again');
  assert.equal(await oc.restartNow(), false, 'with nothing waiting it does nothing');
  assert.equal(agents.length, 2);
});

test('a window\'s environment back to the one OpenCode started from drops the wait', async (t) => {
  const { oc, agents, turn } = await running(t, { env: {} });
  assert.deepEqual(oc.restartForEnv({ ...WINDOW, AWS_PROFILE: 'second' }), ['AWS_PROFILE']);
  assert.equal(oc.restartState().pending, true);
  assert.deepEqual(oc.restartForEnv(WINDOW), []);
  assert.deepEqual(oc.restartState(), { pending: false });
  agents[0].release();
  await turn;
  await sleep(50);
  assert.equal(agents[0].child.exitCode, null);
});

test('OpenCode that exits while it waits starts again with the last settings', async (t) => {
  const { oc, agents } = await running(t);
  const r = oc.restart({ env: { [KEY]: 'k2' } });
  oc.restart({ env: { [KEY]: 'k3' } });
  agents[0].exit(137);
  await r;
  assert.deepEqual(oc.restartState(), { pending: false });
  await until(() => agents.length >= 2, 'OpenCode started again');
  assert.equal(key(agents[1]), 'k3');
});
