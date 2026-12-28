// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Through extension.js, with New Conversation set to start Codex: the empty sidebar shows a new Codex conversation's
 * page, as it does for Claude Code, with no tab and no thread started; its first message starts a conversation of its
 * own, which takes the view, is sent that message and is started with what was picked on the page (model, effort, plan
 * mode); the one that waited is let go. Codex here is the stand-in app-server (test/fake-codex-app-server.js) with
 * test/fake-codex/modes.js, whose requests are logged.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const REPO = path.join(ROOT, '..');
const { vscode, control } = fake.create();
fake.install(vscode);
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'na-ext-codex-standby-'));
const CODEX_HOME = path.join(HOME, 'codex');
fs.mkdirSync(CODEX_HOME);
const LOG = path.join(HOME, 'requests.jsonl');
const STATE = path.join(HOME, 'modes.json');
fs.writeFileSync(STATE, '{}');
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
control.state.config['agentTower.chat.codex.channels'] = [{ name: 'Test', program: process.execPath, args: [path.join(REPO, 'test', 'fake-codex-app-server.js')],
  env: { FAKE_CODEX_EXTRA: path.join(REPO, 'test', 'fake-codex', 'modes.js'), FAKE_MODES_STATE: STATE, FAKE_CODEX_LOG: LOG, CODEX_HOME } }];
control.state.config['agentTower.chat.engine'] = 'codex';
const extension = require('../../index');
const sidebarMod = require('../../src/host/chat-sidebar');
test.after(() => extension.deactivate());

const memento = (m) => ({ get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { if (v === undefined) m.delete(k); else m.set(k, v); }, keys: () => [...m.keys()] });
const context = {
  subscriptions: [],
  secrets: control.secrets,
  extensionPath: ROOT,
  extensionUri: vscode.Uri.file(ROOT),
  globalStorageUri: vscode.Uri.file(path.join(HOME, 'storage')),
  globalState: memento(new Map()),
  workspaceState: memento(new Map()),
  extension: { packageJSON: { version: '0.0.1' } },
};
/* Waits for fn() to hold, each look after the window and the stand-in have had a turn to go on. */
const until = async (fn, ms = 10000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v || Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, 30));
  }
};
/* The stand-in appends to its log as it reads requests: only the lines before the last newline are whole. */
const requests = () => { const text = fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8') : ''; return text.slice(0, text.lastIndexOf('\n') + 1).split('\n').filter(Boolean).map((l) => JSON.parse(l)); };
const sent = (method) => requests().filter((r) => r.method === method).map((r) => r.params);

test('the empty sidebar shows a new Codex conversation\'s page with no thread; its first message starts one of its own that takes the view', async () => {
  const core = { version: '1.20.0', features: [], sources: [], registerSource(s) { core.sources.push(s); return { accepted: true, code: '', reason: '', registration: { dispose() {} } }; } };
  vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(HOME), name: 'home', index: 0 }];
  const api = extension.activate(context, { core });
  await api.test.registered;
  const opened = [];
  control.state.handlers['vscode.openWith'] = (uri) => opened.push(uri.toString());
  const viewId = api.test.sidebar().viewId;
  const view = control.view();
  control.state.views[viewId].provider.resolveWebviewView(view);
  const id = await until(() => api.test.sidebar().standby);
  assert.ok(id, 'a new Codex conversation in the empty sidebar');
  assert.strictEqual(view.webview.html.includes(sidebarMod.EMPTY), false, 'not the home page');
  assert.deepStrictEqual([api.test.sidebar().current, opened, control.state.context[sidebarMod.SHOWS]], [id, [], false], 'shown in the view, no tab, no Close');
  assert.ok(await until(() => api.test.snapshot(id)), 'the conversation is open in the view');
  assert.deepStrictEqual(sent('thread/start'), [], 'no thread is started for it');

  /* What is picked on its page before the first message. */
  view.fromPage({ type: 'ready' });
  const posted = (fn) => view.webview.posted.find((m) => m && fn(m));
  assert.ok(await until(() => posted((m) => m.type === 'models' && Array.isArray(m.models) && m.models.some((x) => x.id === 'codex/gpt-mini'))), 'its page lists Codex\'s models');
  view.fromPage({ type: 'setModel', id: 'codex/gpt-mini' });
  view.fromPage({ type: 'setOption', id: 'collaborationMode', value: 'plan' });
  assert.ok(await until(() => posted((m) => m.type === 'options' && (m.options || []).some((o) => o.id === 'collaborationMode' && o.value === 'plan'))), 'plan mode is picked');
  assert.ok(await until(() => posted((m) => m.type !== 'models' && JSON.stringify(m).includes('"codex/gpt-mini"'))), 'and the model');

  view.fromPage({ type: 'send', text: 'fix the parser' });
  const next = await until(() => { const s = api.test.sidebar(); return s.current && s.current !== id ? s.current : ''; });
  assert.ok(next, 'another conversation takes the view');
  assert.deepStrictEqual([api.test.sidebar().standby, control.state.context[sidebarMod.SHOWS], opened], ['', true, []], 'as the conversation shown, with Close, still no tab');
  const starts = sent('thread/start');
  assert.deepStrictEqual([starts.length, starts[0] && starts[0].cwd, starts[0] && starts[0].model], [1, HOME, 'gpt-mini'], 'its thread is started in the folder with the model picked');
  const turn = await until(() => sent('turn/start').find((p) => p.threadId === next));
  assert.ok(turn, 'and it is sent the message');
  assert.deepStrictEqual([(turn.input.find((c) => c.type === 'text') || {}).text, turn.collaborationMode && turn.collaborationMode.mode], ['fix the parser', 'plan'],
    'with the words, in the plan mode picked');
  assert.ok(await until(() => !api.test.snapshot(id), 5000), 'the one that waited is let go');
  assert.deepStrictEqual(requests().filter((q) => q.params && q.params.threadId === id).map((q) => q.method), [], 'and Codex was asked nothing about it');
});
