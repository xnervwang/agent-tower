// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Through extension.js, with the window tests' fake backend playing an engine whose rewind offers Claude Code's
 * choices (AGENT_TOWER_CHAT_FAKE_REWIND): while a turn waits on a permission request, Rewind code to here puts the
 * files back and the conversation keeps its messages and its turn, Fork session and rewind code opens a copy with the
 * files back, and a rewind of the conversation is refused until the turn ends, as in the Claude Code panel.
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
process.env.AGENT_TOWER_CHAT_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'at-rewind-busy-'));
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
process.env.AGENT_TOWER_CHAT_FAKE_DEMO = '1';
process.env.AGENT_TOWER_CHAT_FAKE_PLAIN = '1';
process.env.AGENT_TOWER_CHAT_FAKE_REWIND = 'both,conversation,code';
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

test('while a turn waits, Rewind code to here and Fork session and rewind code put the files back; the conversation\'s rewind waits for the turn', async () => {
  control.state.config['agentTower.chat.openCodeNewConversationModel'] = 'fake/fake-small';
  const api = extension.activate(context);
  const opened = [];
  control.state.handlers['vscode.openWith'] = (uri) => opened.push(uri.toString());
  await control.state.handlers['agentTower.chat.newConversation']();
  const id = opened[0].slice('agenttowerchat-session:/'.length).split('/')[0];
  const provider = control.state.editors['agentTower.chat.chat'].provider;
  const panel = control.panel();
  await provider.resolveCustomEditor(provider.openCustomDocument(vscode.Uri.from({ scheme: 'agenttowerchat-session', path: `/${id}` })), panel);
  panel.fromPage({ type: 'ready' });
  const stopAsks = answerPageAsks(panel, control.state);
  test.after(stopAsks);
  const caps = () => panel.webview.posted.filter((m) => m.type === 'caps').pop() || {};
  await until(() => (caps().rewindModes || []).length === 3);

  const rowsOf = (p) => {
    const rows = [];
    for (const m of p.webview.posted) {
      if (m.type === 'reset') rows.splice(0, rows.length, ...m.items);
      else if (m.type === 'update') for (const it of m.items) { const i = rows.findIndex((r) => r.id === it.id); if (i >= 0) rows[i] = it; else rows.push(it); }
    }
    return rows;
  };
  const chatItems = () => rowsOf(panel).filter((r) => r.kind === 'user');
  const codeLines = () => rowsOf(panel).filter((r) => r.kind === 'other' && r.otherKind === 'codeRewind').map((r) => r.title);
  const say = async (text) => {
    const before = chatItems().length;
    panel.fromPage({ type: 'send', text });
    await until(() => chatItems().length > before && !api.test.snapshot(id).running);
  };
  await say('Say: first');
  await say('Say: second');
  const work = path.join(api.test.snapshot(id).cwd, 'rewound');
  fs.mkdirSync(work, { recursive: true });
  const file = path.join(work, 'a.txt');
  const wrote = (text) => {
    const db = readDb();
    const s = db.sessions[id];
    const msg = s.events.filter((e) => e.type === 'userMessage' && e.text === text).pop().messageId;
    s.writes = [{ msg, file, before: 'old\n' }];
    fs.writeFileSync(DB, JSON.stringify(db));
    fs.writeFileSync(file, 'new\n');
  };
  wrote('Say: second');
  const second = () => chatItems().find((u) => u.text === 'Say: second');
  const said = () => control.state.said[control.state.said.length - 1];

  /* A turn that waits on its permission request. */
  panel.fromPage({ type: 'send', text: 'Run the command `echo hi` with the shell tool, then reply with only the word ok.' });
  assert.ok(await until(() => api.test.snapshot(id).activity === 'waiting'), 'the turn waits on its request');

  control.state.answers = [['Rewind code', 'Rewind']];
  panel.fromPage({ type: 'rewind', itemId: second().id, mode: 'code' });
  await until(() => fs.readFileSync(file, 'utf8') === 'old\n');
  await until(() => codeLines().length === 1);
  assert.deepStrictEqual([said().message, fs.readFileSync(file, 'utf8'), codeLines(), api.test.snapshot(id).activity], ['Rewind code', 'old\n', ['Code rewind successful'], 'waiting'],
    'Rewind code to here asks, puts the file back and says so, and the turn still waits');
  assert.strictEqual(chatItems().length, 3, 'the conversation keeps its messages');

  wrote('Say: second');
  control.state.answers = [['Fork and rewind', 'Fork and rewind']];
  const tabs = opened.length;
  panel.fromPage({ type: 'forkFrom', itemId: second().id, code: true });
  await until(() => opened.length > tabs);
  assert.deepStrictEqual([said().message, fs.readFileSync(file, 'utf8'), api.test.snapshot(id).activity], ['Fork and rewind', 'old\n', 'waiting'],
    'Fork session and rewind code opens a copy with the file back, and the turn still waits');

  const asked = control.state.said.length;
  panel.fromPage({ type: 'rewind', itemId: second().id });
  panel.fromPage({ type: 'rewind', itemId: second().id, mode: 'conversation' });
  await until(() => control.state.said.filter((x) => x.kind === 'error').length >= 2);
  assert.deepStrictEqual(control.state.said.slice(asked).map((x) => [x.kind, x.message]), [['error', 'Stop the turn or wait for it to end before rewinding.'], ['error', 'Stop the turn or wait for it to end before rewinding.']],
    'what takes the conversation back says it waits for the turn, and asks nothing');
  assert.strictEqual(chatItems().length, 3);
  extension.deactivate();
});
