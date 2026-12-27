// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat page in the side bar (src/host/chat-sidebar.js): one conversation at a time, opened through the chat editor
 * in a panel-shaped wrapper of the view, kept across a reload, never beside its own tab; the Restricted Mode stand-in of
 * the trust gate; and, through extension.js with the window tests' fake backend, the sources' sidebar places.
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
process.env.AGENT_TOWER_CHAT_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'na-sidebar-'));
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
const sidebarMod = require('../../src/host/chat-sidebar');
const { createTrustGate } = require('../../src/host/trust-gate');
const chatText = require('../ui/page-text');

const settle = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 10000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v || Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, 30));
  }
};
const memento = (m = new Map()) => ({ m, get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { if (v === undefined) m.delete(k); else m.set(k, v); } });

/* A sidebar with a stand-in chat editor that records each panel it is given. */
function make({ memo = memento(), tabs = new Map(), version, appName } = {}) {
  const opened = [];
  const started = [];
  const editor = { resolveCustomEditor: async (doc, panel) => { opened.push({ uri: doc.uri, panel }); } };
  const was = vscode.version;
  const wasApp = vscode.env.appName;
  if (version !== undefined) vscode.version = version;
  if (appName !== undefined) vscode.env.appName = appName;
  const s = sidebarMod.createChatSidebar({ vscode, editor, uriOf: (id) => vscode.Uri.from({ scheme: 'agenttowerchat-session', path: `/${id}` }),
    tabOf: (id) => tabs.get(id) || null, memo, start: () => { started.push(true); }, log: () => {} });
  vscode.version = was;
  vscode.env.appName = wasApp;
  /* VS Code builds the view when it is first shown. */
  const view = control.view();
  control.state.handlers[`${s.viewId}.focus`] = () => { if (!s.built) { s.built = true; s.provider.resolveWebviewView(view); } view.show(); };
  return { s, view, opened, started, memo };
}

test('secondary side bar: 1.106 and later have one, earlier ones get the view in its own container', () => {
  assert.strictEqual(sidebarMod.hasSecondary('1.106.0'), true);
  assert.strictEqual(sidebarMod.hasSecondary('1.110.2'), true);
  assert.strictEqual(sidebarMod.hasSecondary('2.0.0'), true);
  assert.strictEqual(sidebarMod.hasSecondary('1.105.3'), false);
  assert.strictEqual(sidebarMod.hasSecondary(''), false);
  assert.strictEqual(make({ version: '1.107.0' }).s.viewId, 'agentTower.chat.sidebarSecondary');
  assert.strictEqual(make({ version: '1.96.2' }).s.viewId, 'agentTower.chat.sidebar');
});

test('secondary side bar: Cursor gets the view in its own container whatever its version, as Codex\'s extension does', () => {
  assert.strictEqual(sidebarMod.hasSecondary('1.106.0', 'Cursor'), false);
  assert.strictEqual(sidebarMod.hasSecondary('1.110.2', 'Cursor Nightly'), false);
  assert.strictEqual(sidebarMod.hasSecondary('1.106.0', 'Visual Studio Code'), true);
  assert.strictEqual(sidebarMod.hasSecondary('1.106.0', 'Windsurf'), true);
  assert.strictEqual(make({ version: '1.107.0', appName: 'Cursor' }).s.viewId, 'agentTower.chat.sidebar');
  assert.strictEqual(make({ version: '1.107.0', appName: 'Visual Studio Code' }).s.viewId, 'agentTower.chat.sidebarSecondary');
  const handbook = fs.readFileSync(path.join(ROOT, '..', 'docs', 'chat.md'), 'utf8');
  assert.match(handbook, /in earlier versions, and in Cursor, it has its own activity bar container/, 'and the handbook says where the view is in Cursor');
});

