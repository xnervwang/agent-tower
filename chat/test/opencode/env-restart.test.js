// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A window that connects with other values of the variables OpenCode reads from its environment than OpenCode's
 * program started with (restartForEnv) has OpenCode start again with them: at once while no conversation runs a turn,
 * otherwise once the turn is over. Variables OpenCode does not read, and values a setting gives in their place, start
 * nothing again, and with no program running nothing starts. The checkpoint keeps a digest of each value, not the value.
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
const server = require('../../src/opencode/server');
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

test('the same values of what OpenCode reads restart nothing, whatever else of the environment differs', async (t) => {
  const { oc, agents } = setup(t);
  await oc.createSession(CWD);
  assert.deepEqual(oc.restartForEnv({ ...WINDOW, PATH: '/other/bin', SSH_AUTH_SOCK: '/tmp/s', TERM: 'dumb' }), []);
  await sleep(50);
  assert.equal(agents.length, 1);
  assert.equal(agents[0].child.exitCode, null, 'OpenCode goes on running');
});

test('another AWS_PROFILE while no turn runs: OpenCode stops at once, and the next message starts it with the new environment', async (t) => {
  const { oc, agents, lines } = setup(t);
  const conv = await oc.createSession(CWD);
  assert.equal(agents[0].baseEnv.AWS_PROFILE, 'first');
  const next = { ...WINDOW, AWS_PROFILE: 'second' };
  assert.deepEqual(oc.restartForEnv(next), ['AWS_PROFILE']);
  await exited(agents[0]);
  assert.ok(lines.some((l) => /other values of AWS_PROFILE than OpenCode started with/.test(l)), lines.join('\n'));
  assert.ok(!lines.some((l) => l.includes('second')), 'the log names the variable, not its value');
  await sleep(30);
  assert.equal(agents.length, 1, 'nothing starts before it is used');
  const end = await conv.send('Still there?');
  assert.equal(end && end.reason, 'endTurn');
  assert.equal(agents.length, 2);
  assert.equal(agents[1].baseEnv.AWS_PROFILE, 'second', 'the program started again has the window\'s environment');
});

test('while a turn runs, OpenCode stops only once the turn is over', async (t) => {
  const { oc, agents } = setup(t, { plans: [{ slowPrompt: true }, {}] });
  const conv = await oc.createSession(CWD);
  const turn = conv.send('A long one');
  await until(() => agents[0].prompted(), 'the prompt');
  assert.deepEqual(oc.restartForEnv({ ...WINDOW, AWS_BEARER_TOKEN_BEDROCK: 'k2' }), ['AWS_BEARER_TOKEN_BEDROCK']);
  await sleep(80);
  assert.equal(agents[0].child.exitCode, null, 'the turn is not cut off');
  agents[0].release();
  const end = await turn;
  assert.equal(end && end.reason, 'endTurn', 'the turn ends as it would have');
  await exited(agents[0]);
  await conv.send('And now?');
  assert.equal(agents.length, 2);
  assert.equal(agents[1].baseEnv.AWS_BEARER_TOKEN_BEDROCK, 'k2');
});

test('a value a setting gives in place of the window\'s, and a window with no program running, restart nothing', async (t) => {
  const { oc, agents } = setup(t, { env: { AWS_PROFILE: 'from-setting' } });
  await oc.createSession(CWD);
  assert.deepEqual(oc.restartForEnv({ ...WINDOW, AWS_PROFILE: 'second' }), [], 'the setting\'s AWS_PROFILE is the one OpenCode gets either way');
  assert.deepEqual(oc.restartForEnv({ ...WINDOW, OPENAI_API_KEY: 'sk-1' }), ['OPENAI_API_KEY'], 'a variable the window brings that OpenCode started without counts');
  await exited(agents[0]);
  const idle = setup(t);
  assert.deepEqual(idle.oc.restartForEnv({ ...WINDOW, AWS_PROFILE: 'second' }), []);
  await sleep(30);
  assert.equal(idle.agents.length, 0, 'no OpenCode starts for a window that connects');
});

