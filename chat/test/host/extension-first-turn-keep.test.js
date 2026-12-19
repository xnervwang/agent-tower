// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Through extension.js with the window tests' fake backend: a conversation's tab in front, opened before the
 * conversation had a title, once it has one. From VS Code 1.106 a tab shows the title its panel gives, so the tab and
 * its page stay: when a new conversation's first turn ends, when it is renamed later, and when its page is made again
 * later, as a tab's is after a reload, where opening it again under its title built its page twice and showed two tabs
 * of it for a moment (a tab VS Code restores is put under its title before its page is made, src/host/restored-front.js). Its HTML is set once, the panel takes the title, and the page hears of
 * it in a message. Before 1.106 a tab is named after its resource alone, so the tab is opened again under the title when
 * the first turn ends, and a tab restored after a reload once its page is ready, with what that page reported.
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
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'na-ext-first-turn-'));
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
const extension = require('../../index');
const { tabTitle } = require('../../src/host/chat-editor');
test.after(() => extension.deactivate());

const core = {
  version: '1.20.0',
  features: [],
  sources: [],
  registerSource(s) { core.sources.push(s); return { accepted: true, code: '', reason: '', registration: { dispose() {} } }; },
};
const memento = (m) => ({ get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { m.set(k, v); }, keys: () => [...m.keys()] });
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
/* Polls fn until it gives a truthy value, or gives its last value after `ms`: the bound is only there to end a run that
   hangs, as each condition is one the window reaches on its own. */
const until = async (fn, ms = 60000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v || Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, 30));
  }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* A panel that counts each time a page is put in it, but for the page of the opening block alone, which a tab shows
   until it has another (src/ui/opening-splash.js page()): it runs no script. */
function countedPanel() {
  const panel = control.panel();
  let html = '';
  panel.htmlSets = 0;
  Object.defineProperty(panel.webview, 'html', { get: () => html, set: (v) => { html = v; if (!(String(v).includes('<div id="atSplash"') && !String(v).includes('<script'))) panel.htmlSets++; } });
  return panel;
}
/* The titles the page heard in its update messages. */
const heardTitles = (panel) => panel.webview.posted.filter((m) => m && m.type === 'update' && m.head).map((m) => m.head.title);

let started = null;
/* Activates the extension once for the tests of this file, with tabs opened again under their titles. */
function setUp() {
  if (started) return started;
  started = (async () => {
    control.state.config['agentTower.chat.model'] = 'fake/fake-small';
    const api = extension.activate(context, { core });
    await api.test.registered;
    const opened = [];
    control.state.handlers['vscode.openWith'] = (uri) => { opened.push(uri); return true; };
    assert.strictEqual(api.test.retitleTabs(true), true, 'opening a tab again under its title is on');
    return { api, source: core.sources[0], opened, provider: control.state.editors['agentTower.chat.chat'].provider };
  })();
  return started;
}
/* Shows conversation `id` (or a new one) in a tab of `uri` in front, with its page loaded. */
async function show(t, { id = '', uri = null } = {}) {
  if (!id) {
    const made = await t.source.runSessionAction('create', [], { where: 'tab' });
    id = made.results[0].sessionId;
    uri = t.opened[t.opened.length - 1];
  }
  const panel = countedPanel();
  await t.provider.resolveCustomEditor(t.provider.openCustomDocument(uri), panel);
  panel.fromPage({ type: 'ready' });
  control.setTabs([{ label: panel.title, input: new vscode.TabInputCustom(uri, 'agentTower.chat.chat') }]);
  return { id, uri, panel, openedAt: t.opened.length };
}
async function firstTurn(t, id) {
  await t.api.test.send(id, 'Reply with only the word alpha.');
  return until(() => { const s = t.api.test.snapshot(id); return s && s.activity === 'stopped' && s.lastReplyAt && s.named ? s.title : null; });
}
const nameOf = (uri) => uri.path.split('/').slice(2).join('/');
/* The resource carries the title as the tab shows it. */
const reopenedUnder = (t, since, title) => t.opened.slice(since).find((u) => nameOf(u) === tabTitle(title));
/* The tab is opened again 300 ms after a change, once the page has given its draft or 1.5 s went by. */
const RETITLE_MS = 2500;

test('from VS Code 1.106 the first turn and a rename leave the tab and its page in place', async () => {
  const t = await setUp();
  vscode.version = '1.150.0';
  control.state.closedTabs.length = 0;
  const kept = await show(t);
  assert.strictEqual(kept.panel.htmlSets, 1, 'the page is built once when the tab opens');
  assert.strictEqual(nameOf(kept.uri), 'New conversation', 'the tab opened before the conversation had a title');
  const title = await firstTurn(t, kept.id);
  assert.ok(title, 'the first turn ends with a title');
  await sleep(RETITLE_MS);
  assert.strictEqual(reopenedUnder(t, kept.openedAt, title), undefined, 'the tab is not opened again under its title');
  assert.deepStrictEqual(control.state.closedTabs, [], 'and is not closed');
  assert.strictEqual(kept.panel.htmlSets, 1, "its page's HTML was not set again");
  assert.ok(kept.panel.title.includes(tabTitle(title)), `the tab shows the title, shortened as Claude Code's panel shortens it: ${kept.panel.title}`);
  assert.ok(heardTitles(kept.panel).includes(title), 'the page heard the title in an update message');
  await t.api.test.rename(kept.id, 'Renamed in place');
  await until(() => kept.panel.title.includes('Renamed in place'));
  await sleep(RETITLE_MS);
  assert.ok(kept.panel.title.includes('Renamed in place'), 'a rename reaches the tab');
  assert.ok(heardTitles(kept.panel).includes('Renamed in place'), 'and the page, in an update message');
  assert.strictEqual(reopenedUnder(t, kept.openedAt, 'Renamed in place'), undefined, 'the renamed tab is not opened again either');
  assert.strictEqual(kept.panel.htmlSets, 1, "its page's HTML is still the one it was built with");
  assert.deepStrictEqual(control.state.closedTabs, []);
});

