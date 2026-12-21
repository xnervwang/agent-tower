// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for src/host/sign-in.js: which engine and channel Sign In to an Agent uses, asked or named by the
 * command's arguments, and the terminal it opens.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fake = require('./fake-vscode');
const { createSignIn } = require('../../src/host/sign-in');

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
