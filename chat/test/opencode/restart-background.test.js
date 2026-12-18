// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A restart of OpenCode for new settings (restart()) waits for more than the turns that run: a subagent still working
 * after the turn that started it runs in OpenCode's process and would end with it, so OpenCode starts again only once
 * it has finished. A subagent of a process that has exited ended with it: its card says it stopped, and it holds back no
 * later restart. The stand-in for `opencode acp` ends each turn at once, and sends a subagent's status when the test
 * says so.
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

const V2 = { major: 2, minor: 4, patch: 1, text: '2.4.1' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(cond, what) {
  for (let i = 0; i < 300; i++) { if (cond()) return; await sleep(10); }
  throw new Error(`timed out waiting for ${what}`);
}

function fakeAcp(n) {
  const child = new EventEmitter();
  child.stdin = new PassThrough();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  child.pid = 71000 + n;
  child.exitCode = null;
  child.signalCode = null;
  let sessions = 0;
  const send = (m) => { if (child.exitCode === null) child.stdout.write(`${JSON.stringify(m)}\n`); };
  const reply = (id, result) => send({ jsonrpc: '2.0', id, result });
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
      if (msg.method === 'initialize') reply(msg.id, { protocolVersion: 1, agentCapabilities: { loadSession: true, sessionCapabilities: {} } });
      else if (msg.method === 'session/new') reply(msg.id, { sessionId: `ses_restartBg${n}x${++sessions}`, configOptions: [] });
      else if (msg.method === 'session/prompt') reply(msg.id, { stopReason: 'end_turn' });
      else if (msg.id !== undefined) reply(msg.id, {});
    }
  });
  child.stdin.on('finish', () => exit(0));
  const childStatus = (parent, status) => send({ jsonrpc: '2.0', method: 'opencode/session/child_update',
    params: { rootSessionId: parent, childSessionId: `${parent}Child`, parentSessionId: parent, depth: 1, title: 'oc sleeper', type: 'status', status } });
  return { child, childStatus, crash: () => exit(1) };
}

function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-chat-restart-bg-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const agents = [];
  const logs = [];
  const oc = createOpenCode({
    root,
    findOpenCode: () => ({ path: '/fake/bin/opencode', version: V2 }),
    startAcp: () => { const a = fakeAcp(agents.length); agents.push(a); return { child: a.child, stderrTail: () => '', args: ['acp'] }; },
    execFile: (file, args, o, cb) => cb(new Error('not expected')),
    idleStopMs: 0,
    log: (l) => logs.push(l),
  });
  t.after(() => oc.dispose());
  return { oc, agents, logs };
}

test('a restart for new settings waits for a subagent still working after its turn, and goes ahead once the subagent has finished', async (t) => {
  const { oc, agents, logs } = setup(t);
  const s = await oc.createSession('/w');
  const evs = [];
  s.on((ev) => evs.push(ev));
  assert.equal((await s.send('Start a helper.')).reason, 'endTurn');
  agents[0].childStatus(s.id, 'running');
  await until(() => evs.some((e) => e.type === 'pending' && e.items.some((i) => i.kind === 'subagent')), 'the subagent in the pending list');
  const restarted = oc.restart({});
  await sleep(200);
  assert.equal(agents[0].child.exitCode, null, 'OpenCode is not stopped while the subagent works');
  assert.ok(logs.some((l) => /once no conversation has a turn running or work in the background/.test(l)), 'the log says the restart waits for that');
  agents[0].childStatus(s.id, 'completed');
  await restarted;
  await until(() => agents[0].child.exitCode !== null, 'OpenCode to stop once the subagent has finished');
  assert.ok(logs.some((l) => /restarting OpenCode for the settings that changed while a turn ran/.test(l)));
  assert.equal((await s.send('Again.')).reason, 'endTurn');
  assert.equal(agents.length, 2, 'the next message starts OpenCode again');
});

test('a subagent of an OpenCode process that exited: its card says stopped, and a later restart does not wait for it', async (t) => {
  const { oc, agents } = setup(t);
  const s = await oc.createSession('/w');
  const evs = [];
  s.on((ev) => evs.push(ev));
  assert.equal((await s.send('Start a helper.')).reason, 'endTurn');
  agents[0].childStatus(s.id, 'running');
  await until(() => evs.some((e) => e.type === 'pending' && e.items.some((i) => i.kind === 'subagent')), 'the subagent in the pending list');
  agents[0].crash();
  await until(() => evs.some((e) => e.type === 'subagent' && e.status === 'stopped'), 'the subagent card to say it stopped');
  assert.deepEqual(evs.filter((e) => e.type === 'pending').pop().items, [], 'and the pending list is empty again');
  assert.equal((await s.send('Again.')).reason, 'endTurn');
  const n = agents.length;
  await oc.restart({});
  await until(() => agents[n - 1].child.exitCode !== null, 'the restart to stop OpenCode at once');
});