test('from VS Code 1.106 a tab whose page was made after its conversation\'s last turn keeps its page and its resource: it is not opened again under its title, nor closed', async () => {
  const t = await setUp();
  vscode.version = '1.150.0';
  control.state.closedTabs.length = 0;
  t.api.test.retitleTabs(false);
  const first = await show(t);
  const title = await firstTurn(t, first.id);
  assert.ok(title, 'the first turn ends with a title');
  /* As after a reload: the window's tab goes with its page, and the next window's tab of the same resource is resolved
     with a new page as it comes back in front. A tab left in front without a page would be taken for one an extension
     host that stopped left behind, and opened again (src/host/orphan-tabs.js). */
  control.setTabs([], -1);
  first.panel.dispose();
  assert.ok(await until(() => !t.api.test.snapshot(first.id)), 'the window lets go of the conversation with its page');
  const restored = await show(t, { id: first.id, uri: first.uri });
  assert.ok(await until(() => t.api.test.snapshot(first.id)), 'the conversation is open in the new page');
  t.api.test.retitleTabs(true);
  await sleep(RETITLE_MS);
  assert.strictEqual(reopenedUnder(t, restored.openedAt, title), undefined, 'the tab is not opened again under its title');
  assert.deepStrictEqual(control.state.closedTabs, [], 'and is not closed');
  assert.strictEqual(restored.panel.htmlSets, 1, 'its page is built once');
  assert.strictEqual(nameOf(restored.uri), 'New conversation', 'the tab keeps the resource it was opened with');
  assert.ok(restored.panel.title.includes(tabTitle(title)), `the tab shows the conversation's title: ${restored.panel.title}`);
});

/* The id of the reply a page can bookmark in the items it was last given (src/ui/fork-marks.js bookmarkable). */
function bookmarkableReply(panel) {
  const items = new Map();
  for (const m of panel.webview.posted) {
    if (m && m.type === 'reset') { items.clear(); for (const it of m.items || []) items.set(it.id, it); }
    if (m && m.type === 'update') for (const it of m.items || []) items.set(it.id, it);
  }
  const last = new Map(), ended = new Set();
  for (const it of items.values()) {
    if (it.turn === null || it.turn === undefined) continue;
    if (it.kind === 'figures') ended.add(it.turn);
    else if (!['user', 'figures', 'other', 'aside'].includes(it.kind)) last.set(it.turn, it);
  }
  for (const [turn, it] of last) if (ended.has(turn) && it.kind === 'text') return it.id;
  return '';
}

test('before VS Code 1.106 a restored tab is opened again under its title only once its page is ready, with the bookmarks the page reports', async () => {
  const t = await setUp();
  vscode.version = '1.105.0';
  control.state.closedTabs.length = 0;
  t.api.test.retitleTabs(false);
  const first = await show(t);
  const title = await firstTurn(t, first.id);
  assert.ok(title, 'the first turn ends with a title');
  /* The page is given what changed at most once a frame, later while hidden. */
  const reply = await until(() => bookmarkableReply(first.panel), 20000);
  assert.ok(reply, 'the first turn has a reply a bookmark can be on');
  control.setTabs([], -1);
  first.panel.dispose();
  assert.ok(await until(() => !t.api.test.snapshot(first.id)), 'the window lets go of the conversation with its page');
  /* As after a reload: the tab comes back in front with a new page that has not said it is ready yet. */
  const panel = countedPanel();
  await t.provider.resolveCustomEditor(t.provider.openCustomDocument(first.uri), panel);
  control.setTabs([{ label: panel.title, input: new vscode.TabInputCustom(first.uri, 'agentTower.chat.chat') }]);
  assert.ok(await until(() => t.api.test.snapshot(first.id)), 'the conversation is open in the new page');
  const since = t.opened.length;
  t.api.test.retitleTabs(true);
  await sleep(RETITLE_MS);
  assert.strictEqual(reopenedUnder(t, since, title), undefined, 'not opened again while the page is not ready');
  panel.fromPage({ type: 'ready', bookmarks: [reply] });
  assert.ok(await until(() => reopenedUnder(t, since, title)), 'opened again under its title once the page is ready');
  const held = require('../../src/ui/fork-marks').take(first.id);
  assert.strictEqual((held || []).length, 1, `the new tab takes the bookmark the restored page reported: ${JSON.stringify(held)}`);
  assert.ok(await until(() => control.state.closedTabs.length === 1), 'and the tab with the older name closes');
});

test('before VS Code 1.106 the tab is opened again under its title when the first turn ends', async () => {
  const t = await setUp();
  vscode.version = '1.105.0';
  control.state.closedTabs.length = 0;
  const older = await show(t);
  const title = await firstTurn(t, older.id);
  const again = await until(() => reopenedUnder(t, older.openedAt, title));
  assert.ok(again, 'the tab is opened again under its title, which its resource then carries');
  assert.strictEqual(again.path.split('/')[1], older.id);
  assert.ok(await until(() => control.state.closedTabs.length === 1), 'and the old tab closes');
});
