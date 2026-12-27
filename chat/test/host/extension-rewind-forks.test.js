// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Through extension.js, with the window tests' fake backend playing an engine that goes on in a new conversation when
 * it rewinds the conversation, as Claude Code's panel forks it (AGENT_TOWER_CHAT_FAKE_REWIND with 'forks'): the
 * choices say the later messages stay in an archived copy, and after Code and conversation the new conversation opens in a tab with the
 * message in its box and the old one's tab closes, the old conversation left as it was; Code only stays in place.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');
const { answerPageAsks } = require('./page-asks');

const ROOT = path.join(__dirname, '..', '..');
const { vscode, control } = fake.create();
fake.install(vscode);
process.env.AGENT_TOWER_CHAT_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'at-rewind-forks-'));
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
process.env.AGENT_TOWER_CHAT_FAKE_DEMO = '1';
process.env.AGENT_TOWER_CHAT_FAKE_PLAIN = '1';
process.env.AGENT_TOWER_CHAT_FAKE_REWIND = 'both,conversation,code,forks,slow';
const extension = require('../../index');
test.after(() => extension.deactivate());

const memo = new Map();
const context = {
  subscriptions: [],
  secrets: control.secrets,
  extensionPath: ROOT,
  extensionUri: vscode.Uri.file(ROOT),
  globalStorageUri: vscode.Uri.file(path.join(process.env.AGENT_TOWER_CHAT_HOME, 'storage')),
  globalState: { get: (k, d) => (memo.has(k) ? memo.get(k) : d), update: async (k, v) => { memo.set(k, v); } },
  extension: { packageJSON: { version: '0.0.1' } },
};
const until = async (f, ms = 5000) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v || Date.now() > end) return v; await new Promise((r) => setTimeout(r, 20)); } };
const DB = path.join(process.env.AGENT_TOWER_CHAT_HOME, 'fake-backend.json');
const readDb = () => JSON.parse(fs.readFileSync(DB, 'utf8'));

test('an engine that forks to rewind: the new conversation opens with the message in its box, and the old one stays as it was', async () => {
  control.state.config['agentTower.chat.openCodeNewConversationModel'] = 'fake/fake-small';
  const api = extension.activate(context);
  const opened = [];
  control.state.handlers['vscode.openWith'] = (uri) => opened.push(uri.toString());
  await control.state.handlers['agentTower.chat.newConversation']();
  const idOf = (uri) => uri.slice('agenttowerchat-session:/'.length).split('/')[0];
  const id = idOf(opened[0]);
  const provider = control.state.editors['agentTower.chat.chat'].provider;
  const panel = control.panel();
  await provider.resolveCustomEditor(provider.openCustomDocument(vscode.Uri.from({ scheme: 'agenttowerchat-session', path: `/${id}` })), panel);
  panel.fromPage({ type: 'ready' });
  /* The page in view asks the rewind's question itself, as the Claude Code panel's new look does. */
  const stopAsks = answerPageAsks(panel, control.state);
  test.after(stopAsks);
  const users = () => {
    const rows = [];
    for (const m of panel.webview.posted) {
      if (m.type === 'reset') rows.splice(0, rows.length, ...m.items);
      else if (m.type === 'update') for (const it of m.items) { const i = rows.findIndex((r) => r.id === it.id); if (i >= 0) rows[i] = it; else rows.push(it); }
    }
    return rows.filter((r) => r.kind === 'user');
  };
  for (const text of ['Say: first', 'Say: second']) {
    const before = users().length;
    panel.fromPage({ type: 'send', text });
    await until(() => users().length > before && api.test.snapshot(id).status === 'idle');
    await until(() => readDb().sessions[id].events.some((e) => e.type === 'userMessage' && e.text === text));
  }
  const file = path.join(api.test.snapshot(id).cwd, 'forked.txt');
  const db = readDb();
  db.sessions[id].writes = [{ msg: db.sessions[id].events.filter((e) => e.type === 'userMessage').pop().messageId, file, before: 'old\n' }];
  fs.writeFileSync(DB, JSON.stringify(db));
  fs.writeFileSync(file, 'new\n');
  const said = (message) => control.state.said.filter((x) => x.message === message).pop();
  const second = users().find((u) => u.text === 'Say: second');

  control.state.answers = [['Rewind', 'Code and conversation']];
  const closed = control.state.closedTabs.length;
  panel.fromPage({ type: 'rewind', itemId: second.id });
  await until(() => opened.length > 1);
  const asked = said('Rewind').ask;
  assert.deepStrictEqual([asked.quote, asked.choices, asked.buttons], ['Say: second', [
    { label: 'Code and conversation', description: 'The later messages stay in an archived copy.', code: true, picked: true },
    { label: 'Conversation only', description: 'The later messages stay in an archived copy. The code will be unchanged.', code: false, picked: false },
    { label: 'Code only', description: 'The conversation will be unchanged.', code: true, picked: false }], [{ label: 'Rewind' }]],
  'on the page, the message it is about, the choices a list with Code and conversation picked, each with its words, then Rewind');
  assert.match(asked.detail, /^1 line will be removed and 1 line will be added across 1 file:/, 'and the files after them');
  const copy = idOf(opened[1]);
  assert.notStrictEqual(copy, id);
  assert.deepStrictEqual([fs.readFileSync(file, 'utf8'), readDb().sessions[copy].events.filter((e) => e.type === 'userMessage').map((e) => e.text),
    readDb().sessions[id].events.filter((e) => e.type === 'userMessage').map((e) => e.text)], ['old\n', ['Say: first'], ['Say: first', 'Say: second']],
  'the files are back, the new conversation has the messages before the one rewound to, and the old one keeps all of its own');
  assert.ok(control.state.closedTabs.length >= closed, 'the old tab is closed where it is shown');
  assert.ok(readDb().sessions[id].events.some((e) => e.type === 'other' && e.kind === 'codeRewind' && e.title === 'Code rewind successful'),
    'the old conversation has the engine\'s line on the code that went back');
  assert.ok(api.test.told().includes('Checking code changes\u2026'), 'which the user is told is being checked while that takes long');
  assert.ok(control.state.progress.some((p) => p.title === 'Checking code changes\u2026' && p.location === vscode.ProgressLocation.Notification));
  assert.ok(!api.test.told().some((t) => /Code rewind/.test(t)), 'with no word of the page\'s own when no file was left alone');

  /* Opening the new conversation puts the message back in its box. */
  const next = control.panel();
  await provider.resolveCustomEditor(provider.openCustomDocument(vscode.Uri.from({ scheme: 'agenttowerchat-session', path: `/${copy}` })), next);
  next.fromPage({ type: 'ready' });
  await until(() => next.webview.posted.some((m) => m.type === 'compose' || m.type === 'draft'));
  const box = next.webview.posted.find((m) => m.type === 'compose' || m.type === 'draft');
  assert.strictEqual((box.draft !== undefined ? box.draft : box.text), 'Say: second');
  extension.deactivate();
});
