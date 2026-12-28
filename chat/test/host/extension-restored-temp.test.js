// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * These tests run extension.js with Agent Tower keeping temporary conversations. After VS Code opens the folder again,
 * a temporary conversation's chat tab that VS Code restored behind another tab has the hourglass before its title, as
 * its page draws it; one that becomes temporary later gets the hourglass, and one that is kept loses it. A temporary
 * conversation's tab that VS Code dropped is opened again behind the others from the record of the window's chat tabs
 * (src/host/tab-record.js) and named the same way. This holds for Claude Code, Codex and OpenCode. A title read back
 * from a tab's resource (nameOfUri) has no hourglass.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');
const { within, WAIT_MS } = require('../hang-guard');

const ROOT = path.join(__dirname, '..', '..');
const { vscode, control } = fake.create();
fake.install(vscode);
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'at-restored-temp-'));
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
const extension = require('../../index');
const ap = require('../../src/host/agenttower-source');

const HOURGLASS = '\u23F3';
const OC = 'ses_restoredtemp000000001';
const CL = 'fa4efa4e-0000-4000-8000-0000000000a1';
const CX = '019b2c4e-0000-7000-8000-0000000000a2';
const GONE_TEMP = 'fa4efa4e-0000-4000-8000-0000000000a3';
const GONE = 'ses_restoredtemp000000002';
const GONE_OC_TEMP = 'ses_restoredtemp000000003';
const GONE_CX_TEMP = '019b2c4e-0000-7000-8000-0000000000a4';
/* The temporary conversations Agent Tower has, by source. */
const temp = { opencode: new Set([OC, GONE_OC_TEMP]), 'claude-code': new Set([CL, GONE_TEMP]), codex: new Set([GONE_CX_TEMP]) };
const listeners = new Set();
const core = {
  version: '1.20.0',
  features: ['temporary'],
  sources: [],
  registerSource(s) { core.sources.push(s); return { accepted: true, code: '', reason: '', registration: { dispose() {} } }; },
  isTemporary: (sourceId, id) => !!temp[sourceId] && temp[sourceId].has(id),
  temporaryIds: (sourceId) => Object.freeze([...(temp[sourceId] || [])].sort()),
  onDidChangeTemporary(fn) { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
  async addTemporary() { return { ok: false, reason: 'not in this test' }; },
  tell(sourceId) { for (const fn of [...listeners]) fn({ sourceId }); },
};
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
test.after(() => {
  extension.deactivate();
  for (const d of context.subscriptions.splice(0)) { try { d.dispose(); } catch (_) { /* gone */ } }
});
const until = async (fn, ms = WAIT_MS) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v || Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, 30));
  }
};
const chatUri = (id, name) => vscode.Uri.from({ scheme: 'agenttowerchat-session', path: `/${id}/${name}` });

test('restored tabs of temporary conversations are named with the hourglass, and so are the tabs of each agent that the record opens again', async () => {
  fs.mkdirSync(STORE, { recursive: true });
  fs.writeFileSync(path.join(STORE, 'chat-tabs.json'), JSON.stringify({ format: 1, at: Date.now(), tabs: [
    { sessionId: OC, title: 'Docs for the parser', viewColumn: 1, engine: 'opencode' },
    { sessionId: CL, title: 'Port the lexer to Rust and keep its tests', viewColumn: 1, engine: 'claude' },
    { sessionId: CX, title: 'Fix the build', viewColumn: 1, engine: 'codex' },
    { sessionId: GONE_TEMP, title: 'A dropped temporary one', viewColumn: 1, engine: 'claude' },
    { sessionId: GONE, title: 'A dropped one', viewColumn: 1, engine: 'opencode' },
    { sessionId: GONE_OC_TEMP, title: 'Dropped OpenCode one', viewColumn: 1, engine: 'opencode' },
    { sessionId: GONE_CX_TEMP, title: 'Dropped Codex one', viewColumn: 1, engine: 'codex' },
  ] }));
  control.state.handlers['vscode.openWith'] = () => { throw new Error('no tab is opened with vscode.openWith'); };
  control.setTabs([control.chatTab(OC, chatUri(OC, 'New conversation')), control.fileTab('/w/notes.txt'), control.chatTab(CL, chatUri(CL, 'New conversation')),
    control.chatTab(CX, chatUri(CX, 'New conversation'))], 1);
  const group = control.groups[0];
  const opened = [];
  control.state.handlers['_workbench.openWith'] = (uri, viewType, [column, opts]) => {
    opened.push(String(uri.path));
    const tab = { label: uri.path.split('/').slice(2).join('/'), input: new vscode.TabInputCustom(uri, viewType), isActive: false, isPinned: false, group };
    group.tabs.splice(Math.min(opts.index == null ? group.tabs.length : opts.index, group.tabs.length), 0, tab);
    control.tabsChanged();
  };
  vscode.window.tabGroups.close = async (tabs) => { control.closeTabs([].concat(tabs)); return true; };
  const names = () => group.tabs.map((t) => (t.input instanceof vscode.TabInputCustom ? t.input.uri.path.split('/').slice(1).join('/') : t.label));
  const api = extension.activate(context, { core });
  assert.strictEqual(await within(api.test.startTabs(), WAIT_MS, 'the start of the window: the dropped tabs opened again and the restored ones named (api.test.startTabs)'), true);
  const now = names();
  assert.ok(now.includes(`${OC}/${HOURGLASS} Docs for the parser`), `OpenCode's temporary one is named with the hourglass: ${now}`);
  assert.ok(now.includes(`${CL}/${HOURGLASS} Port the lexer to Rust a\u2026`), `and Claude Code's, its title shortened as tab titles are: ${now}`);
  assert.ok(now.includes(`${CX}/Fix the build`), `an ordinary one is named without it: ${now}`);
  assert.ok(opened.includes(`/${GONE}/A dropped one`), `a dropped ordinary tab is opened again under its title: ${opened}`);
  assert.ok(opened.includes(`/${GONE_TEMP}/${HOURGLASS} A dropped temporary one`), `and a dropped temporary Claude Code tab, with the hourglass: ${opened}`);
  assert.ok(opened.includes(`/${GONE_CX_TEMP}/${HOURGLASS} Dropped Codex one`), `and a dropped temporary Codex tab: ${opened}`);
  assert.ok(opened.includes(`/${GONE_OC_TEMP}/${HOURGLASS} Dropped OpenCode one`), `and a dropped temporary OpenCode tab: ${opened}`);
  assert.deepStrictEqual([GONE_TEMP, GONE_CX_TEMP, GONE_OC_TEMP].map((id) => opened.filter((p) => p.startsWith(`/${id}/`)).length), [1, 1, 1],
    `each dropped temporary tab is opened once: ${opened}`);
  assert.strictEqual(control.groups[0].activeTab.label, 'notes.txt', 'the tab in front stays in front');
  assert.deepStrictEqual(api.test.chatPages(), [], 'no page is made');

  temp.codex.add(CX);
  core.tell('codex');
  assert.ok(await until(() => names().includes(`${CX}/${HOURGLASS} Fix the build`)), `one that becomes temporary later gets the hourglass: ${names()}`);
  temp['claude-code'].delete(CL);
  core.tell('claude-code');
  assert.ok(await until(() => names().includes(`${CL}/Port the lexer to Rust a\u2026`)), `and one that is kept loses it: ${names()}`);

  assert.strictEqual(ap.nameOfUri(chatUri(OC, `${HOURGLASS} Docs for the parser`)), 'Docs for the parser', 'the name read back from a resource has no hourglass');
});
