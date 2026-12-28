// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Through extension.js, with the window tests' fake backend playing an engine that forks to rewind the conversation, as
 * Claude Code's panel does (AGENT_TOWER_CHAT_FAKE_REWIND with 'forks'): Rewind session to here asks nothing, opens the
 * copy from before the message with the message in its box, leaves the files as they are, and archives the
 * conversation it went on from, which keeps the later messages.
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
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'at-rewind-session-'));
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
process.env.AGENT_TOWER_CHAT_FAKE_DEMO = '1';
process.env.AGENT_TOWER_CHAT_FAKE_PLAIN = '1';
process.env.AGENT_TOWER_CHAT_FAKE_REWIND = 'both,conversation,code,forks';
const extension = require('../../index');
test.after(() => extension.deactivate());

/* Agent Tower with the member archiving calls. */
const core = {
  version: '1.27.0',
  features: ['archive'],
  sources: [],
  archived: [],
  registerSource(s) { core.sources.push(s); return { accepted: true, code: '', reason: '', registration: { dispose() {} } }; },
  async archive({ sourceId, sessionIds }) { core.archived.push([sourceId, sessionIds.slice()]); return sessionIds.map((sessionId) => ({ sessionId, outcome: 'archived' })); },
};
const memo = new Map();
const context = {
  subscriptions: [],
  secrets: control.secrets,
  extensionPath: ROOT,
  extensionUri: vscode.Uri.file(ROOT),
  globalStorageUri: vscode.Uri.file(path.join(HOME, 'storage')),
  globalState: { get: (k, d) => (memo.has(k) ? memo.get(k) : d), update: async (k, v) => { memo.set(k, v); } },
  extension: { packageJSON: { version: '0.0.1' } },
};
/* Polls f until it gives a truthy value, or gives its last value after `ms`: each condition is one the conversation
   reaches on its own, and the bound only ends a run that hangs. */
const until = async (f, ms = 60000) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v || Date.now() > end) return v; await new Promise((r) => setTimeout(r, 20)); } };
const DB = path.join(HOME, 'fake-backend.json');
const readDb = () => JSON.parse(fs.readFileSync(DB, 'utf8'));

test('Rewind session to here asks nothing, goes on in a copy from before the message, and archives the one it left', async () => {
  control.state.config['agentTower.chat.openCodeNewConversationModel'] = 'fake/fake-small';
  const api = extension.activate(context, { core });
  const opened = [];
  control.state.handlers['vscode.openWith'] = (uri) => opened.push(uri.toString());
  await control.state.handlers['agentTower.chat.newConversation']();
  const idOf = (uri) => uri.slice('agenttowerchat-session:/'.length).split('/')[0];
  const id = idOf(opened[0]);
  const provider = control.state.editors['agentTower.chat.chat'].provider;
  const panel = control.panel();
  await provider.resolveCustomEditor(provider.openCustomDocument(vscode.Uri.from({ scheme: 'agenttowerchat-session', path: `/${id}` })), panel);
  panel.fromPage({ type: 'ready' });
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
    const replied = api.test.snapshot(id).lastReplyAt || 0;
    panel.fromPage({ type: 'send', text });
    assert.ok(await until(() => { const s = api.test.snapshot(id); return users().length > before && s.activity === 'stopped' && (s.lastReplyAt || 0) > replied; }),
      `the page has "${text}" and its turn ended with a reply`);
    assert.ok(await until(() => readDb().sessions[id].events.some((e) => e.type === 'userMessage' && e.text === text)), `OpenCode keeps "${text}"`);
  }
  const file = path.join(api.test.snapshot(id).cwd, 'kept.txt');
  const db = readDb();
  db.sessions[id].writes = [{ msg: db.sessions[id].events.filter((e) => e.type === 'userMessage').pop().messageId, file, before: 'old\n' }];
  fs.writeFileSync(DB, JSON.stringify(db));
  fs.writeFileSync(file, 'new\n');
  const second = users().find((u) => u.text === 'Say: second');
  const asked = control.state.said.length;

  panel.fromPage({ type: 'rewind', itemId: second.id, mode: 'conversation' });
  assert.ok(await until(() => opened.length > 1), 'the copy opens in a tab');
  assert.strictEqual(control.state.said.length, asked, 'no box asks first');
  const copy = idOf(opened[1]);
  assert.notStrictEqual(copy, id);
  assert.deepStrictEqual([fs.readFileSync(file, 'utf8'), readDb().sessions[copy].events.filter((e) => e.type === 'userMessage').map((e) => e.text),
    readDb().sessions[id].events.filter((e) => e.type === 'userMessage').map((e) => e.text)], ['new\n', ['Say: first'], ['Say: first', 'Say: second']],
  'the files stay, the copy has the messages before the one rewound to, and the conversation it left keeps all of its own');
  assert.ok(await until(() => core.archived.length > 0), 'Agent Tower is asked to archive the one it left');
  assert.deepStrictEqual(core.archived.map(([, ids]) => ids), [[id]], 'the conversation it left is archived');

  const next = control.panel();
  await provider.resolveCustomEditor(provider.openCustomDocument(vscode.Uri.from({ scheme: 'agenttowerchat-session', path: `/${copy}` })), next);
  next.fromPage({ type: 'ready' });
  assert.ok(await until(() => next.webview.posted.some((m) => m.type === 'compose' || m.type === 'draft')), "the copy's page is given its box");
  const box = next.webview.posted.find((m) => m.type === 'compose' || m.type === 'draft');
  assert.strictEqual((box.draft !== undefined ? box.draft : box.text), 'Say: second', 'the message is back in the copy\'s box');
  extension.deactivate();
});
