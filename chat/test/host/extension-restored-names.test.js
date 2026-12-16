// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Through extension.js: after a reload, the chat tabs VS Code restored behind another tab, which VS Code names after
 * their resources until they are shown, are named by their conversations' titles from the start, as the record of the
 * window's chat tabs kept them (src/host/tab-record.js): each in its own place, none brought to the front, no page
 * made. One whose title is not known keeps its name. src/host/restored-names.js: a new tab VS Code puts in the wrong
 * place is closed and the old one kept, one it puts in front takes the old one's place, and no other tab is renamed;
 * an old one shown while its new one is placed stays in front, and the new one is closed.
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
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'at-restored-names-'));
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
const extension = require('../../index');
const { createRestoredNames } = require('../../src/host/restored-names');

const STORE = path.join(HOME, 'workspace-storage');
const memo = new Map();
const context = {
  subscriptions: [],
  secrets: control.secrets,
  extensionPath: ROOT,
  extensionUri: vscode.Uri.file(ROOT),
  globalStorageUri: vscode.Uri.file(path.join(HOME, 'storage')),
  storageUri: vscode.Uri.file(STORE),
  globalState: { get: (k, d) => (memo.has(k) ? memo.get(k) : d), update: async (k, v) => { memo.set(k, v); } },
  workspaceState: { get: (k, d) => (memo.has(`w:${k}`) ? memo.get(`w:${k}`) : d), update: async (k, v) => { memo.set(`w:${k}`, v); } },
  extension: { packageJSON: { version: '0.0.1' } },
};
const close = () => {
  extension.deactivate();
  for (const d of context.subscriptions.splice(0)) { try { d.dispose(); } catch (_) { /* gone */ } }
};
test.after(() => close());

const OC = 'ses_restorednames00000001';
const CL = 'fa4efa4e-0000-4000-8000-000000000010';
const CX = '019b2c4e-0000-7000-8000-00000000e143';
const UN = 'ses_restorednames00000002';
const chatUri = (id, name) => vscode.Uri.from({ scheme: 'agenttowerchat-session', path: `/${id}/${name}` });
const VIEW = 'agentTower.chat.chat';

/* VS Code's _workbench.openWith with { inactive, index }, and closing tabs, on the fake's one group. */
function editorModel(group) {
  const opened = [];
  control.state.handlers['_workbench.openWith'] = (uri, viewType, [column, opts]) => {
    opened.push({ uri: String(uri), viewType, column, opts });
    const tab = { label: uri.path.split('/').slice(2).join('/'), input: new vscode.TabInputCustom(uri, viewType), isActive: false, isPinned: false, group };
    group.tabs.splice(opts.index, 0, tab);
    control.tabsChanged();
  };
  vscode.window.tabGroups.close = async (tabs) => { control.closeTabs([].concat(tabs)); return true; };
  return opened;
}
const names = () => control.groups[0].tabs.map((t) => (t.input instanceof vscode.TabInputCustom ? t.input.uri.path.split('/').slice(1).join('/') : t.label));

test('chat tabs restored behind another are named by their conversations\' titles at the start, in their places', async () => {
  fs.mkdirSync(STORE, { recursive: true });
  fs.writeFileSync(path.join(STORE, 'chat-tabs.json'), JSON.stringify({ format: 1, at: Date.now(), tabs: [
    { sessionId: OC, title: 'Docs for the parser', viewColumn: 1, engine: 'opencode' },
    { sessionId: CL, title: 'Port the lexer to Rust and keep its tests', viewColumn: 1, engine: 'claude' },
    { sessionId: CX, title: 'Fix the build', viewColumn: 1, engine: 'codex' },
    { sessionId: UN, title: 'New conversation', viewColumn: 1, engine: 'opencode' },
  ] }));
  control.state.handlers['vscode.openWith'] = () => { throw new Error('no tab is opened with vscode.openWith'); };
  control.setTabs([control.chatTab(OC, chatUri(OC, 'New conversation')), control.fileTab('/w/notes.txt'), control.chatTab(CL, chatUri(CL, 'New conversation')),
    control.chatTab(UN, chatUri(UN, 'New conversation')), control.chatTab(CX, chatUri(CX, 'Fix the build'))], 1);
  const opened = editorModel(control.groups[0]);
  const api = extension.activate(context);
  assert.strictEqual(await api.test.startTabs(), true);
  assert.deepStrictEqual(names(), [`${OC}/Docs for the parser`, 'notes.txt', `${CL}/Port the lexer to Rust a\u2026`, `${UN}/New conversation`, `${CX}/Fix the build`],
    'each takes its title, shortened as a tab\'s title is, in its own place; one with no title known, or with its title already, is left');
  assert.deepStrictEqual(opened.map((o) => [o.viewType, o.column, o.opts.inactive, o.opts.preserveFocus, o.opts.index]), [[VIEW, 0, true, true, 0], [VIEW, 0, true, true, 2]],
    'opened in the first group behind the tab in front, at the old tab\'s place');
  assert.strictEqual(control.groups[0].activeTab.label, 'notes.txt', 'the tab in front stays in front');
  assert.deepStrictEqual(api.test.chatPages(), [], 'no page is made');
  close();
});

