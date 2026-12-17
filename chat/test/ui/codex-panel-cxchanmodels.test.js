// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * With two Codex channels whose Codexes list models of their own, a Codex conversation's page lists the models of the
 * channel the conversation is on, not the window's list (the first channel's): its model menu and model pill
 * (chat/index.js makeConversation's listModels, the conversation's own listModels()), Codex's default for its effort
 * box's Reset to default (src/host/codex-chrome.js 'cxChromeDefault') and the other models of Recent models
 * (src/host/codex-recent-models.js). The sidebar's empty view is a new Codex conversation's page waiting for its first
 * message (chat-sidebar.js standby): with another channel picked on it, its page lists that channel's models, and the
 * conversation its first message starts there lists them too. Codex here is the stand-in app-server
 * (test/fake-codex-app-server.js), whose model/list each channel's environment gives.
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
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'na-codex-chanmodels-'));
const CODEX_HOME = path.join(HOME, 'codex');
fs.mkdirSync(CODEX_HOME);
const LOG = path.join(HOME, 'requests.jsonl');
const STATE = path.join(HOME, 'modes.json');
fs.writeFileSync(STATE, '{}');
/* model/list as FAKE_MODELS says: "<id>:<name>[:default],...". */
const MODELS = path.join(HOME, 'models.js');
fs.writeFileSync(MODELS, `'use strict';
exports.handle = (method, params, fake) => {
  if (method !== 'model/list') return false;
  const data = String(process.env.FAKE_MODELS || '').split(',').filter(Boolean).map((s) => {
    const [id, name, mark] = s.split(':');
    return { id, model: id, displayName: name, isDefault: mark === 'default', hidden: false, inputModalities: ['text'], defaultReasoningEffort: 'low',
      supportedReasoningEfforts: [{ reasoningEffort: 'low', description: '' }, { reasoningEffort: 'high', description: '' }] };
  });
  fake.reply({ data, nextCursor: null });
  return true;
};
`);
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
const channel = (name, models) => ({ name, program: process.execPath, args: [path.join(REPO, 'test', 'fake-codex-app-server.js')],
  env: { FAKE_CODEX_EXTRA: [MODELS, path.join(REPO, 'test', 'fake-codex', 'modes.js')].join(path.delimiter), FAKE_MODELS: models, FAKE_MODES_STATE: STATE, FAKE_CODEX_LOG: LOG, CODEX_HOME } });
control.state.config['agentTower.chat.codex.channels'] = [channel('One', 'one-a:One A:default,one-b:One B'), channel('Two', 'two-a:Two A,two-b:Two B:default')];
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
const ONE = ['codex/one-a', 'codex/one-b'];
const TWO = ['codex/two-a', 'codex/two-b'];

test('a Codex conversation\'s page lists the models of its own channel, a new conversation\'s page those of the channel picked on it', async () => {
  const core = { version: '1.20.0', features: [], sources: [], registerSource(s) { core.sources.push(s); return { accepted: true, code: '', reason: '', registration: { dispose() {} } }; } };
  vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(HOME), name: 'home', index: 0 }];
  const api = extension.activate(context, { core });
  await api.test.registered;
  control.state.handlers['vscode.openWith'] = () => {};
  const viewId = api.test.sidebar().viewId;
  const view = control.view();
  control.state.views[viewId].provider.resolveWebviewView(view);
  const id = await until(() => api.test.sidebar().standby);
  assert.ok(id, 'the empty sidebar shows a new Codex conversation\'s page');
  assert.ok(await until(() => api.test.snapshot(id)), 'which is open in the view');
  /* The page has loaded, and Codex's parts of it too. */
  const loaded = () => { view.fromPage({ type: 'ready' }); view.fromPage({ type: 'codexReady' }); };
  loaded();
  /* The posts from `from` on that `fn` takes, the latest last. */
  const since = (from, fn) => view.webview.posted.slice(from).filter((m) => m && fn(m));
  const lastOf = (from, fn) => { const l = since(from, fn); return l.length ? l[l.length - 1] : null; };
  const listed = (from, want) => until(() => { const m = lastOf(from, (x) => x.type === 'models' && Array.isArray(x.models) && x.models.length); return m && JSON.stringify(m.models.map((x) => x.id)) === JSON.stringify(want) ? m : null; }, 8000);
  const defaults = (from, model) => until(() => { const m = lastOf(from, (x) => x.type === 'cxChromeDefault'); return m && m.model === model ? m : null; }, 8000);
  const lastIds = (from) => { const m = lastOf(from, (x) => x.type === 'models'); return m ? (m.models || []).map((x) => x.id) : null; };
  assert.ok(await listed(0, ONE), 'on the first channel, its page lists that channel\'s models');
  assert.ok(await defaults(0, 'one-a'), 'and its Reset to default is that channel\'s default');

  /* Another channel picked on it, as its channel button picks one. */
  let mark = view.webview.posted.length;
  view.fromPage({ type: 'setOption', id: 'channel', value: 'Two' });
  assert.ok(await until(() => since(mark, (m) => m.type === 'options' && (m.options || []).some((o) => o.id === 'channel' && o.value === 'Two')).length, 8000), 'the second channel is picked');
  assert.ok(await listed(mark, TWO), `then its page lists the second channel's models (it lists ${JSON.stringify(lastIds(mark) || lastIds(0))})`);
  assert.ok(await defaults(mark, 'two-b'), 'and its Reset to default is the second channel\'s default');
  view.fromPage({ type: 'cxChromeRecent', seq: 7 });
  const recent = await until(() => lastOf(mark, (m) => m.type === 'cxChromeRecent' && m.seq === 7), 8000);
  assert.deepStrictEqual(recent && recent.rows.map((r) => r.model), ['two-a', 'two-b'], 'Recent models offers the second channel\'s models');

  /* Its first message starts a conversation on that channel, which takes the view. */
  mark = view.webview.posted.length;
  view.fromPage({ type: 'send', text: 'fix the parser' });
  const next = await until(() => { const s = api.test.sidebar(); return s.current && s.current !== id ? s.current : ''; });
  assert.ok(next, 'the first message starts a conversation that takes the view');
  loaded();
  assert.ok(await listed(mark, TWO), `the page of the conversation it started lists the second channel's models (it lists ${JSON.stringify(lastIds(mark))})`);
  assert.ok(await defaults(mark, 'two-b'), 'and its Reset to default is the second channel\'s default');
});
