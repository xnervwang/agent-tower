// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for src/host/sign-in.js: which engine and channel Sign In to an Agent uses, asked or named by the
 * command's arguments, and the terminal it opens. Antigravity is asked first whether agy is signed in on the channel:
 * through the window's engines (src/engines/index.js) to the Antigravity engine, which runs the stand-in agy
 * (test/fake-agy.js) with `login --status`, and with stand-in engines for what the engine can answer.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');
const { createSignIn } = require('../../src/host/sign-in');
const { createBackend } = require('../../../src/engines');
const remote = require('../../../src/agent-host/remote');
const { dirs } = require('../../../src/agent-host/dirs');

const FAKE_AGY = path.join(__dirname, '..', '..', '..', 'test', 'fake-agy.js');
const AGAIN = 'Sign In Again';
const flush = () => new Promise((r) => setImmediate(r));

const engine = (id, label, channels, program = `/bin/${id}`) => ({ id, label, loginArgs: ['login'], program: async () => program, channels: () => channels });
const CLAUDE = engine('claude', 'Claude Code', [{ name: 'Default', program: '', args: [], env: {} }]);
const CODEX = engine('codex', 'Codex', [{ name: 'Default', program: '', args: [], env: {} }, { name: 'Work', program: '/opt/codex', args: ['--profile', 'work'], env: { A: '1' } }]);

function setup(engines = [CLAUDE, CODEX]) {
  const { vscode, control } = fake.create();
  const terminals = [];
  vscode.window.createTerminal = (o) => { terminals.push(o); return { show() {} }; };
  const signIn = createSignIn({ vscode, engines: () => [engine('opencode', 'OpenCode', []), ...engines] });
  return { signIn, control, terminals };
}

test('without arguments the user picks the engine and then its channel', async () => {
  const { signIn, control, terminals } = setup();
  control.state.pickAnswer = (list) => list.find((x) => x.label === 'Codex' || x.label === 'Work');
  assert.equal(await signIn(), true);
  assert.deepEqual(control.state.picks.map((p) => p.opts.title), ['Sign in to', 'Sign in to Codex: choose a channel']);
  assert.deepEqual(control.state.picks[0].list.map((x) => x.label), ['Claude Code', 'Codex'], 'OpenCode signs in through its own wizard');
  assert.deepEqual(terminals.map((t) => [t.name, t.shellPath, t.shellArgs]), [['Codex: Sign In (Work)', '/opt/codex', ['--profile', 'work', 'login']]]);
});

test('an engine id signs in to that engine without asking which; a channel name picks that channel', async () => {
  let s = setup();
  s.control.state.pickAnswer = (list) => list.find((x) => x.label === 'Default');
  assert.equal(await s.signIn('codex'), true);
  assert.deepEqual(s.control.state.picks.map((p) => p.opts.title), ['Sign in to Codex: choose a channel'], 'only the channel is asked');
  assert.equal(s.terminals[0].name, 'Codex: Sign In (Default)');

  s = setup();
  assert.equal(await s.signIn('codex', 'Work'), true);
  assert.deepEqual(s.control.state.picks, [], 'nothing is asked');
  assert.equal(s.terminals[0].shellPath, '/opt/codex');

  s = setup();
  assert.equal(await s.signIn('claude'), true);
  assert.deepEqual(s.control.state.picks, [], 'an engine with one channel asks nothing');
  assert.equal(s.terminals[0].name, 'Claude Code: Sign In (Default)');
});

test('an engine or channel that is not there is said, and nothing opens', async () => {
  const s = setup([CLAUDE]);
  assert.equal(await s.signIn('codex'), false);
  assert.equal(await s.signIn('claude', 'Nowhere'), false);
  assert.equal(await s.signIn('opencode'), false);
  assert.deepEqual(s.control.state.said.map((x) => [x.kind, x.message]), [
    ['warning', 'Codex is not available here.'],
    ['warning', 'Claude Code has no channel named "Nowhere" in the settings.'],
    ['warning', 'There is no agent named opencode to sign in to here.'],
  ]);
  assert.deepEqual(s.terminals, []);
  const none = setup([]);
  assert.equal(await none.signIn(), false);
  assert.equal(none.control.state.said[0].message, 'Neither Claude Code nor Codex is available here.');
  const lost = setup([engine('codex', 'Codex', [{ name: 'Default', program: '', args: [], env: {} }], '')]);
  assert.equal(await lost.signIn('codex'), false);
  assert.equal(lost.control.state.said[0].message, 'Codex is not installed. Install it, or set the program of a channel in the settings.');
  assert.deepEqual(lost.control.state.said[0].buttons, ['Install Codex'], 'with Install Codex, which runs Install an Agent for it');
});

test('arguments that are not names, as a context menu passes, are left out', async () => {
  const s = setup([CODEX]);
  s.control.state.pickAnswer = (list) => list[0];
  assert.equal(await s.signIn({ path: '/x' }, 42), true);
  assert.deepEqual(s.control.state.picks.map((p) => p.opts.title), ['Sign in to Codex: choose a channel']);
});