test('opening a conversation builds the view and hands it to the chat editor in a panel-shaped wrapper', async () => {
  const { s, view, opened, memo } = make();
  assert.strictEqual(await s.open('ses_a1'), true);
  await settle();
  assert.strictEqual(opened.length, 1);
  assert.strictEqual(opened[0].uri.path, '/ses_a1');
  const p = opened[0].panel;
  assert.strictEqual(p.webview, view.webview, 'the page goes into the view');
  assert.strictEqual(s.current(), 'ses_a1');
  assert.strictEqual(s.isSidebar(p), true);
  assert.strictEqual(memo.m.get(sidebarMod.KEY), 'ses_a1', 'kept for the next window');
  assert.strictEqual(control.state.context[sidebarMod.SHOWS], true);

  /* The wrapper: visible and active follow the view, the title is the view's description, reveal shows the view. */
  let changes = 0;
  p.onDidChangeViewState(() => changes++);
  assert.strictEqual(p.visible, true);
  assert.strictEqual(p.active, true);
  view.setVisible(false);
  assert.strictEqual(p.visible, false);
  assert.strictEqual(p.active, false);
  assert.strictEqual(changes, 1);
  p.title = 'Fix the parser';
  assert.strictEqual(view.description, 'Fix the parser');
  const before = control.state.commands.filter((c) => c[0] === `${s.viewId}.focus`).length;
  p.reveal(p.viewColumn, false);
  await settle();
  assert.strictEqual(control.state.commands.filter((c) => c[0] === `${s.viewId}.focus`).length, before + 1);
  assert.strictEqual(view.visible, true);

  /* The same conversation again only shows the view. */
  assert.strictEqual(await s.open('ses_a1'), true);
  assert.strictEqual(opened.length, 1);
});

test('visibleOne names the conversation only while the view is on the screen, and onDidChangeLook tells each change', async () => {
  const { s, view } = make();
  let told = 0;
  s.onDidChangeLook(() => told++);
  assert.strictEqual(s.visibleOne(), '');
  await s.open('ses_v1');
  await settle();
  assert.strictEqual(s.visibleOne(), 'ses_v1');
  assert.ok(told >= 1, 'taking the conversation is told');
  const before = told;
  view.setVisible(false);
  assert.strictEqual(s.visibleOne(), '', 'a hidden view shows nothing');
  assert.ok(told > before, 'hiding the view is told');
  const shown = told;
  view.setVisible(true);
  assert.strictEqual(s.visibleOne(), 'ses_v1');
  assert.ok(told > shown, 'showing it again is told');
  s.close();
  assert.strictEqual(s.visibleOne(), '');
});

test('another conversation takes the place of the first, whose panel closes as a tab would', async () => {
  const { s, opened } = make();
  await s.open('ses_a1');
  await settle();
  let gone = 0;
  opened[0].panel.onDidDispose(() => gone++);
  await s.open('ses_b2');
  await settle();
  assert.strictEqual(gone, 1);
  assert.strictEqual(opened[0].panel.disposed, true);
  assert.strictEqual(opened.length, 2);
  assert.strictEqual(opened[1].uri.path, '/ses_b2');
  assert.strictEqual(s.current(), 'ses_b2');
  assert.strictEqual(s.isSidebar(opened[0].panel), false);
});

test('a conversation in a tab of this window is brought forward there, never opened beside it', async () => {
  const tab = control.panel();
  const { s, opened } = make({ tabs: new Map([['ses_t1', tab]]) });
  assert.strictEqual(await s.open('ses_t1'), true);
  await settle();
  assert.strictEqual(tab.revealed, 1);
  assert.strictEqual(opened.length, 0);
  assert.strictEqual(s.current(), '');
});

test('close empties the view, whose button starts a conversation there; a panel closed from elsewhere does the same', async () => {
  const { s, view, opened, started, memo } = make();
  await s.open('ses_a1');
  await settle();
  assert.strictEqual(s.close(), true);
  assert.strictEqual(opened[0].panel.disposed, true);
  assert.strictEqual(s.current(), '');
  assert.ok(!memo.m.has(sidebarMod.KEY));
  assert.strictEqual(control.state.context[sidebarMod.SHOWS], false);
  assert.ok(view.webview.html.includes(sidebarMod.EMPTY));
  assert.ok(view.webview.html.includes(sidebarMod.START));
  view.fromPage({ type: 'start' });
  await settle();
  assert.strictEqual(started.length, 1);
  assert.strictEqual(s.close(), false, 'nothing left to close');

  /* A takeover from another window disposes the panel itself. */
  await s.open('ses_c3');
  await settle();
  assert.strictEqual(view.heard.size, 0, 'the empty page stops listening once a conversation is in the view');
  opened[1].panel.dispose();
  assert.strictEqual(s.current(), '');
  assert.ok(!memo.m.has(sidebarMod.KEY));
  assert.ok(view.webview.html.includes(sidebarMod.EMPTY));
});

