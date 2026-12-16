// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Through extension.js: Open Codex Sidebar and New Chat in ChatGPT Sidebar show a Codex conversation's page in the
 * sidebar that has no thread yet, as Codex's own sidebar opens on its new chat page, and the thread is started by the
 * first message sent there. While New Conversation starts another agent the page is one made for the view; while it
 * starts Codex it is the sidebar's empty view. Codex's list in Agent Tower has no row for such a page, as Codex lists
 * no conversation before its first message; the one started for that message has one. Codex here is the stand-in app-server (test/fake-codex-app-server.js),
 * whose requests are logged.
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
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'na-codex-panel-sidebar-'));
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
/* New Conversation starts OpenCode: the sidebar's empty view is not a Codex page. */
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
/*
 * Waits for fn() to hold, each look after the window and the stand-in have had a turn to go on. It sets no time limit:
 * each wait is for something a correct window does, so a machine too busy to run the window or the stand-in only makes
 * it take longer. A window that never gets there is ended by the test runner's limit for a test.
 */
const until = async (fn) => {
  for (;;) {
    const v = await fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 30));
  }
};
/* The stand-in's log: each request on a line of its own; a last line with no line end yet is still being written. */
const requests = () => (fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8').split('\n').slice(0, -1).filter(Boolean).map((l) => JSON.parse(l)) : []);
const sent = (method) => requests().filter((r) => r.method === method).map((r) => r.params);
const run = (id) => vscode.commands.executeCommand(id);

let api = null;
let view = null;
const shown = () => api.test.sidebar();
const core = { version: '1.20.0', features: [], sources: [], registerSource(s) { core.sources.push(s); return { accepted: true, code: '', reason: '', registration: { dispose() {} } }; } };
const codexSource = () => until(() => core.sources.find((x) => x && x.id === 'codex'));
/* The ids Codex's source in Agent Tower lists: its session list's rows and its conversations. */
async function listed() {
  const src = await codexSource();
  return { sessions: (await src.listSessions({ folders: [HOME] })).sessions.map((x) => x.sessionId), conversations: (await src.listConversations()).map((x) => x.sessionId) };
}
const rowsOf = async (id) => { const l = await listed(); return [l.sessions.includes(id), l.conversations.includes(id)]; };
let marks = 0;
/*
 * The stand-in's log of every request the window sent it before this call. Codex's source lists a folder no listing
 * named before: its thread/list goes down the same pipe to the app-server after those requests, and the stand-in logs
 * the requests in the order they come. The log up to that thread/list is returned. It is in the log once the listing
 * ends, which waits for its answer; it is waited for still, for a listing that gave up waiting first.
 */
async function logged() {
  const dir = path.join(HOME, `mark-${++marks}`);
  fs.mkdirSync(dir);
  await (await codexSource()).listSessions({ folders: [dir] });
  const mark = (r) => r.method === 'thread/list' && [].concat((r.params && r.params.cwd) || []).some((c) => path.basename(String(c)) === path.basename(dir));
  const all = await until(() => { const l = requests(); return l.some(mark) ? l : null; });
  return all.slice(0, all.findIndex(mark));
}
const startsIn = (log) => log.filter((r) => r.method === 'thread/start').length;
/* Each test goes on from the sidebar as the one before it left it: the number of the last one that got to its end. */
let reached = 0;

/* Sends the page of the conversation the sidebar shows its first message, and waits for the conversation started for
   it to take the view and be sent the message. */
async function firstMessage(text) {
  const was = shown().current;
  view.fromPage({ type: 'ready' });
  view.fromPage({ type: 'send', text });
  const next = await until(() => { const s = shown(); return s.current && s.current !== was ? s.current : ''; });
  assert.ok(next, 'a conversation started for the message takes the view');
  const turn = await until(() => sent('turn/start').find((p) => p.threadId === next));
  assert.ok(turn, 'and it is sent the message');
  assert.strictEqual((turn.input.find((c) => c.type === 'text') || {}).text, text);
  return next;
}

test('Open Codex Sidebar, while New Conversation starts another agent, starts no thread before the first message', async () => {
  vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(HOME), name: 'home', index: 0 }];
  api = extension.activate(context, { core });
  await api.test.registered;
  const opened = [];
  control.state.handlers['vscode.openWith'] = (uri) => opened.push(uri.toString());
  await run('agentTower.chat.openCodexSidebar');
  view = control.view();
  control.state.views[shown().viewId].provider.resolveWebviewView(view);
  const id = await until(() => shown().current);
  assert.ok(id, 'the sidebar shows a conversation');
  assert.ok(await until(() => api.test.snapshot(id)), 'open in the view');
  assert.match(api.test.snapshot(id).model, /^codex\//, 'a Codex one');
  assert.deepStrictEqual(opened, [], 'no tab');
  assert.strictEqual(startsIn(await logged()), 0, 'no thread is started for it');
  assert.deepStrictEqual(await rowsOf(id), [false, false], 'Codex\'s list has no row for it');

  const next = await firstMessage('list the files');
  assert.strictEqual(sent('thread/start').length, 1, 'the first message starts the thread');
  assert.ok(await until(() => !api.test.snapshot(id)), 'the one that waited is let go');
  assert.deepStrictEqual([...await rowsOf(next), ...await rowsOf(id)], [true, true, false, false], 'the one started for it is listed, and no row is left of the one that waited');
  assert.deepStrictEqual((await logged()).filter((q) => q.params && q.params.threadId === id).map((q) => q.method), [], 'Codex was asked nothing about it');
  reached = 1;
});

test('New Chat in ChatGPT Sidebar, while New Conversation starts another agent, starts no thread before the first message', async () => {
  assert.strictEqual(reached, 1, 'the test before this one got to its end');
  const before = startsIn(await logged());
  const held = shown().current;
  await run('agentTower.chat.newCodexConversationInSidebar');
  const id = await until(() => { const s = shown(); return s.current && s.current !== held ? s.current : ''; });
  assert.ok(id, 'a new page takes the view');
  assert.match((await until(() => api.test.snapshot(id))).model, /^codex\//, 'a Codex one');
  assert.strictEqual(startsIn(await logged()), before, 'no thread is started for it');
  /* Open Codex Sidebar with it in the view: it stays, still with no thread. */
  await run('agentTower.chat.openCodexSidebar');
  assert.deepStrictEqual([shown().current, startsIn(await logged())], [id, before], 'Open Codex Sidebar keeps it');

  await firstMessage('count the lines');
  assert.strictEqual(sent('thread/start').length, before + 1, 'the first message starts the thread');
  reached = 2;
});

test('with New Conversation starting Codex, both commands show the sidebar\'s empty view, which starts no thread before the first message', async () => {
  assert.strictEqual(reached, 2, 'the test before this one got to its end');
  control.setConfig('agentTower.chat.engine', 'codex');
  const before = startsIn(await logged());
  const held = shown().current;
  await run('agentTower.chat.newCodexConversationInSidebar');
  const id = await until(() => shown().standby);
  assert.ok(id, 'the empty view\'s new Codex conversation is shown');
  assert.notStrictEqual(id, held);
  await run('agentTower.chat.openCodexSidebar');
  assert.deepStrictEqual([shown().current, shown().standby, startsIn(await logged())], [id, id, before], 'Open Codex Sidebar keeps it; no thread is started');
  assert.deepStrictEqual(await rowsOf(id), [false, false], 'Codex\'s list has no row for it');

  await firstMessage('print the date');
  assert.strictEqual(sent('thread/start').length, before + 1, 'the first message starts the thread');
  assert.strictEqual(shown().standby, '', 'the conversation started for it is the one shown');
});
