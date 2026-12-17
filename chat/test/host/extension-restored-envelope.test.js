// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Through extension.js: after a reload, a chat tab VS Code restored behind another tab keeps the envelope of a reply
 * nobody here has seen (src/host/unseen-record.js) after its title until it is clicked, as the Claude Code panel's
 * restored tab does; one whose resource still carries an envelope from before, with its reply seen since, loses it.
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
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'at-restored-envelope-'));
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
const extension = require('../../index');
const marks = require('../../src/shared/title-marks');
const envelope = require('../../src/shared/envelope');
const ap = require('../../src/host/agenttower-source');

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

test('a restored tab of a conversation with an unseen reply carries the envelope after its title; one seen since loses it', async () => {
  fs.mkdirSync(STORE, { recursive: true });
  fs.writeFileSync(path.join(STORE, 'chat-tabs.json'), JSON.stringify({ format: 1, at: Date.now(), tabs: [
    { sessionId: OC, title: 'Docs for the parser', viewColumn: 1, engine: 'opencode' },
    { sessionId: CL, title: 'Port the lexer to Rust and keep its tests', viewColumn: 1, engine: 'claude' },
    { sessionId: CX, title: 'Fix the build', viewColumn: 1, engine: 'codex' },
  ] }));
  memo.set('w:agentTower.chat.unseenReplies', { [OC]: Date.now() - 5000, [CL]: Date.now() - 4000 });
  const env = envelope.envelope(vscode);
  control.state.handlers['vscode.openWith'] = () => { throw new Error('no tab is opened with vscode.openWith'); };
  control.setTabs([control.chatTab(OC, chatUri(OC, 'Docs for the parser')), control.fileTab('/w/notes.txt'), control.chatTab(CL, chatUri(CL, 'New conversation')),
    control.chatTab(CX, chatUri(CX, `Fix the build ${env}`))], 1);
  const opened = editorModel(control.groups[0]);
  const api = extension.activate(context);
  assert.strictEqual(await api.test.startTabs(), true);
  assert.deepStrictEqual(names(), [`${OC}/Docs for the parser ${env}`, 'notes.txt', `${CL}/Port the lexer to Rust a\u2026 ${env}`, `${CX}/Fix the build`],
    'an unseen one takes the envelope after its title, shortened as a tab\'s title is, so the envelope is never cut; one seen since loses it');
  assert.deepStrictEqual(opened.map((o) => o.opts.index), [0, 2, 3], 'each in its own place');
  assert.strictEqual(control.groups[0].activeTab.label, 'notes.txt', 'the tab in front stays in front');
  assert.deepStrictEqual(api.test.chatPages(), [], 'no page is made');
  assert.deepStrictEqual([ap.nameOfUri(chatUri(OC, `Docs for the parser ${env}`)), ap.rawNameOfUri(chatUri(OC, `Docs for the parser ${env}`))],
    ['Docs for the parser', `Docs for the parser ${env}`], 'the title a resource carries is without its envelope');
  assert.strictEqual(marks.withEnvelope('Docs for the parser', true, env), `Docs for the parser ${env}`);
  close();
});

/* A tab VS Code did not bring back (src/host/tab-record.js) opens again as VS Code restores a tab behind another: with
   no page, named with the envelope of a reply nobody here has looked at, in its place in its group. Only the tab that
   was in front of its group opens in front, first, so that a tab opened behind it does not take an empty group's front
   and get a page. */
test('a dropped tab behind another opens again with no page and keeps its envelope; the one in front opens in front', async () => {
  const BH = 'ses_droppedenvelope000001';
  const FR = 'ses_droppedenvelope000002';
  fs.mkdirSync(STORE, { recursive: true });
  fs.writeFileSync(path.join(STORE, 'chat-tabs.json'), JSON.stringify({ format: 1, at: Date.now(), tabs: [
    { sessionId: BH, title: 'Look over the parser', viewColumn: 1, engine: 'opencode' },
    { sessionId: FR, title: 'Docs', viewColumn: 1, active: true, engine: 'opencode' },
  ] }));
  memo.set('w:agentTower.chat.unseenReplies', { [BH]: Date.now() - 3000 });
  const env = envelope.envelope(vscode);
  const group = control.groups[0];
  control.setTabs([control.fileTab('/w/notes.txt')], 0);
  const behind = editorModel(group);
  /* vscode.openWith puts the tab it opens in front of its group, which builds its page. */
  const inFront = [];
  control.state.handlers['vscode.openWith'] = (uri, viewType, opts) => {
    inFront.push({ id: uri.path.split('/')[1], opts });
    const tab = { label: uri.path.split('/').slice(2).join('/'), input: new vscode.TabInputCustom(uri, viewType), isActive: true, isPinned: false, group };
    for (const t of group.tabs) t.isActive = false;
    group.tabs.push(tab);
    group.activeTab = tab;
    control.tabsChanged();
  };
  const api = extension.activate(context);
  assert.strictEqual(await api.test.startTabs(), true);
  /* The fake makes no page for it, so the tab in front may be taken for one an extension host left behind and opened
     again (src/host/orphan-tabs.js): each conversation is counted once. */
  assert.deepStrictEqual([...new Set(inFront.map((o) => o.id))], [FR], 'only the tab that was in front of its group opens in front');
  assert.deepStrictEqual(behind.map((o) => [o.uri.includes(BH) ? BH : o.uri, o.opts.inactive, o.opts.preserveFocus]), [[BH, true, true]],
    'the one behind it opens behind, without the focus, so that no page is made for it');
  assert.deepStrictEqual(names(), ['notes.txt', `${BH}/Look over the parser ${env}`, `${FR}/Docs`],
    'it carries the envelope of its unseen reply after its title, in its place before the tab in front');
  assert.strictEqual(group.activeTab.label, 'Docs', 'the tab that was in front is in front again');
  close();
});
