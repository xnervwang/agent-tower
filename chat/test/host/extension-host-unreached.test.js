// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Through extension.js with agentTower.chat.runInBackground on, where the background process's entry turns this
 * window's connection away (a socket this user may not connect to, so that the window starts no host of its own): a new
 * Claude Code conversation that could not reach the background process says so in the words of the background
 * process's other notices (src/host/background.js), naming neither the entry nor any other path of this machine, where
 * it used to give the connection's error as it was. The conversation is not said to be not installed either
 * (src/host/agent-install.js): nothing could say where the program is.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');

const skip = process.platform === 'win32' ? 'a named pipe has no file mode to turn the window away with'
  : typeof process.getuid === 'function' && process.getuid() === 0 ? 'root connects whatever the mode' : false;

const ROOT = path.join(__dirname, '..', '..');
const TOP = path.join(ROOT, '..');
const { vscode, control } = fake.create();
fake.install(vscode);
const BASE = fs.mkdtempSync(path.join(os.tmpdir(), 'at-unreached-ext-'));
const dir = (name) => { const p = path.join(BASE, name); fs.mkdirSync(p, { recursive: true }); return p; };
process.env.HOME = dir('home');
process.env.USERPROFILE = process.env.HOME;
process.env.PATH = dir('path');
process.env.AGENT_TOWER_CHAT_HOME = dir('chat');
process.env.AGENT_TOWER_HOST_HOME = dir('h');
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
control.state.config['agentTower.chat.runInBackground'] = true;
control.state.config['agentTower.chat.engine'] = 'claude';
control.state.config['agentTower.chat.openCodeNewConversationModel'] = '';

const extension = require('../../index');
let entry = null;
test.after(async () => {
  extension.deactivate();
  if (entry) await new Promise((r) => entry.close(() => r()));
  try { fs.rmSync(BASE, { recursive: true, force: true }); } catch (_) { /* left for the system's cleanup */ }
});

const memento = (m) => ({ get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { m.set(k, v); }, keys: () => [...m.keys()] });
const context = {
  subscriptions: [],
  secrets: control.secrets,
  extensionPath: ROOT,
  extensionUri: vscode.Uri.file(ROOT),
  globalStorageUri: vscode.Uri.file(dir('storage')),
  globalState: memento(new Map()),
  workspaceState: memento(new Map()),
  extension: { packageJSON: { version: '0.0.1' } },
};

test('a new conversation that could not reach the background process says so in its words, naming no path of this machine', { skip }, async () => {
  const d = require(path.join(TOP, 'src', 'agent-host', 'dirs.js')).dirs();
  fs.mkdirSync(path.dirname(d.socket), { recursive: true });
  entry = net.createServer((s) => s.destroy());
  await new Promise((resolve, reject) => { entry.once('error', reject); entry.listen(d.socket, resolve); });
  fs.chmodSync(d.socket, 0);
  const api = extension.activate(context);
  assert.strictEqual(api.test.usesHost(), true, 'the conversations run in the background process');
  const opened = [];
  control.state.handlers['vscode.openWith'] = (uri) => { opened.push(String(uri)); };
  assert.strictEqual(await control.state.handlers['agentTower.chat.newConversation'](), false, 'no conversation was started');
  const errors = control.state.said.filter((s) => s.kind === 'error').map((s) => s.message);
  assert.deepStrictEqual(errors, ['The background process could not be reached: this window is not allowed to connect to it.'],
    'one notice, in the words of the background process\'s notices');
  const all = control.state.said.map((s) => String(s.message));
  assert.deepStrictEqual(all.filter((m) => m.includes(BASE) || m.includes(d.socket) || m.includes(os.tmpdir())), [], 'no notice names a path of this machine');
  assert.deepStrictEqual([all.filter((m) => /not installed/.test(m)), opened, api.test.hostStarts()], [[], [], 0],
    'nothing says Claude Code is not installed, no tab opened, and the window started no host');
});
