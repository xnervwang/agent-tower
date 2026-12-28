// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Through extension.js with the window tests' fake backend: a conversation picked in the Recent sessions of a new
 * conversation's page in a tab opens in that tab, as the Claude Code panel opens a recent session where it was picked
 * (chat/index.js openRecentHere). From VS Code 1.106, which shows the title a page gives its tab, no tab opens or
 * closes: the tab gets a page built for the picked conversation and is named after it from then on, also after a
 * reload, and the new conversation is let go of. Before 1.106, where a tab shows only the name its resource carries,
 * the picked one opens in a tab of its own and the new conversation's tab closes. A picked conversation that already
 * has a tab brings that tab forward.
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
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'na-ext-recent-'));
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
const extension = require('../../index');
const { tabTitle } = require('../../src/host/chat-editor');
test.after(() => extension.deactivate());

const HEIRS_KEY = 'agentTower.chat.tabHeirs';
const core = {
  version: '1.20.0',
  features: [],
  sources: [],
  registerSource(s) { core.sources.push(s); return { accepted: true, code: '', reason: '', registration: { dispose() {} } }; },
};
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
/* Polls fn until it gives a truthy value, or gives its last value after `ms`. */
const until = async (fn, ms = 60000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v || Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, 30));
  }
};

/* A panel that counts each time its page's HTML is set. */
function countedPanel() {
  const panel = control.panel();
  let html = '';
  panel.htmlSets = 0;
  Object.defineProperty(panel.webview, 'html', { get: () => html, set: (v) => { html = v; panel.htmlSets++; } });
  return panel;
}

let started = null;
function setUp() {
  if (started) return started;
  started = (async () => {
    control.state.config['agentTower.chat.openCodeNewConversationModel'] = 'fake/fake-small';
    const api = extension.activate(context, { core });
    await api.test.registered;
    const opened = [];
    control.state.handlers['vscode.openWith'] = (uri) => { opened.push(uri); return true; };
    return { api, source: core.sources[0], opened, provider: control.state.editors['agentTower.chat.chat'].provider };
  })();
  return started;
}
/* The chat tabs in the one group: [{ uri, panel }], the first in front. */
let tabs = [];
const showTabs = () => control.setTabs(tabs.map((x) => ({ label: x.panel.title, input: new vscode.TabInputCustom(x.uri, 'agentTower.chat.chat') })), tabs.length ? 0 : -1);
/* Opens a new conversation in its own tab, in front, and waits for its page to load. */
async function newTab(t) {
  const made = await t.source.runSessionAction('create', [], { where: 'tab' });
  const id = made.results[0].sessionId;
  const uri = t.opened[t.opened.length - 1];
  const panel = countedPanel();
  await t.provider.resolveCustomEditor(t.provider.openCustomDocument(uri), panel);
  panel.fromPage({ type: 'ready' });
  tabs = [{ id, uri, panel }, ...tabs];
  showTabs();
  return { id, uri, panel };
}
const closeTab = async (t, x) => {
  tabs = tabs.filter((y) => y !== x && y.id !== x.id);
  showTabs();
  x.panel.dispose();
  return until(() => !t.api.test.snapshot(x.id));
};
/* A conversation with a turn in it whose tab has been closed, so that a new conversation's Recent sessions lists it. */
async function earlier(t, word) {
  const x = await newTab(t);
  await t.api.test.send(x.id, `Reply with only the word ${word}.`);
  const title = await until(() => { const s = t.api.test.snapshot(x.id); return s && s.activity === 'stopped' && s.lastReplyAt && s.named ? s.title : null; });
  assert.ok(title, 'the earlier conversation has a turn and a title');
  return { ...x, title };
}
const hasMessage = (panel, word) => panel.webview.posted.some((m) => m && m.type === 'reset' && (m.items || []).some((i) => i.kind === 'user' && String(i.text || '').includes(word)));

test('from VS Code 1.106 a conversation picked in Recent sessions on a new conversation\'s page opens in that page\'s tab', async () => {
  const t = await setUp();
  vscode.version = '1.150.0';
  const old = await earlier(t, 'alpha');
  assert.ok(await closeTab(t, old), 'its tab closed, the window lets go of it');
  const fresh = await newTab(t);
  const opened = t.opened.length, closed = control.state.closedTabs.length, builds = fresh.panel.htmlSets;
  fresh.panel.fromPage({ type: 'openRecent', id: old.id });
  assert.ok(await until(() => t.api.test.snapshot(old.id)), 'the picked conversation opens');
  assert.ok(await until(() => fresh.panel.htmlSets === builds + 1), "the tab's page is built for it, once");
  assert.ok(await until(() => !t.api.test.snapshot(fresh.id)), 'the new conversation is let go of');
  assert.deepStrictEqual([t.opened.length - opened, control.state.closedTabs.slice(closed)], [0, []], 'no tab opens or closes for it');
  assert.deepStrictEqual(t.api.test.tabConversations(), [old.id], 'the tab shows the picked conversation');
  assert.deepStrictEqual(context.workspaceState.get(HEIRS_KEY), [[fresh.id, old.id]], 'the tab keeps the picked conversation after a reload');
  assert.ok(await until(() => fresh.panel.title.includes(tabTitle(old.title))), `the tab takes its title: ${fresh.panel.title}`);
  fresh.panel.fromPage({ type: 'ready' });
  assert.ok(await until(() => hasMessage(fresh.panel, 'alpha')), 'and its page has the conversation so far');
  await closeTab(t, { ...fresh, id: old.id });
});

test('a conversation picked in Recent sessions that already has a tab brings that tab forward, and the new conversation\'s tab stays', async () => {
  const t = await setUp();
  vscode.version = '1.150.0';
  const old = await earlier(t, 'beta');
  const fresh = await newTab(t);
  const opened = t.opened.length, closed = control.state.closedTabs.length, revealed = old.panel.revealed;
  fresh.panel.fromPage({ type: 'openRecent', id: old.id });
  assert.ok(await until(() => old.panel.revealed > revealed), 'its tab comes forward');
  assert.deepStrictEqual([t.opened.length - opened, control.state.closedTabs.slice(closed), !!t.api.test.snapshot(fresh.id)], [0, [], true], 'no tab opens or closes, and the new conversation stays open');
  await closeTab(t, fresh);
  await closeTab(t, old);
});

test('before VS Code 1.106 a conversation picked in a new conversation\'s Recent sessions opens in a tab of its own, and the new conversation\'s tab closes', async () => {
  const t = await setUp();
  vscode.version = '1.105.0';
  try {
    const old = await earlier(t, 'gamma');
    await closeTab(t, old);
    const fresh = await newTab(t);
    const opened = t.opened.length, closed = control.state.closedTabs.length, builds = fresh.panel.htmlSets;
    fresh.panel.fromPage({ type: 'openRecent', id: old.id });
    assert.ok(await until(() => t.opened.slice(opened).some((u) => u.path.split('/')[1] === old.id)), 'a tab of its own opens for it');
    assert.ok(await until(() => control.state.closedTabs.slice(closed).some((x) => x.input.uri.path.split('/')[1] === fresh.id)), "and the new conversation's tab closes");
    assert.strictEqual(fresh.panel.htmlSets, builds, "the new conversation's page is not handed over");
    assert.ok(!(context.workspaceState.get(HEIRS_KEY) || []).some(([from]) => from === fresh.id), 'the new conversation is not kept for a reload either');
    await closeTab(t, fresh);
  } finally {
    vscode.version = '1.150.0';
  }
});