test("the sign-in's terminal closing is heard, for the account to be read again", async () => {
  const { vscode } = fake.create();
  const closers = [];
  vscode.window.onDidCloseTerminal = (fn) => { closers.push(fn); return { dispose() { closers.splice(closers.indexOf(fn), 1); } }; };
  const made = [];
  vscode.window.createTerminal = (o) => { const t = { ...o, show() {} }; made.push(t); return t; };
  const heard = [];
  const signIn = createSignIn({ vscode, engines: () => [CLAUDE], onClosed: (id) => heard.push(id) });
  assert.equal(await signIn('claude'), true);
  for (const fn of closers.slice()) fn({ name: 'another terminal' });
  assert.deepEqual(heard, [], 'another terminal closing is not it');
  for (const fn of closers.slice()) fn(made[0]);
  assert.deepEqual([heard, closers.length], [['claude'], 0], 'heard once, and no longer listened for');
});

test("Antigravity signs in as the other agents do, with agy acp --login on its channel, and is named when it is missing", async () => {
  const AGY = { id: 'antigravity', label: 'Antigravity', loginArgs: ['acp', '--login'], program: async () => '/bin/agy', channels: () => [{ name: 'Antigravity', program: '', args: [], env: {} }] };
  let s = setup([CLAUDE, AGY]);
  s.control.state.pickAnswer = (list) => list.find((x) => x.label === 'Antigravity');
  assert.equal(await s.signIn(), true);
  assert.deepEqual(s.control.state.picks[0].list.map((x) => x.label), ['Claude Code', 'Antigravity'], 'it is among the agents to pick');
  assert.deepEqual(s.terminals.map((t) => [t.name, t.shellPath, t.shellArgs]), [['Antigravity: Sign In (Antigravity)', '/bin/agy', ['acp', '--login']]]);
  s = setup([CLAUDE]);
  assert.equal(await s.signIn('antigravity'), false);
  assert.deepEqual(s.control.state.said.map((x) => x.message), ['Antigravity is not available here.']);
});

/* The window's engines with Antigravity's alone, its one channel `name` running the stand-in agy through node, `env`
   the channel's environment. */
function windowWithAgy(t, name, env = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-signin-agy-'));
  const channels = () => [{ name, program: process.execPath, args: [FAKE_AGY], env }];
  const backend = createBackend({ engines: { antigravity: { channels, onDidChangeChannels: () => ({ dispose() {} }), dataDir: path.join(dir, 'data'), env: { PATH: '' }, home: dir } } });
  t.after(async () => { await backend.dispose(); fs.rmSync(dir, { recursive: true, force: true }); });
  const { vscode, control } = fake.create();
  const terminals = [];
  vscode.window.createTerminal = (o) => { terminals.push(o); return { show() {} }; };
  const signIn = createSignIn({ vscode, engines: () => backend.engines() });
  return { signIn, control, terminals };
}

test('Antigravity signed in on the channel opens no terminal: it says so, with Sign In Again, which opens it', async (t) => {
  const s = windowWithAgy(t, 'Stand-in agy');
  assert.equal(await s.signIn('antigravity'), false, 'no terminal opens');
  assert.deepEqual(s.terminals.map((x) => [x.name, x.shellPath, x.shellArgs]), [], 'agy login --status said the channel is signed in, so no sign-in runs');
  assert.deepEqual(s.control.state.said.map((x) => [x.kind, x.message, x.buttons]), [['info', 'Antigravity is signed in as tester@example.com.', [AGAIN]]],
    'it names the account agy login --status reports, and no channel where it has only the one');
  s.control.state.answers.push(['is signed in as', AGAIN]);
  assert.equal(await s.signIn('antigravity'), false);
  await flush();
  assert.deepEqual(s.terminals.map((x) => [x.name, x.shellPath, x.shellArgs]), [['Antigravity: Sign In (Stand-in agy)', process.execPath, [FAKE_AGY, 'acp', '--login']]],
    'Sign In Again opens the sign-in as before, to sign in with another account');
});

test('Antigravity not signed in on the channel opens the terminal as before', async (t) => {
  const s = windowWithAgy(t, 'Stand-in agy', { FAKE_AGY_SIGNED_IN: '0' });
  assert.equal(await s.signIn('antigravity'), true);
  assert.deepEqual(s.terminals.map((x) => [x.name, x.shellPath, x.shellArgs]), [['Antigravity: Sign In (Stand-in agy)', process.execPath, [FAKE_AGY, 'acp', '--login']]]);
  assert.deepEqual(s.control.state.said, [], 'nothing is said');
});

