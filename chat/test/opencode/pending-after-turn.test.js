// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An OpenCode conversation sends its `pending` list once its turn is over, empty when nothing is left, and gives it
 * to a listener that comes while no turn runs (src/engines/contract.js reportsPending): the conversation host closes
 * one only after such a list, so one that never sent it kept its `opencode acp` running, and the host with it, with no
 * window left. The stand-in for `opencode acp` answers session/prompt when the test says so.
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
  child.pid = 72000 + n;
  child.exitCode = null;
  child.signalCode = null;
  const prompts = new Map();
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
      const p = msg.params || {};
      if (msg.method === 'initialize') reply(msg.id, { protocolVersion: 1, agentCapabilities: { loadSession: true, sessionCapabilities: {} } });
      else if (msg.method === 'session/new') reply(msg.id, { sessionId: `ses_pendTest${n}x${++sessions}`, configOptions: [] });
      else if (msg.method === 'session/prompt') prompts.set(p.sessionId, [...(prompts.get(p.sessionId) || []), msg.id]);
      else if (msg.id !== undefined) reply(msg.id, {});
    }
  });
  child.stdin.on('finish', () => exit(0));
  return { child, prompts: (id) => (prompts.get(id) || []).length, finish: (id) => reply((prompts.get(id) || []).at(-1), { stopReason: 'end_turn' }) };
}

function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-chat-pending-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const agents = [];
  const oc = createOpenCode({
    root,
    findOpenCode: () => ({ path: '/fake/bin/opencode', version: V2 }),
    startAcp: () => { const a = fakeAcp(agents.length); agents.push(a); return { child: a.child, stderrTail: () => '', args: ['acp'] }; },
    execFile: (file, args, o, cb) => cb(new Error('not expected')),
    idleStopMs: 0,
    stopWaitMs: 2000,
    log: () => {},
  });
  t.after(() => oc.dispose());
  return { oc, agents };
}

test('a listener that comes while no turn runs gets the pending list, empty when nothing is left', async (t) => {
  const { oc } = setup(t);
  const s = await oc.createSession('/w');
  const events = [];
  s.on((ev) => events.push(ev));
  await until(() => events.some((e) => e.type === 'pending'), 'the pending list');
  assert.deepEqual(events.filter((e) => e.type === 'pending').map((e) => e.items), [[]]);
});

test('the pending list comes again once each turn is over, also when it has not changed', async (t) => {
  const { oc, agents } = setup(t);
  const s = await oc.createSession('/w');
  const events = [];
  s.on((ev) => events.push(ev));
  await until(() => events.some((e) => e.type === 'pending'), 'the first pending list');
  for (const [n, text] of ['One.', 'Two.'].entries()) {
    const before = events.length;
    const sent = s.send(text);
    await until(() => agents[0] && agents[0].prompts(s.id) === n + 1, 'the prompt');
    agents[0].finish(s.id);
    await sent;
    await until(() => events.slice(before).some((e) => e.type === 'pending'), `the pending list after "${text}"`);
    const after = events.slice(before);
    const end = after.findIndex((e) => e.type === 'turnEnd');
    const pend = after.findIndex((e) => e.type === 'pending');
    assert.ok(end >= 0 && pend > end, 'after the turn ended');
    assert.deepEqual(after[pend].items, []);
  }
});
