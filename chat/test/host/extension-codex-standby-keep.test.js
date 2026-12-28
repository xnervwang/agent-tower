// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Through extension.js, with New Conversation set to start Codex, the sidebar's new Codex conversation page as the
 * Claude Code panel's new conversation page behaves: when the view is built again, as after a reload, its page is the
 * new conversation's page again with the model and plan mode picked on it and the draft its box held, and still no
 * thread started; its first message starts a conversation of its own that takes over the page, which is not built
 * again, and is started with what was picked. Codex here is the stand-in app-server (test/fake-codex-app-server.js) with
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
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'na-ext-codex-standby-keep-'));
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
/* A view whose page loads are counted: each time its HTML is set. */
function countedView() {
  const view = control.view();
  const sets = [];
  let html = '';
  Object.defineProperty(view.webview, 'html', { get: () => html, set: (v) => { sets.push(v); html = v; }, configurable: true });
  return { view, sets };
}

/* What the first check leaves for the second: the extension's test handle, the view built again and its conversation. */
const left = {};
const posted = (v, fn) => v.webview.posted.find((m) => m && fn(m));

test('the sidebar\'s new Codex conversation keeps the model and plan mode picked on its page and its draft when its view is built again, as after a reload', async () => {
  const core = { version: '1.20.0', features: [], sources: [], registerSource(s) { core.sources.push(s); return { accepted: true, code: '', reason: '', registration: { dispose() {} } }; } };
  vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(HOME), name: 'home', index: 0 }];
  const api = extension.activate(context, { core });
  await api.test.registered;
  const viewId = api.test.sidebar().viewId;
  const first = countedView();
  control.state.views[viewId].provider.resolveWebviewView(first.view);
  const id = await until(() => api.test.sidebar().standby);
  assert.ok(id, 'a new Codex conversation in the empty sidebar');
  first.view.fromPage({ type: 'ready' });
  assert.ok(await until(() => posted(first.view, (m) => m.type === 'models' && Array.isArray(m.models) && m.models.some((x) => x.id === 'codex/gpt-mini'))), 'its page lists Codex\'s models');
  first.view.fromPage({ type: 'setModel', id: 'codex/gpt-mini' });
  first.view.fromPage({ type: 'setOption', id: 'collaborationMode', value: 'plan' });
  first.view.fromPage({ type: 'draftKept', text: 'a half-written message' });
  assert.ok(await until(() => posted(first.view, (m) => m.type === 'options' && (m.options || []).some((o) => o.id === 'collaborationMode' && o.value === 'plan'))), 'plan mode is picked');
  const keptPicks = await until(() => (context.workspaceState.get(sidebarMod.STANDBY_KEY, null) || {}).picks, 3000);

  /* The view goes and is built again, as after a reload. */
  first.view.dispose();
  const again = countedView();
  control.state.views[viewId].provider.resolveWebviewView(again.view);
  const other = await until(() => { const s = api.test.sidebar().standby; return s && s !== id ? s : ''; });
  assert.ok(other, 'the empty view has a new conversation\'s page again');
  Object.assign(left, { api, again, other });
  assert.deepStrictEqual([keptPicks && keptPicks.model, keptPicks && keptPicks.plan], ['codex/gpt-mini', true], 'what was picked was kept with the one before');
  again.view.fromPage({ type: 'ready' });
  assert.ok(await until(() => posted(again.view, (m) => m.type === 'options' && (m.options || []).some((o) => o.id === 'collaborationMode' && o.value === 'plan'))), 'in the plan mode picked before');
  assert.ok(await until(() => posted(again.view, (m) => m.type !== 'models' && JSON.stringify(m).includes('"codex/gpt-mini"'))), 'with the model picked before');
  assert.deepStrictEqual([api.test.keptDraft(other), api.test.keptDraft(id)], ['a half-written message', ''], 'the draft its box held is this page\'s now');
  assert.deepStrictEqual(sent('thread/start'), [], 'and still no thread is started');
});