test('the conversation is opened again after a reload, and when the view comes back after the user closed it', async () => {
  const memo = memento(new Map([[sidebarMod.KEY, 'ses_kept']]));
  const { s, view, opened } = make({ memo });
  assert.strictEqual(s.current(), '', 'not open until the view is built');
  s.provider.resolveWebviewView(view);
  s.built = true;
  await settle();
  assert.deepStrictEqual(opened.map((o) => o.uri.path), ['/ses_kept']);
  assert.strictEqual(s.current(), 'ses_kept');

  view.dispose();
  assert.strictEqual(opened[0].panel.disposed, true, 'the conversation stops with the view');
  assert.strictEqual(memo.m.get(sidebarMod.KEY), 'ses_kept');
  const again = control.view();
  s.provider.resolveWebviewView(again);
  await settle();
  assert.strictEqual(opened.length, 2);
  assert.strictEqual(opened[1].panel.webview, again.webview);
});

test('Restricted Mode: the sidebar view shows the trust page until the real view takes it over', async () => {
  const { vscode: v, control: c } = fake.create();
  v.workspace.isTrusted = false;
  const gate = createTrustGate({ vscode: v, viewType: 'agentTower.chat.chat', views: sidebarMod.VIEWS, commands: [], log: () => {} });
  assert.deepStrictEqual(Object.keys(c.state.views).sort(), [...sidebarMod.VIEWS].sort());
  const view = c.view();
  c.state.views['agentTower.chat.sidebar'].provider.resolveWebviewView(view);
  assert.match(view.webview.html, /chat pages and their commands do nothing in Restricted Mode/);
  assert.strictEqual(gate.waitingViews(), 1);
  view.fromPage({ type: 'manageTrust' });
  assert.ok(c.state.commands.some((x) => x[0] === 'workbench.trust.manage'));
  const got = [];
  gate.useView({ resolveWebviewView: (x) => got.push(x) });
  await settle();
  assert.deepStrictEqual(got, [view]);
  assert.strictEqual(gate.waitingViews(), 0);
  assert.strictEqual(view.heard.size, 0, 'the trust page no longer listens');
});

test('through extension.js: the OpenCode source opens and starts conversations in the sidebar, which shownIn names, and closes them there', async () => {
  const extension = require('../../index');
  const context = {
    subscriptions: [],
    secrets: control.secrets,
    extensionPath: ROOT,
    extensionUri: vscode.Uri.file(ROOT),
    globalStorageUri: vscode.Uri.file(path.join(process.env.AGENT_TOWER_CHAT_HOME, 'storage')),
    globalState: memento(),
    workspaceState: memento(),
    extension: { packageJSON: { version: '0.0.1' } },
  };
  control.state.config['agentTower.chat.openCodeNewConversationModel'] = 'fake/fake-small';
  try {
    const api = extension.activate(context);
    await api.test.registered;
    assert.strictEqual(control.state.context[sidebarMod.NO_SECONDARY], true, 'the fake has no version, so the view is in its own container');
    const source = api.test.source;
    assert.deepStrictEqual(source.sessionActions.create, ['tab', 'sidebar']);
    assert.ok(source.features.includes('shownIn'));
    const viewId = api.test.sidebar().viewId;
    const view = control.view();
    let built = false;
    control.state.handlers[`${viewId}.focus`] = () => { if (!built) { built = true; control.state.views[viewId].provider.resolveWebviewView(view); } view.show(); };
    const opened = [];
    control.state.handlers['vscode.openWith'] = (uri) => opened.push(uri.toString());

    const made = (await source.runSessionAction('create', [], { where: 'sidebar' })).results[0];
    assert.strictEqual(made.outcome, 'done');
    const a = made.sessionId;
    assert.ok(a, 'a new conversation');
    assert.deepStrictEqual(opened, [], 'no tab opened');
    await until(() => api.test.sidebar().current === a && source.shows(a));
    assert.strictEqual(source.shownIn(a), 'sidebar');
    assert.strictEqual(view.description !== undefined, true);
    view.fromPage({ type: 'ready' });

    /* Opening it in a tab now brings the sidebar forward instead. */
    const shownBefore = view.shown;
    assert.deepStrictEqual((await source.runSessionAction('open', [a], { where: 'tab' })).results, [{ sessionId: a, outcome: 'done' }]);
    assert.deepStrictEqual(opened, []);
    assert.ok(view.shown > shownBefore);

    /* A second conversation, opened from the list in the sidebar, takes the first one's place. */
    await control.state.handlers['agentTower.chat.newConversation']();
    const b = opened[0].slice('agenttowerchat-session:/'.length).split('/')[0];
    assert.deepStrictEqual((await source.runSessionAction('open', [b], { where: 'sidebar' })).results, [{ sessionId: b, outcome: 'done' }]);
    await until(() => api.test.sidebar().current === b && !api.test.snapshot(a));
    assert.strictEqual(api.test.snapshot(a), null, 'the first one closed with its place in the sidebar');

    /* The session list's close action closes the sidebar's conversation. */
    assert.deepStrictEqual((await source.runSessionAction('close', [b], {})).results, [{ sessionId: b, outcome: 'done' }]);
    await until(() => !api.test.snapshot(b));
    assert.strictEqual(api.test.sidebar().current, '');
    assert.ok(view.webview.html.includes(sidebarMod.EMPTY));

    /* The view title's commands. */
    assert.strictEqual(await control.state.handlers['agentTower.chat.newConversationInSidebar'](), true);
    await until(() => api.test.sidebar().current);
    assert.strictEqual(await control.state.handlers['agentTower.chat.closeSidebarConversation'](), true);
    assert.strictEqual(api.test.sidebar().current, '');

    /* The editor title bar's sidebar button shows the view. */
    const ran = control.state.commands.length;
    await control.state.handlers['agentTower.chat.openSidebar']();
    assert.ok(control.state.commands.slice(ran).some((c) => (Array.isArray(c) ? c[0] : c && c.id ? c.id : c) === `${api.test.sidebar().viewId}.focus`),
      'Open the Chat Sidebar focuses the view');
  } finally {
    await extension.deactivate();
  }
});

