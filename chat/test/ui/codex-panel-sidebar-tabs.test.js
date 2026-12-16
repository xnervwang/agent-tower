// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Through extension.js: a new Codex conversation in a tab (New Codex Conversation in a Tab, Open Codex with the tab bar
 * button at `tab`, a Codex page's /new, New Conversation once it starts Codex) is a page that waits for its first
 * message, with no thread, as Codex's page starts the thread with that message, and Codex's list in Agent Tower has no
 * row for it. Its first message starts a conversation of its own, in a tab of the same group, which is sent the message;
 * the tab of the one that waited closes. Codex here is the stand-in app-server (test/fake-codex-app-server.js), whose
 * requests are logged; VS Code's tabs are played by the test, which builds a page for each one opened.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('../host/fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const REPO = path.join(ROOT, '..');
const { vscode, control } = fake.create();
fake.install(vscode);
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'na-codex-panel-tabs-'));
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
/* New Conversation starts OpenCode until the last test. */
control.state.config['agentTower.chat.engine'] = 'opencode';
const extension = require('../../index');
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
const until = async (fn, ms = 10000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v || Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, 30));
  }
};
const settle = () => new Promise((r) => setTimeout(r, 300));
const requests = () => (fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const sent = (method) => requests().filter((r) => r.method === method).map((r) => r.params);
const run = (id) => vscode.commands.executeCommand(id);
const ID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/;

const core = { version: '1.20.0', features: [], sources: [], registerSource(s) { core.sources.push(s); return { accepted: true, code: '', reason: '', registration: { dispose() {} } }; } };
let api = null;
/* The tabs opened, in order: { id, viewColumn, panel }. VS Code's openWith is played here: the tab is added to the
   group and its page built; closing a tab takes it out and disposes its page. */
const tabs = [];
function playTabs() {
  const provider = control.state.editors['agentTower.chat.chat'].provider;
  control.state.handlers['vscode.openWith'] = async (uri, viewType, o = {}) => {
    const m = ID.exec(uri.toString());
    const id = m ? m[0] : '';
    if (tabs.some((t) => t.id === id && !t.closed)) return;
    const tab = control.chatTab(id, uri);
    const listed = control.groups[0].tabs.map((t) => ({ label: t.label, input: t.input }));
    control.setTabs([...listed, tab], listed.length);
    const panel = control.panel({ viewColumn: o.viewColumn || 1 });
    const entry = { id, viewColumn: o.viewColumn || 0, panel, closed: false };
    tabs.push(entry);
    await provider.resolveCustomEditor(provider.openCustomDocument(uri), panel);
    panel.fromPage({ type: 'ready' });
  };
  vscode.window.tabGroups.close = async (list) => {
    const gone = [].concat(list);
    control.state.closedTabs.push(...gone);
    const ids = gone.map((t) => { const m = t && t.input && t.input.uri ? ID.exec(t.input.uri.toString()) : null; return m ? m[0] : ''; });
    for (const e of tabs) if (!e.closed && ids.includes(e.id)) { e.closed = true; e.panel.dispose(); }
    control.closeTabs(gone);
    return true;
  };
}
const openTab = (id) => tabs.find((t) => t.id === id && !t.closed);
/* The ids Codex's source in Agent Tower lists. */
async function rowsOf(id) {
  const src = await until(() => core.sources.find((x) => x && x.id === 'codex'));
  assert.ok(src, 'Codex\'s source is registered');
  const sessions = (await src.listSessions({ folders: [HOME] })).sessions.map((x) => x.sessionId);
  const conversations = (await src.listConversations()).map((x) => x.sessionId);
  return [sessions.includes(id), conversations.includes(id)];
}
/* Runs `command`, which opens a new Codex tab: its id, once its page is up, with no thread started for it. */
async function newTab(command, what) {
  const was = tabs.length;
  const starts = sent('thread/start').length;
  await command();
  const t = await until(() => tabs.length > was && tabs[tabs.length - 1]);
  assert.ok(t, `${what} opens a tab`);
  assert.ok(await until(() => api.test.snapshot(t.id)), `${what}: its conversation is open`);
  assert.match(api.test.snapshot(t.id).model, /^codex\//, `${what}: a Codex one`);
  await settle();
  assert.strictEqual(sent('thread/start').length, starts, `${what}: no thread is started before its first message`);
  assert.deepStrictEqual(await rowsOf(t.id), [false, false], `${what}: Codex's list has no row for it`);
  return t.id;
}
/* Sends the page of tab `id` its first message: the conversation started for it, in a tab of the same group. */
async function firstMessage(id, text) {
  const starts = sent('thread/start').length;
  openTab(id).panel.fromPage({ type: 'send', text });
  const next = await until(() => { const t = tabs.find((x) => x.id !== id && !x.closed && x.id && api.test.snapshot(x.id) && ID.test(x.id) && !x.seen); return t ? t : null; });
  assert.ok(next, 'the conversation started for the message opens in a tab');
  next.seen = true;
  const turn = await until(() => sent('turn/start').find((p) => p.threadId === next.id));
  assert.ok(turn, 'and it is sent the message');
  assert.strictEqual((turn.input.find((c) => c.type === 'text') || {}).text, text);
  assert.strictEqual(sent('thread/start').length, starts + 1, 'its thread is started by the message');
  assert.strictEqual(next.viewColumn, 1, 'in the group of the tab of the one that waited');
  assert.ok(await until(() => !openTab(id)), 'the tab of the one that waited closes');
  assert.ok(await until(() => !api.test.snapshot(id), 5000), 'and the one that waited is let go');
  assert.deepStrictEqual([...await rowsOf(next.id), ...await rowsOf(id)], [true, true, false, false], 'the one started is listed, the one that waited left no row');
  assert.deepStrictEqual(requests().filter((q) => q.params && q.params.threadId === id).map((q) => q.method), [], 'Codex was asked nothing about the one that waited');
  return next.id;
}

test('New Codex Conversation in a Tab: a page with no thread until its first message, which a conversation of its own in a tab of that group is started for', async () => {
  vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(HOME), name: 'home', index: 0 }];
  api = extension.activate(context, { core });
  await api.test.registered;
  playTabs();
  const id = await newTab(() => run('agentTower.chat.newCodexConversation'), 'New Codex Conversation in a Tab');
  const next = await firstMessage(id, 'list the files');
  /* A Codex page's /new: another tab that waits. */
  const again = await newTab(() => openTab(next).panel.fromPage({ type: 'pageCommand', name: 'new' }), 'a Codex page\'s /new');
  await firstMessage(again, 'count the lines');
});

test('Open Codex with the tab bar button at tab: a tab that waits for its first message', async () => {
  const id = await newTab(() => run('agentTower.chat.openCodex'), 'Open Codex');
  await firstMessage(id, 'print the date');
});

test('New Conversation, once it starts Codex: a tab that waits for its first message', async () => {
  control.setConfig('agentTower.chat.engine', 'codex');
  const id = await newTab(() => run('agentTower.chat.newConversation'), 'New Conversation');
  await firstMessage(id, 'say hello');
});