test('once restarted for a window, OpenCode starts from the environment of the window that connected last', async (t) => {
  let given = WINDOW;
  const { oc, agents } = setup(t, { windowEnv: () => given });
  const conv = await oc.createSession(CWD);
  oc.restartForEnv({ ...WINDOW, AWS_PROFILE: 'second' });
  await exited(agents[0]);
  oc.restartForEnv({ ...WINDOW, AWS_PROFILE: 'third' });
  given = { ...WINDOW, AWS_PROFILE: 'conversation' };
  await conv.send('Hello');
  assert.equal(agents[1].baseEnv.AWS_PROFILE, 'third');
});

test('the checkpoint keeps a digest of each value OpenCode reads, not the value', async (t) => {
  const checkpoints = [];
  const { oc } = setup(t, { plans: [{ checkpoints }], windowEnv: () => ({ ...WINDOW, AWS_SECRET_ACCESS_KEY: 'very-secret' }) });
  await oc.createSession(CWD);
  await until(() => checkpoints.length, 'a checkpoint');
  const kept = checkpoints[checkpoints.length - 1];
  assert.deepEqual(Object.keys(kept.env).sort(), ['AWS_PROFILE', 'AWS_REGION', 'AWS_SECRET_ACCESS_KEY']);
  assert.ok(!JSON.stringify(kept).includes('very-secret'), 'no value is written');
  const print = server.envPrint({ ...WINDOW, AWS_SECRET_ACCESS_KEY: 'very-secret', PATH: '/x' });
  assert.deepEqual(Object.keys(print).sort(), ['AWS_PROFILE', 'AWS_REGION', 'AWS_SECRET_ACCESS_KEY']);
  assert.ok(!JSON.stringify(print).includes('very-secret'));
  assert.deepEqual(server.envDiffer(print, server.envPrint({ ...WINDOW, AWS_SECRET_ACCESS_KEY: 'very-secret' })), []);
  assert.deepEqual(server.envDiffer(print, server.envPrint({ AWS_PROFILE: 'first', AWS_REGION: 'us-east-1' })), ['AWS_SECRET_ACCESS_KEY']);
  for (const name of ['AWS_PROFILE', 'AWS_CONFIG_FILE', 'ANTHROPIC_API_KEY', 'OPENCODE_CONFIG', 'OPENCODE_CONFIG_DIR', 'OPENCODE_CONFIG_CONTENT']) assert.match(name, server.READ_FROM_ENV);
  for (const name of ['PATH', 'SSH_AUTH_SOCK', 'OPENCODE_SERVER_PASSWORD', 'OPENCODE_DISABLE_AUTOUPDATE', 'aws_profile']) assert.doesNotMatch(name, server.READ_FROM_ENV);
});

test('an OpenCode taken on from an earlier host is compared with the environment that host recorded', async (t) => {
  const { oc, agents } = setup(t);
  const takeOn = (n, env) => {
    const a = fakeAcp(n);
    a.child.kept = { engine: 'opencode', format: 1, offset: 0, nextId: 5, permSeq: 0, turnSeq: 0, found: { path: '/fake/bin/opencode', version: V2 },
      info: { version: V2, agent: null, capabilities: {}, authMethods: [] }, ...(env ? { env } : {}), sessions: {} };
    a.child.follow = () => {};
    a.child.stop = () => a.exit(143);
    return a;
  };
  const a = takeOn(7, server.envPrint(WINDOW));
  const r = await oc.adopt([a.child]);
  if (r && typeof r.start === 'function') r.start();
  assert.deepEqual(oc.restartForEnv(WINDOW), []);
  assert.deepEqual(oc.restartForEnv({ ...WINDOW, AWS_REGION: 'eu-west-1' }), ['AWS_REGION']);
  await exited(a);
  assert.equal(agents.length, 0, 'none starts until it is used');
  const older = setup(t);
  const b = takeOn(8, null);
  const r2 = await older.oc.adopt([b.child]);
  if (r2 && typeof r2.start === 'function') r2.start();
  assert.deepEqual(older.oc.restartForEnv({ ...WINDOW, AWS_REGION: 'eu-west-1' }), [], 'one whose host recorded no environment goes on');
  assert.equal(b.child.exitCode, null);
});