test('the first message of the sidebar\'s new Codex conversation starts one of its own that takes over its page, which is not built again', async () => {
  const { api, again, other } = left;
  assert.ok(api && other, 'the new conversation\'s page of the check before');
  const built = again.sets.length;
  again.view.fromPage({ type: 'send', text: 'fix the parser' });
  const next = await until(() => { const s = api.test.sidebar(); return s.current && s.current !== other ? s.current : ''; });
  assert.ok(next, 'another conversation takes the view');
  assert.ok(await until(() => posted(again.view, (m) => m.type === 'adopt' && m.conversation === next)), 'the page is told it shows that conversation');
  assert.strictEqual(again.sets.length, built, 'and is not built again');
  again.view.fromPage({ type: 'ready' });
  const reset = await until(() => again.view.webview.posted.filter((m) => m && m.type === 'reset').find((m) => (m.items || []).some((i) => i.kind === 'user' && i.text === 'fix the parser')));
  assert.ok(reset, 'its whole view has the message');
  const starts = sent('thread/start');
  assert.deepStrictEqual([starts.length, starts[0] && starts[0].model], [1, 'gpt-mini'], 'its thread is started with the model picked');
  const turn = await until(() => sent('turn/start').find((p) => p.threadId === next));
  assert.ok(turn, 'and it is sent the message');
  assert.deepStrictEqual([(turn.input.find((c) => c.type === 'text') || {}).text, turn.collaborationMode && turn.collaborationMode.mode], ['fix the parser', 'plan'],
    'with the words, in the plan mode picked');
  assert.ok(await until(() => !api.test.snapshot(other), 5000), 'the one that waited is let go');
  assert.strictEqual(context.workspaceState.get(sidebarMod.STANDBY_KEY, null), null, 'and is not kept for the empty view any more');
});

test('the sidebar\'s new Codex conversation can be renamed on its page, as Claude Code\'s new conversation page can: the name goes to the one its first message starts', async () => {
  const { api, again } = left;
  assert.ok(api && again, 'the extension of the checks before');
  const view = again.view;
  const before = api.test.sidebar().current;
  await vscode.commands.executeCommand('agentTower.chat.closeSidebarConversation');
  const id = await until(() => { const s = api.test.sidebar().standby; return s && s !== before ? s : ''; });
  assert.ok(id, 'a new conversation\'s page in the view again');
  const at = view.webview.posted.length;
  view.fromPage({ type: 'ready' });
  const listed = await until(() => view.webview.posted.slice(at).filter((m) => m && m.type === 'commands').map((m) => (m.page || []).map((c) => c.name)).pop());
  assert.ok(listed && listed.includes('rename'), 'its / list has /rename');
  control.state.inputAnswer = 'Parser work';
  view.fromPage({ type: 'pageCommand', name: 'rename' });
  assert.ok(await until(() => (context.workspaceState.get(sidebarMod.STANDBY_KEY, null) || { picks: {} }).picks.name === 'Parser work'), 'the name is kept with it');
  assert.ok(await until(() => view.webview.posted.slice(at).some((m) => JSON.stringify(m).includes('Chat renamed to: Parser work'))), 'its page says so in a line');
  assert.deepStrictEqual([view.description, requests().filter((q) => q.params && q.params.threadId === id).map((q) => q.method)], ['Parser work', []],
    'the view\'s title takes it, and Codex is asked nothing about it: it has no thread');
  view.fromPage({ type: 'send', text: 'go on' });
  const next = await until(() => { const s = api.test.sidebar(); return s.current && s.current !== id ? s.current : ''; });
  assert.ok(next, 'the conversation its first message starts takes the view');
  const named = await until(() => sent('thread/name/set').find((p) => p.threadId === next));
  assert.deepStrictEqual(named && named.name, 'Parser work', 'and is given the name');
});