/* An Antigravity engine as the window's engines give it, whose signedIn(channel) is `signedIn`. */
const agyAsking = (signedIn) => ({ id: 'antigravity', label: 'Antigravity', loginArgs: ['acp', '--login'], program: async () => '/bin/agy',
  channels: () => [{ name: 'Antigravity', program: '', args: [], env: {} }, { name: 'Work', program: '', args: ['--profile', 'work'], env: {} }], signedIn });

test('Antigravity is asked on the channel picked or named, and one it cannot answer for, or not in time, still opens the terminal', async () => {
  const asked = [];
  let s = setup([agyAsking(async (name) => { asked.push(name); return { signedIn: name === 'Work', command: '/bin/agy login --status', failed: name === 'Work' ? '' : 'exited with code 1' }; })]);
  assert.equal(await s.signIn('antigravity', 'Work'), false, 'signed in on Work');
  assert.equal(await s.signIn('antigravity', 'Antigravity'), true, 'not signed in on the other');
  assert.deepEqual(asked, ['Work', 'Antigravity']);
  assert.deepEqual(s.terminals.map((x) => [x.name, x.shellArgs]), [['Antigravity: Sign In (Antigravity)', ['acp', '--login']]]);
  assert.deepEqual(s.control.state.said.map((x) => x.message), ['Antigravity is already signed in on the "Work" channel.'],
    'with no account in the answer it says it is signed in, naming the channel among several');
  s = setup([agyAsking(async () => ({ signedIn: true, account: 'lee@example.com', command: '/bin/agy login --status', failed: '' }))]);
  assert.equal(await s.signIn('antigravity', 'Work'), false);
  assert.deepEqual(s.control.state.said.map((x) => x.message), ['Antigravity is signed in as lee@example.com on the "Work" channel.'], 'and with the account');

  for (const [what, ask, opts] of [
    ['an engine that rejects', async () => { throw new Error('Antigravity is not installed'); }],
    ['an answer with no signedIn', async () => null],
    ['an engine that does not answer in time', () => new Promise(() => {}), { signedInWaitMs: 50 }],
  ]) {
    const { vscode, control } = fake.create();
    const terminals = [];
    vscode.window.createTerminal = (o) => { terminals.push(o); return { show() {} }; };
    const signIn = createSignIn({ vscode, engines: () => [agyAsking(ask)], ...(opts || {}) });
    assert.equal(await signIn('antigravity', 'Work'), true, what);
    assert.deepEqual([terminals.map((x) => x.name), control.state.said], [['Antigravity: Sign In (Work)'], []], `${what}: the terminal opens as before`);
  }
  s = setup([{ ...agyAsking(undefined) }]);
  assert.equal(await s.signIn('antigravity', 'Work'), true, 'an engine with no such call, as a host of an earlier build, signs in as before');
});

test("with the engines in the conversation host, the window's Antigravity asks the host's engine once the host lists the call", async (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-signin-host-'));
  const calls = [];
  let note = () => {};
  const client = {
    connected: true, hello: {},
    ensure: () => Promise.resolve(),
    request: async (method, params) => {
      if (method === 'program') return '/bin/agy';
      if (method === 'engineCall') { calls.push([params.engine, params.name, params.args]); return { signedIn: true, command: '/bin/agy login --status', failed: '' }; }
      return null;
    },
    notify() {},
    onNotification(fn) { note = fn; return { dispose() {} }; },
    onReconnect() { return { dispose() {} }; },
    onDisconnect() { return { dispose() {} }; },
    nudge() {}, close() {},
  };
  const backend = remote.createBackend({ dirs: dirs(base), version: 't', build: '', installed: 0, makeClient: () => client,
    engines: { antigravity: { channels: () => [{ name: 'Antigravity', program: '', args: [], env: {} }], storageDir: base } } });
  t.after(async () => { await backend.dispose(); fs.rmSync(base, { recursive: true, force: true }); });
  const { vscode, control } = fake.create();
  const terminals = [];
  vscode.window.createTerminal = (o) => { terminals.push(o); return { show() {} }; };
  const signIn = createSignIn({ vscode, engines: () => backend.engines() });

  assert.equal(await signIn('antigravity'), true, 'before the host says which calls its engine has, the terminal opens as before');
  assert.deepEqual([calls, terminals.map((x) => x.name)], [[], ['Antigravity: Sign In (Antigravity)']]);
  note('meta', { engines: [{ id: 'antigravity', label: 'Antigravity', loginArgs: ['acp', '--login'] }], caps: { antigravity: { remoteCalls: ['statusRows', 'mcpListing', 'signedIn'] } }, info: null, fallback: 'antigravity' });
  assert.equal(await signIn('antigravity'), false);
  assert.deepEqual(calls, [['antigravity', 'signedIn', ['Antigravity']]], "the host's engine is asked, on the window's channel");
  assert.deepEqual([terminals.length, control.state.said.map((x) => x.message)], [1, ['Antigravity is already signed in.']],
    'with the one channel, named after the agent, no channel is named');
});
