// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How the Antigravity engine starts agy (src/antigravity/index.js): one `agy acp --disable-telemetry` per window, after
 * the channel's own arguments and with its variables and the work plan plugin's chat page variable, asked for ACP 1
 * with forms declared; what it reads of agy's answer;
 * and what it says while agy is not signed in: an EngineError 'auth' from a listing or a new conversation, and a turn
 * that ends with an error of kind 'auth'. The stand-in agy (test/fake-agy.js) runs in this process; ids are made up.
 */
const nodeTest = require('node:test');
const test = (name, fn) => nodeTest(name, { timeout: 15000 }, fn);
const assert = require('node:assert/strict');
const { EngineError } = require('../../../src/engines/contract');
const { INITIALIZE_RESULT } = require('../../../test/fake-agy');
const { CWD, setup, until } = require('./helpers');

const AUTH = 'Sign in to Antigravity to continue';

test("agy acp starts after the channel's arguments, with its variables over the base ones, and no telemetry", async (t) => {
  const { ag, agents } = setup(t, { channels: [{ name: 'Work', program: '', args: ['--profile', 'work'], env: { GEMINI_API_KEY: 'k' } }] });
  await ag.start();
  assert.equal(agents.length, 1);
  const { command, args, env } = agents[0].launch;
  assert.equal(command, '/fake/bin/agy');
  assert.deepEqual(args, ['--profile', 'work', 'acp', '--disable-telemetry']);
  assert.equal(env.GEMINI_API_KEY, 'k');
  assert.equal(env.PATH, '/usr/bin');
  await ag.createSession(CWD);
  await ag.listSessions();
  assert.equal(agents.length, 1, 'one agy for every conversation of the window');
});

test("agy acp starts with the work plan plugin's chat page variable set to 1, and a channel that sets it keeps its own value", async (t) => {
  const fs = require('fs');
  const path = require('path');
  const planAgent = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'shared', 'plugin', 'antigravity', 'plan_agent.js'), 'utf8');
  const name = (/^const PANEL_ENV = '([A-Z0-9_]+)';$/m.exec(planAgent) || [])[1];
  assert.equal(name, 'AGENT_TOWER_ANTIGRAVITY_PANEL', 'the name plan_agent.js reads (PANEL_ENV)');
  const plain = setup(t);
  await plain.ag.start();
  assert.equal(plain.agents[0].launch.env[name], '1');
  assert.equal(plain.agents[0].launch.env.PATH, '/usr/bin', 'over the base environment');
  const own = setup(t, { env: { [name]: '0' } });
  await own.ag.start();
  assert.equal(own.agents[0].launch.env[name], '0', "the channel's variables go over it, as they go over Claude Code's");
});

test('initialize asks for ACP 1 and declares forms; the answer gives the agent, its capabilities and its sign-in methods', async (t) => {
  const { ag, agents } = setup(t);
  const started = await ag.start();
  const [init] = agents[0].sent('initialize');
  assert.equal(init.params.protocolVersion, 1);
  assert.deepEqual(init.params.clientCapabilities.elicitation, { form: {} });
  assert.deepEqual(init.params.clientCapabilities.fs, { readTextFile: false, writeTextFile: false });
  assert.equal(init.params.clientCapabilities.terminal, false);
  assert.equal(init.params.clientInfo.name, 'agent-tower');
  assert.deepEqual(started.agent, INITIALIZE_RESULT.agentInfo);
  assert.equal(started.version.text, '1.5.32');
  const info = ag.info();
  assert.deepEqual(info.authMethods.map((m) => m.id), ['oauth-personal', 'gemini-api-key', 'agent-platform']);
  assert.deepEqual(Object.keys(info.capabilities.sessionCapabilities).sort(), ['additionalDirectories', 'close', 'fork', 'list', 'load', 'resume']);
  assert.equal(ag.canFork(), true);
  const conv = await ag.createSession(CWD);
  assert.deepEqual(conv.attachments(), { images: true, files: true, selection: true, pdf: true, text: true });
  assert.equal(conv.programVersion(), '1.5.32');
});

test("an agy that speaks another version of ACP is refused, and its process stopped", async (t) => {
  const { EventEmitter } = require('events');
  const { PassThrough } = require('stream');
  const kids = [];
  const { ag } = setup(t, {
    startAcp: () => {
      const child = new EventEmitter();
      child.stdin = new PassThrough();
      child.stdout = new PassThrough();
      child.stderr = new PassThrough();
      child.exitCode = null;
      child.signalCode = null;
      child.kill = (sig) => { if (child.exitCode === null && !child.signalCode) { child.signalCode = sig; setImmediate(() => child.emit('exit', null, sig)); } return true; };
      child.stdin.setEncoding('utf8');
      child.stdin.on('data', (d) => {
        const msg = JSON.parse(String(d).trim().split('\n')[0]);
        child.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { ...INITIALIZE_RESULT, protocolVersion: 2 } })}\n`);
      });
      kids.push(child);
      return { child, stderrTail: () => '' };
    },
    restartFirstMs: 60000,
  });
  await assert.rejects(ag.start(), (e) => e instanceof EngineError && e.code === 'protocol' && /ACP version 2/.test(e.message));
  await until(() => kids[0].signalCode, 'the process stopped');
});

test("before a sign-in, a listing and a new conversation are refused with an EngineError 'auth'", async (t) => {
  const { ag } = setup(t, { env: { FAKE_AGY_SIGNED_IN: '0' } });
  const changes = [];
  ag.onDidChangeSessions((e) => changes.push(e));
  assert.equal(ag.needsSignIn(), false, 'not known before agy has said so');
  await assert.rejects(ag.listSessions({ cwd: CWD }), (e) => e instanceof EngineError && e.code === 'auth' && e.message === AUTH);
  assert.equal(ag.needsSignIn(), true);
  assert.ok(changes.length > 0, 'the lists are told');
  await assert.rejects(ag.createSession(CWD), (e) => e instanceof EngineError && e.code === 'auth' && e.message === AUTH);
  await assert.rejects(ag.openSession('00000000-0000-4000-8000-000000000001', { cwd: CWD }), (e) => e instanceof EngineError && e.code === 'auth');
});

test("a turn that agy refuses for want of a sign-in ends with an error of kind 'auth', and a sign-in clears it", async (t) => {
  const channel = { name: 'Antigravity', program: '', args: [], env: {} };
  const { ag, agents } = setup(t, { channels: [channel] });
  const conv = await ag.createSession(CWD);
  channel.env = { FAKE_AGY_SIGNED_IN: '0' };
  await ag.restart();
  const end = await conv.send('hello');
  assert.equal(end.reason, 'error');
  assert.deepEqual(end.error, { kind: 'auth', message: AUTH });
  assert.equal(ag.needsSignIn(), true);
  assert.equal(agents.length, 2);
  channel.env = {};
  await ag.restart();
  const rows = await ag.listSessions({ cwd: CWD });
  assert.equal(ag.needsSignIn(), false, 'cleared once agy answers a session request');
  assert.deepEqual(rows.map((r) => r.id), [conv.id]);
  assert.equal((await conv.send('hello again')).reason, 'endTurn');
});
