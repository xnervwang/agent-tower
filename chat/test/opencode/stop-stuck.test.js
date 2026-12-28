// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * When OpenCode does not end a stopped turn, the turn is ended here after stopWaitMs and OpenCode is started again for
 * the conversation's next message: at once when no other conversation of the window runs a turn, else once those turns
 * have ended. A restart() for new settings waits the same way for every running turn, so that none ends with an error.
 * The stand-in for `opencode acp` answers session/prompt only when the test says so, and session/cancel not at all
 * unless asked to.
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
const vm = require('../../src/ui/view-model');

const V2 = { major: 2, minor: 4, patch: 1, text: '2.4.1' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(cond, what) {
  for (let i = 0; i < 300; i++) { if (cond()) return; await sleep(10); }
  throw new Error(`timed out waiting for ${what}`);
}

function fakeAcp(n, { cancels = false } = {}) {
  const child = new EventEmitter();
  child.stdin = new PassThrough();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  child.pid = 70000 + n;
  child.exitCode = null;
  child.signalCode = null;
  const got = [];
  const prompts = new Map();
  let sessions = 0;
  const send = (m) => { if (child.exitCode === null) child.stdout.write(`${JSON.stringify(m)}\n`); };
  const reply = (id, result) => send({ jsonrpc: '2.0', id, result });
  /* A real child keeps the event loop alive until it exits. */
  const alive = setInterval(() => {}, 1 << 30);
  const exit = (code, signal) => {
    if (child.exitCode !== null) return;
    clearInterval(alive);
    child.exitCode = code === null ? 1 : code;
    child.signalCode = signal || null;
    setImmediate(() => { child.stdout.end(); child.emit('exit', code, signal || null); });
  };
  child.kill = (signal) => { exit(null, signal || 'SIGTERM'); return true; };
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
      else if (msg.method === 'session/new') reply(msg.id, { sessionId: `ses_stuckTest${n}x${++sessions}`, configOptions: [] });
      else if (msg.method === 'session/prompt') prompts.set(p.sessionId, msg.id);
      else if (msg.method === 'session/cancel') { if (cancels && prompts.has(p.sessionId)) reply(prompts.get(p.sessionId), { stopReason: 'cancelled' }); }
      else if (msg.id !== undefined) reply(msg.id, {});
    }
  });
  child.stdin.on('finish', () => exit(0));
  return {
    child,
    got,
    prompted: (id) => got.filter((m) => m.method === 'session/prompt' && m.params.sessionId === id).length,
    loaded: (id) => got.some((m) => m.method === 'session/load' && m.params.sessionId === id),
    finish: (id) => reply(prompts.get(id), { stopReason: 'end_turn' }),
  };
}

function setup(t, opts = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-chat-stuck-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const agents = [];
  const logs = [];
  const oc = createOpenCode({
    root,
    findOpenCode: () => ({ path: '/fake/bin/opencode', version: V2 }),
    startAcp: (o) => { const a = fakeAcp(agents.length, opts); a.env = (o && o.env) || {}; agents.push(a); return { child: a.child, stderrTail: () => '', args: ['acp'] }; },
    execFile: (file, args, o, cb) => cb(new Error('not expected')),
    idleStopMs: 0,
    stopWaitMs: 200,
    log: (l) => logs.push(l),
  });
  t.after(() => oc.dispose());
  return { oc, agents, logs };
}

test('a turn OpenCode does not stop is ended here, and the next message loads the conversation in a restarted OpenCode', async (t) => {
  const { oc, agents, logs } = setup(t);
  const s = await oc.createSession('/w');
  const turn = s.send('Go on.');
  await until(() => agents[0].prompted(s.id) === 1, 'the prompt');
  s.abort();
  assert.ok(agents[0].got.some((m) => m.method === 'session/cancel'));
  const end = await turn;
  assert.equal(end.reason, 'error');
  assert.match(end.error.message, /did not stop the turn within \d+ seconds, so it was ended here\. OpenCode restarts, and the conversation carries on/);
  await until(() => agents[0].child.exitCode !== null, 'the stuck process to stop');
  assert.ok(logs.some((l) => /restarting OpenCode to end a turn it did not stop/.test(l)));
  const next = s.send('Again.');
  await until(() => agents.length === 2 && agents[1].prompted(s.id) === 1, 'the prompt in the new process');
  assert.ok(agents[1].loaded(s.id), 'the conversation is loaded in the new process first');
  agents[1].finish(s.id);
  assert.equal((await next).reason, 'endTurn');
});

test("while another conversation runs a turn, OpenCode is restarted only after that turn ends, and the stuck conversation's next message waits until then", async (t) => {
  const { oc, agents } = setup(t);
  const a = await oc.createSession('/w');
  const b = await oc.createSession('/w');
  const bTurn = b.send('A long job.');
  const aTurn = a.send('Go on.');
  await until(() => agents[0].prompted(a.id) === 1 && agents[0].prompted(b.id) === 1, 'both prompts');
  a.abort();
  const end = await aTurn;
  assert.equal(end.reason, 'error');
  assert.match(end.error.message, /restarts once no other conversation using this OpenCode is running a turn, and a message you send here waits until then/);
  await sleep(100);
  assert.equal(agents[0].child.exitCode, null, 'the other turn is not interrupted');
  assert.equal(b.status, 'working');
  const next = a.send('Again.');
  await sleep(100);
  assert.equal(agents.length, 1);
  assert.equal(agents[0].prompted(a.id), 1, 'the message is not sent to the process that did not stop');
  assert.equal(a.status, 'working');
  agents[0].finish(b.id);
  assert.equal((await bTurn).reason, 'endTurn');
  await until(() => agents.length === 2 && agents[1].prompted(a.id) === 1, 'the waiting message in the new process');
  assert.ok(agents[1].loaded(a.id));
  agents[1].finish(a.id);
  assert.equal((await next).reason, 'endTurn');
});