test('a narrow view: below NARROW_BELOW pixels, by the width its page reports, its title bar has only Session History and New Session, as in the Claude Code panel\'s side bar, leaving room for its name; the close button returns once it is wider', async () => {
  const { s } = make();
  const key = sidebarMod.NARROW;
  assert.strictEqual(key, 'agentTower.chat.sidebarNarrow');
  assert.strictEqual(sidebarMod.NARROW_BELOW, 400);
  s.noteHistory({ type: 'sideWidth', width: 300 });
  await settle();
  assert.strictEqual(control.state.context[key], true, '300 pixels is narrow');
  const count = () => Object.keys(control.state.context).length;
  const before = count();
  s.noteHistory({ type: 'sideWidth', width: 399 });
  s.noteHistory({ type: 'sideWidth', width: 'wide' });
  s.noteHistory({ type: 'sideWidth', width: 0 });
  await settle();
  assert.strictEqual(control.state.context[key], true, 'still narrow at 399, and a width that is not a positive number changes nothing');
  assert.strictEqual(count(), before);
  s.noteHistory({ type: 'sideWidth', width: 400 });
  await settle();
  assert.strictEqual(control.state.context[key], false, '400 pixels is not narrow');
  s.noteHistory({ type: 'historyOpen' });
  await settle();
  assert.strictEqual(control.state.context['agentTower.chat.sidebarHistory'], 'open', 'the history list is reported open');
  /* The title bar's close button only while the view is not narrow: no … menu item, which VS Code would draw a button for
     in its room. */
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));
  const close = pkg.contributes.menus['view/title'].filter((m) => m.command === 'agentTower.chat.closeSidebarConversation');
  assert.deepStrictEqual(close.map((m) => [m.group, m.when.endsWith('&& agentTower.chat.sidebarShows && !agentTower.chat.sidebarNarrow')]), [['navigation@2', true]]);
  assert.strictEqual(pkg.contributes.menus.commandPalette.find((m) => m.command === 'agentTower.chat.closeSidebarConversation').when, 'agentTower.chat.sidebarShows && agentTower.chat.sidebarNarrow && isWorkspaceTrusted', 'in the Command Palette only while the view is narrow, when its title bar has no close button');
  /* The side bar's page reports its width once, and again on each change. */
  const page = chatText.script();
  assert.match(page, /if \(document\.documentElement\.dataset\.place === 'sidebar'\) \{[\s\S]{0,400}api\.postMessage\(\{ type: 'sideWidth', width \}\);[\s\S]{0,120}sayWidth\(\);\n\s*window\.addEventListener\('resize', sayWidth\);/);
  const handbook = fs.readFileSync(path.join(ROOT, '..', 'docs', 'chat.md'), 'utf8');
  assert.match(handbook, /When the view is narrower than 400 pixels, the title bar shows only the history and \*\*\+\*\* buttons/, 'the handbook says so');
});