test('restored-names: a tab put elsewhere or in front is taken back, and no other is renamed', async () => {
  const group = { viewColumn: 2, tabs: [], activeTab: null };
  const tabOf = (id, name, active = false) => ({ input: { uri: { path: `/${id}/${name}`, toString() { return `s:/${id}/${name}`; } } }, isActive: active, group });
  group.tabs = [tabOf('f', 'file', true), tabOf('a', 'New conversation'), tabOf('b', 'New conversation')];
  group.activeTab = group.tabs[0];
  const closed = [];
  let misplace = 'elsewhere';
  const fakeCode = {
    window: { tabGroups: { all: [group], close: async (t) => { closed.push(t); group.tabs = group.tabs.filter((x) => x !== t); return true; } } },
    commands: { executeCommand: async (cmd, uri, viewType, [column, opts]) => {
      const t = { input: { uri }, isActive: misplace === 'front', group };
      group.tabs.splice(misplace === 'elsewhere' ? group.tabs.length : opts.index, 0, t);
      /* The user shows the old tab while the new one is placed. */
      if (misplace === 'shown') {
        for (const x of group.tabs) x.isActive = x.input.uri.path === `/${uri.path.split('/')[1]}/New conversation`;
        group.activeTab = group.tabs.find((x) => x.isActive);
      }
    } },
  };
  const deps = { vscode: fakeCode, isChatTab: (t) => t.input.uri.path.split('/')[1] !== 'f', sessionOf: (u) => u.path.split('/')[1], nameOf: (u) => u.path.split('/').slice(2).join('/'),
    resolved: () => false, titleOf: (id) => `Title ${id}`, tabName: (t) => t, uriOf: (id, t) => ({ path: `/${id}/${t}`, toString() { return `s:/${id}/${t}`; } }), viewType: 'v' };
  const names1 = createRestoredNames(deps, { settleMs: 0 });
  assert.strictEqual(names1.pending(), true);
  assert.strictEqual(await names1.run(), 0);
  assert.deepStrictEqual(group.tabs.map((t) => t.input.uri.path), ['/f/file', '/a/New conversation', '/b/New conversation'], 'the tab put at the end is closed and the old one kept');
  assert.strictEqual(names1.pending(), false, 'and none is renamed after that');

  misplace = 'front';
  closed.length = 0;
  const names2 = createRestoredNames(deps, { settleMs: 0 });
  assert.strictEqual(await names2.run(), 0);
  assert.deepStrictEqual(group.tabs.map((t) => t.input.uri.path), ['/f/file', '/a/Title a', '/b/New conversation'],
    'one that came to the front has its page and its title there: it takes the old one\'s place, so the conversation has one tab, and nothing else is renamed');

  misplace = 'right';
  group.tabs = [tabOf('f', 'file', true), tabOf('a', 'New conversation'), tabOf('b', 'New conversation')];
  const names3 = createRestoredNames(deps, { settleMs: 0 });
  assert.strictEqual(await names3.run(), 2);
  assert.deepStrictEqual(group.tabs.map((t) => t.input.uri.path), ['/f/file', '/a/Title a', '/b/Title b']);

  /* A tab VS Code names otherwise than its resource reads is opened again once for a title, not on every look. */
  group.tabs = [tabOf('f', 'file', true), tabOf('a', 'New conversation')];
  const odd = createRestoredNames({ ...deps, nameOf: () => 'not what it reads' }, { settleMs: 0 });
  assert.strictEqual(await odd.run(), 1);
  assert.deepStrictEqual([await odd.run(), odd.pending(), group.tabs.length], [0, false, 2], 'the second look renames nothing');

  misplace = 'shown';
  closed.length = 0;
  group.tabs = [tabOf('f', 'file', true), tabOf('a', 'New conversation')];
  group.activeTab = group.tabs[0];
  const names4 = createRestoredNames(deps, { settleMs: 0 });
  assert.strictEqual(await names4.run(), 0);
  assert.deepStrictEqual([group.tabs.map((t) => t.input.uri.path), group.activeTab && group.activeTab.input.uri.path, closed.map((t) => t.input.uri.path)],
    [['/f/file', '/a/New conversation'], '/a/New conversation', ['/a/Title a']],
    'shown while its new tab was placed, the old tab stays in front, its page to name it, and the new one is closed');
});