test('a message that waits for the restart ends at once when stopped', async (t) => {
  const { oc, agents } = setup(t);
  const a = await oc.createSession('/w');
  const b = await oc.createSession('/w');
  b.send('A long job.');
  const aTurn = a.send('Go on.');
  await until(() => agents[0].prompted(a.id) === 1 && agents[0].prompted(b.id) === 1, 'both prompts');
  a.abort();
  await aTurn;
  const next = a.send('Again.');
  await sleep(50);
  a.abort();
  const end = await Promise.race([next, sleep(150).then(() => null)]);
  assert.ok(end, 'it ends before the stop wait');
  assert.equal(end.reason, 'aborted');
  assert.equal(agents.length, 1);
});

test('a message queued behind a turn OpenCode does not stop is dropped, and the page drops its row with it', async (t) => {
  const { oc, agents } = setup(t);
  const s = await oc.createSession('/w');
  let state = vm.initialState();
  s.on((ev) => { state = vm.reduce(state, ev, Date.now()); });
  const turn = s.send('Go on.');
  await until(() => agents[0].prompted(s.id) === 1, 'the prompt');
  const queued = s.send('And then this.');
  state = vm.reduce(state, { type: 'ui.queued', text: 'And then this.' }, Date.now());
  assert.equal(state.queued.length, 1);
  s.abort();
  assert.equal(await queued, null, 'the queued message is not sent');
  const end = await turn;
  assert.equal(end.reason, 'error');
  assert.equal(end.error.kind, 'stuck');
  assert.deepEqual(state.queued, []);
  const notice = state.items.filter((i) => i.kind === 'notice').pop();
  assert.equal(notice.level, 'error');
  assert.match(notice.text, /^OpenCode did not stop the turn within \d+ seconds, so it was ended here\./);
});

test('a stopped turn that OpenCode ends leaves the process alone', async (t) => {
  const { oc, agents, logs } = setup(t, { cancels: true });
  const s = await oc.createSession('/w');
  const turn = s.send('Go on.');
  await until(() => agents[0].prompted(s.id) === 1, 'the prompt');
  s.abort();
  assert.equal((await turn).reason, 'aborted');
  await sleep(300);
  assert.equal(agents.length, 1);
  assert.equal(agents[0].child.exitCode, null);
  assert.ok(!logs.some((l) => /did not stop/.test(l)));
});

test('new settings while a turn runs: the turn ends as usual, then OpenCode starts again with them', async (t) => {
  const { oc, agents, logs } = setup(t);
  const a = await oc.createSession('/w');
  const b = await oc.createSession('/w');
  const aTurn = a.send('A long job.');
  const bTurn = b.send('Another.');
  await until(() => agents[0].prompted(a.id) === 1 && agents[0].prompted(b.id) === 1, 'both prompts');
  let restarted = false;
  const restart = oc.restart({ env: { AWS_REGION: 'us-west-2' } }).then(() => { restarted = true; });
  await sleep(100);
  assert.equal(agents[0].child.exitCode, null, 'the process goes on while turns run');
  assert.ok(logs.some((l) => /settings changed while a turn runs/.test(l)));
  agents[0].finish(a.id);
  assert.equal((await aTurn).reason, 'endTurn', 'the turn ends as usual, not with an error');
  await sleep(100);
  assert.equal(agents[0].child.exitCode, null, 'another conversation still runs a turn');
  assert.equal(restarted, false);
  agents[0].finish(b.id);
  assert.equal((await bTurn).reason, 'endTurn');
  await restart;
  assert.notEqual(agents[0].child.exitCode, null, 'the process stops once no turn runs');
  const next = a.send('Again.');
  await until(() => agents.length === 2 && agents[1].prompted(a.id) === 1, 'the prompt in the new process');
  assert.deepEqual(agents[1].env, { AWS_REGION: 'us-west-2' }, 'which starts with the new settings');
  agents[1].finish(a.id);
  assert.equal((await next).reason, 'endTurn');
});

test('new settings with no turn running stop OpenCode at once', async (t) => {
  const { oc, agents } = setup(t);
  const s = await oc.createSession('/w');
  const turn = s.send('Go on.');
  await until(() => agents[0].prompted(s.id) === 1, 'the prompt');
  agents[0].finish(s.id);
  await turn;
  await oc.restart({ env: { AWS_REGION: 'eu-west-1' } });
  assert.notEqual(agents[0].child.exitCode, null);
});

test('closing the conversation whose turn held a restart back lets OpenCode start again', async (t) => {
  const { oc, agents } = setup(t);
  const s = await oc.createSession('/w');
  s.send('A long job.').catch(() => {});
  await until(() => agents[0].prompted(s.id) === 1, 'the prompt');
  const restart = oc.restart({ env: { AWS_REGION: 'eu-west-1' } });
  await sleep(50);
  assert.equal(agents[0].child.exitCode, null);
  s.dispose();
  await restart;
  assert.notEqual(agents[0].child.exitCode, null);
});
