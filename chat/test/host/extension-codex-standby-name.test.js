// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Through extension.js, with New Conversation set to start Codex, the sidebar's new Codex conversation page renamed
 * before its first message, as the Claude Code page renamed with /rename: the conversation its first message starts is
 * headed by that name from the moment the message shows, the page's header and the view's title never naming it by the
 * message's words, and Codex is asked to name it by that name only. Codex here is the stand-in app-server
 * (test/fake-codex-app-server.js) with test/fake-codex/new-names.js, whose new thread has no preview and which says a
 * name it keeps (thread/name/updated), as Codex does; its requests are logged.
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
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'na-ext-codex-standby-name-'));
const CODEX_HOME = path.join(HOME, 'codex');
fs.mkdirSync(CODEX_HOME);
const LOG = path.join(HOME, 'requests.jsonl');
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
control.state.config['agentTower.chat.codex.channels'] = [{ name: 'Test', program: process.execPath, args: [path.join(REPO, 'test', 'fake-codex-app-server.js')],
  env: { FAKE_CODEX_EXTRA: path.join(REPO, 'test', 'fake-codex', 'new-names.js'), FAKE_CODEX_LOG: LOG, CODEX_HOME } }];
control.state.config['agentTower.chat.engine'] = 'codex';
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
/* Waits for fn() to hold, each look after the window and the stand-in have had a turn to go on. */
const until = async (fn, ms = 10000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v || Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, 30));
  }
};
const requests = () => (fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const sent = (method) => requests().filter((r) => r.method === method).map((r) => r.params);
/* A view whose title-bar descriptions are noted as they are set, and whose page answers 'adopt' with 'ready' at once,
   as the page does: every header its page is given from then on is posted to it. */
function watchedView() {
  const view = control.view();
  const titles = [];
  let description = '';
  Object.defineProperty(view, 'description', { get: () => description, set: (v) => { titles.push(String(v)); description = String(v); }, configurable: true });
  const post = view.webview.postMessage;
  view.webview.postMessage = async (m) => {
    const r = await post(m);
    if (m && m.type === 'adopt') Promise.resolve().then(() => view.fromPage({ type: 'ready' }));
    return r;
  };
  return { view, titles };
}
/* The titles the page's header is given in the messages posted to it from `at` on, as they came. */
const headTitles = (view, at) => view.webview.posted.slice(at).filter((m) => m && m.head && typeof m.head === 'object').map((m) => String(m.head.title || ''));

const NAME = 'Parser work';
const WORDS = 'go on with the parser tests';

test('the sidebar\'s new Codex conversation renamed on its page is headed by that name from its first message on, never by the message\'s words', async () => {
  const core = { version: '1.20.0', features: [], sources: [], registerSource(s) { core.sources.push(s); return { accepted: true, code: '', reason: '', registration: { dispose() {} } }; } };
  vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(HOME), name: 'home', index: 0 }];
  const api = extension.activate(context, { core });
  await api.test.registered;
  const viewId = api.test.sidebar().viewId;
  const { view, titles } = watchedView();
  control.state.views[viewId].provider.resolveWebviewView(view);
  const id = await until(() => api.test.sidebar().standby);
  assert.ok(id, 'a new Codex conversation in the empty sidebar');
  view.fromPage({ type: 'ready' });
  assert.ok(await until(() => view.webview.posted.some((m) => m && m.type === 'commands' && (m.page || []).some((c) => c.name === 'rename'))), 'its / list has /rename');
  control.state.inputAnswer = NAME;
  view.fromPage({ type: 'pageCommand', name: 'rename' });
  assert.ok(await until(() => view.webview.posted.some((m) => JSON.stringify(m).includes(`Chat renamed to: ${NAME}`))), 'its page says it is renamed');
  assert.strictEqual(view.description, NAME, 'the view\'s title takes the name');

  const at = view.webview.posted.length;
  const named = titles.length;
  view.fromPage({ type: 'send', text: WORDS });
  const next = await until(() => { const s = api.test.sidebar(); return s.current && s.current !== id ? s.current : ''; });
  assert.ok(next, 'the conversation its first message starts takes the view');
  assert.ok(await until(() => view.webview.posted.slice(at).some((m) => m && m.type === 'reset' && (m.items || []).some((i) => i.kind === 'user' && i.text === WORDS))), 'its page has the message');
  const turn = await until(() => sent('turn/start').find((p) => p.threadId === next));
  assert.ok(turn, 'and Codex is sent it');
  assert.ok(await until(() => sent('thread/name/set').some((p) => p.threadId === next && p.name === NAME)), 'Codex is asked to name it');
  /* The turn's end on the page: Codex says what it named the thread, for a name it was asked for with the message, before
     it says anything of the turn the message starts, so by then the page has heard it. */
  assert.ok(await until(() => view.webview.posted.slice(at).some((m) => m && (m.items || []).some((i) => i.kind === 'figures'))), 'the turn ends');
  const heads = headTitles(view, at);
  const shown = titles.slice(named);
  assert.deepStrictEqual(heads.filter((t) => t !== NAME), [], `the page's header is given no other title from the message on (${JSON.stringify(heads)})`);
  assert.deepStrictEqual(shown.filter((t) => t !== NAME), [], `nor is the view's title (${JSON.stringify(shown)})`);
  assert.deepStrictEqual([...new Set(sent('thread/name/set').filter((p) => p.threadId === next).map((p) => p.name))], [NAME], 'Codex is asked to name it by the name only, not by the message\'s words');
  assert.deepStrictEqual([heads.length > 0, api.test.snapshot(next) && api.test.snapshot(next).title], [true, NAME], 'its header names it, and the conversation keeps the name');
});
