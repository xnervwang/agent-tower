// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The version of OpenCode a conversation gives the chat page for the foot of its command menu (src/opencode/index.js
 * programVersion, src/engines/contract.js): the version `opencode --version` printed for the OpenCode running, '' when
 * it printed none. A stand-in `opencode acp` in this process; ids are made up.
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

const CWD = '/work/project';

/* A stand-in `opencode acp` that answers initialize and session/new, and every other request with an empty result. */
function fakeAcp(n) {
  const child = new EventEmitter();
  child.stdin = new PassThrough();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  child.pid = fakePid(n);
  child.exitCode = null;
  child.signalCode = null;
  const send = (m) => { if (child.exitCode === null) child.stdout.write(`${JSON.stringify(m)}\n`); };
  const alive = setInterval(() => {}, 1 << 30);
  const exit = (code) => {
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
      if (msg.method === 'initialize') send({ jsonrpc: '2.0', id: msg.id, result: { protocolVersion: 1, agentCapabilities: { loadSession: true, sessionCapabilities: {} } } });
      else if (msg.method === 'session/new') send({ jsonrpc: '2.0', id: msg.id, result: { sessionId: 'ses_programVersionTest1', configOptions: [] } });
      else if (msg.id !== undefined) send({ jsonrpc: '2.0', id: msg.id, result: {} });
    }
  });
  child.stdin.on('finish', () => exit(0));
  return { child };
}

/* A backend whose OpenCode `opencode --version` read as `version`. */
function setup(t, version) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-chat-program-version-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  let n = 0;
  const startAcp = () => ({ child: fakeAcp(++n).child, stderrTail: () => '', args: ['acp'] });
  const oc = opencode.createOpenCode({ root, findOpenCode: () => ({ path: '/fake/bin/opencode', version }), startAcp, idleStopMs: 0, baseEnv: () => ({ PATH: '/usr/bin', HOME: '/home/u' }),
    execFile: (f, a, o, cb) => cb(new Error('no')), isAlive: () => false, log: () => {} });
  t.after(() => oc.dispose());
  return oc;
}

test('a conversation gives the version of the OpenCode running, as its --version printed it', async (t) => {
  const conv = await setup(t, { major: 2, minor: 4, patch: 1, text: '2.4.1' }).createSession(CWD);
  assert.equal(conv.programVersion(), '2.4.1');
  assert.ok(conv.remoteFields.includes('programVersion'), 'named among the fields the conversation host reads for the windows');
});

test('an OpenCode whose --version printed no version gives none', async (t) => {
  const conv = await setup(t, null).createSession(CWD);
  assert.equal(conv.programVersion(), '');
});
