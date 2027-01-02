// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * extension.js in a window with no OpenCode program (missing-opencode-backend.js finds one only once it is under
 * AGENT_TOWER_CHAT_HOME): the first look after the window starts gives the session list OpenCode's grey icon, before any
 * conversation is started; starting one asks in a modal dialog, with the install command and Agent Tower's download,
 * and starts nothing when dismissed; once the program is there, Installed, Check Again starts it and gives the icon its
 * colour back. One the session list asks for is answered at once, as the dialog may wait longer than the list does.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const { vscode, control } = fake.create();
fake.install(vscode);
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'at-ext-notinst-'));
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(__dirname, 'missing-opencode-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
const dl = require('../../src/opencode/download');
const { STEPS } = require('../../src/host/agent-install');
const extension = require('../../index');

const fetched = [];
dl.download = async (opts) => { fetched.push(opts); return { ok: false, said: 'not in this check' }; };
const settle = (ms = 50) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 5000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v || Date.now() > end) return v; await settle(20); } };
const context = {
  subscriptions: [],
  secrets: control.secrets,
  extensionPath: ROOT,
  extensionUri: vscode.Uri.file(ROOT),
  globalStorageUri: vscode.Uri.file(path.join(HOME, 'storage')),
  extension: { packageJSON: { version: '0.0.1' } },
};
const DIALOG = 'OpenCode is not installed.';
const dialogs = () => control.state.said.filter((s) => s.message === DIALOG || s.message === 'OpenCode is still not found.');
const grey = (source) => { const icons = source.rowIcons; return !!(icons && icons.missing); };

let api;
test('no OpenCode: the first look gives the New bar its grey icon; a new conversation asks, and starts nothing when dismissed', async () => {
  api = extension.activate(context);
  await api.test.registered;
  const source = api.test.source;
  assert.ok(await until(() => grey(source)), 'the look once the window has started gives the session list the grey icon, before any conversation is started');
  assert.strictEqual(dialogs().length, 0, 'and asks nothing yet');
  const icons = source.rowIcons;
  assert.match(fs.readFileSync(icons.missing.dark.fsPath, 'utf8'), /fill="#808080"/);
  assert.strictEqual(icons.closed, api.test.source.rowIcons.closed, 'its other icons as before');

  assert.strictEqual(await control.state.handlers['agentTower.chat.newConversation'](), false, 'dismissed: no conversation');
  const [d] = dialogs();
  assert.ok(d, 'a dialog says OpenCode is not installed');
  assert.strictEqual(d.kind, 'warning');
  assert.strictEqual(d.options && d.options.modal, true, 'a modal one');
  assert.ok(d.options.detail.endsWith(`\n\n${process.platform === 'win32' ? STEPS.opencode.win32 : STEPS.opencode.posix}\n\nThen choose "Installed, Check Again".`), d.options.detail);
  assert.deepStrictEqual(d.buttons, ['Download OpenCode', 'Installed, Check Again', 'Copy Install Command', 'How to Install']);
  assert.strictEqual(control.state.said.filter((s) => /^OpenCode was not found\./.test(s.message)).length, 0, 'it is the one thing said: nothing was started that failed');
  assert.deepStrictEqual(fetched, [], 'nothing downloaded');
  assert.strictEqual(await control.state.handlers['agentTower.chat.newConversation'](), false);
  assert.strictEqual(dialogs().length, 2, 'each new conversation asks again');
});

test('the session list is answered at once while the dialog waits for the user', async () => {
  const source = api.test.source;
  let answer;
  const held = new Promise((r) => { answer = r; });
  control.state.answers.unshift([DIALOG, held]);
  const before = dialogs().length;
  const started = Date.now();
  const res = await source.runSessionAction('create', [], { where: 'tab' });
  assert.ok(Date.now() - started < 3000, 'not after the dialog');
  assert.deepStrictEqual(res.results.map((r) => [r.sessionId, r.outcome]), [['', 'done']], 'with no id: the core takes the next new conversation shown here');
  assert.ok(await until(() => dialogs().length === before + 1), 'and the dialog is up');
  answer(undefined);
  await settle();
  control.state.answers.shift();
});

test('installed while the dialog is up, Installed, Check Again starts the conversation and the icon gets its colour back', async () => {
  const source = api.test.source;
  let told = 0;
  source.onDidChangeRowIcons(() => { told++; });
  assert.strictEqual(grey(source), true, 'grey until then');
  const before = dialogs().length;
  /* The user installs OpenCode once the dialog is up, then picks Installed, Check Again. */
  const installsThenChecks = { then(resolve) {
    fs.mkdirSync(dl.home(), { recursive: true });
    fs.writeFileSync(dl.executable(), '#!/bin/sh\n', { mode: 0o755 });
    resolve('Installed, Check Again');
  } };
  control.state.answers.unshift([DIALOG, installsThenChecks]);
  assert.strictEqual(await control.state.handlers['agentTower.chat.newConversation'](), true, 'started');
  assert.strictEqual(dialogs().length, before + 1, 'after the one dialog');
  assert.ok(control.state.commands.some((c) => c[0] === 'vscode.openWith'), 'its chat tab opens');
  assert.strictEqual(grey(source), false, 'no grey icon');
  assert.ok(told >= 1, 'and the session list is told');
  control.state.answers.shift();
  assert.strictEqual(await control.state.handlers['agentTower.chat.newConversation'](), true, 'the next one asks nothing');
  assert.strictEqual(dialogs().length, before + 1);
});

test.after(() => {
  const d = extension.deactivate();
  return Promise.resolve(d).then(() => fs.rmSync(HOME, { recursive: true, force: true }));
});
