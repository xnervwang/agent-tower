// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Through extension.js: the status bar's words after the chat tabs VS Code did not restore are opened again are given
 * the agent of each tab opened, from the record of the window's chat tabs (src/host/tab-record.js), so that tabs all of
 * Codex's can be named so (src/host/codex-cmds.js droppedNote). The words themselves are stood in for here.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');
const { WAIT_MS } = require('../hang-guard');

const ROOT = path.join(__dirname, '..', '..');
const { vscode, control } = fake.create();
fake.install(vscode);
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'at-dropped-note-'));
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
/* The words stand-in, put in before extension.js takes the function. */
const cmds = require('../../src/host/codex-cmds');
const words = cmds.droppedNote;
cmds.droppedNote = (n, engines) => JSON.stringify({ n, engines: engines === undefined ? null : engines });
const extension = require('../../index');
cmds.droppedNote = words;
const notes = [];
vscode.window.setStatusBarMessage = (text, ms) => { notes.push([text, ms]); return { dispose() {} }; };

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
/* Each activation here is VS Code opening the window again, which gives it a session id of its own. Without one, the
   chat pages take the activation for an extension host that started again in a window that stayed, and close and open
   again a chat tab in front that they have not resolved (src/host/orphan-tabs.js), as they would after a restart of
   the extension host; three seconds after the start, which on a loaded machine is before the record of the chat tabs
   has closed the tab that VS Code brought back. */
let windows = 0;
const activate = () => { vscode.env.sessionId = `window-${++windows}`; return extension.activate(context); };
const until = async (f, ms = WAIT_MS) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v || Date.now() > end) return v; await new Promise((r) => setTimeout(r, 50)); } };

const CX1 = '019b2c4e-0000-7000-8000-00000000c0d1';
const CX2 = '019b2c4e-0000-7000-8000-00000000c0d2';
const OC = 'ses_droppednote0000000001';
const record = (tabs) => {
  fs.mkdirSync(STORE, { recursive: true });
  fs.writeFileSync(path.join(STORE, 'chat-tabs.json'), JSON.stringify({ format: 1, at: Date.now(), tabs }));
};

test('the words after reopening dropped tabs are given the agent of each tab, from the record', async (t) => {
  /* Closed when the check fails too: an activation left running opens the next check's tabs as well. */
  t.after(close);
  record([{ sessionId: CX1, title: 'Port the parser', viewColumn: 1, engine: 'codex' }, { sessionId: CX2, title: 'Fix the lexer', viewColumn: 1, engine: 'codex', active: true }]);
  const opened = [];
  /* The tab in front opens with vscode.openWith, the one behind it with _workbench.openWith, as VS Code restores it. */
  control.state.handlers['vscode.openWith'] = (uri) => { opened.push(uri.path.split('/')[1]); };
  control.state.handlers['_workbench.openWith'] = (uri) => { opened.push(uri.path.split('/')[1]); };
  activate();
  const note = await until(() => notes.find(([w]) => w.startsWith('{')));
  assert.deepStrictEqual(opened.sort(), [CX1, CX2].sort(), 'both tabs are opened again');
  assert.deepStrictEqual(note && [JSON.parse(note[0]), note[1]], [{ n: 2, engines: ['codex', 'codex'] }, 10000], 'the words are told each is a Codex tab');
  close();

  notes.length = 0;
  control.state.handlers['vscode.openWith'] = () => {};
  control.state.handlers['_workbench.openWith'] = () => {};
  record([{ sessionId: CX1, title: 'Port the parser', viewColumn: 1, engine: 'codex' }, { sessionId: OC, title: 'Docs', viewColumn: 1 }]);
  activate();
  const mixed = await until(() => notes.find(([w]) => w.startsWith('{')));
  assert.deepStrictEqual(mixed && JSON.parse(mixed[0]), { n: 2, engines: ['codex', ''] }, 'and a tab the record names no agent for is given none');
  close();
});

test('the record keeps the agent of each chat tab, also of a tab whose conversation is not open yet', async () => {
  const { createTabRecord } = require('../../src/host/tab-record');
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'at-dropped-rec-')), 'chat-tabs.json');
  fs.writeFileSync(file, JSON.stringify({ format: 1, at: 1, tabs: [{ sessionId: CX1, title: 'a', viewColumn: 1, engine: 'codex' }, { sessionId: OC, title: 'b', viewColumn: 1, engine: 'Not An Engine!' }] }));
  let tabs = [{ sessionId: CX1, title: 'a', viewColumn: 1, engine: '' }, { sessionId: OC, title: 'b', viewColumn: 1, engine: 'opencode' }];
  const r = createTabRecord({ file, tabs: () => tabs, reopen: async () => {}, onDidChangeTabs: () => ({ dispose() {} }) });
  assert.deepStrictEqual(r.atStart.map((t) => t.engine || ''), ['codex', ''], 'an agent read from the record is kept; one that is not an agent\'s id is not');
  await r.restore();
  const written = JSON.parse(fs.readFileSync(file, 'utf8')).tabs;
  assert.deepStrictEqual(written.map((t) => [t.sessionId, t.engine || '']), [[CX1, 'codex'], [OC, 'opencode']],
    'a tab whose agent this window does not know yet keeps the one recorded; one it knows is written with it');
  tabs = [{ sessionId: CX1, title: 'a', viewColumn: 1, engine: 'claude' }];
  r.flush();
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(file, 'utf8')).tabs.map((t) => t.engine), ['claude'], 'the agent this window knows wins');
  r.dispose();
});

test('a chat tab VS Code brought back that the record saw close is closed again, and the dropped one opens', async (t) => {
  t.after(close);
  /* VS Code restored the window's tabs of its last save, a minute old: GHOST, a temporary conversation's tab closed since
     with no message, and not CX1, opened since. The record lists CX1 and saw GHOST close. */
  const GHOST = '019b2c4e-0000-7000-8000-00000000c0d3';
  fs.mkdirSync(STORE, { recursive: true });
  fs.writeFileSync(path.join(STORE, 'chat-tabs.json'), JSON.stringify({ format: 1, at: Date.now(), tabs: [{ sessionId: CX1, title: 'Port the parser', viewColumn: 1, engine: 'codex', active: true }], closed: [GHOST] }));
  notes.length = 0;
  const opened = [];
  control.state.handlers['vscode.openWith'] = (uri) => { opened.push(uri.path.split('/')[1]); };
  control.state.handlers['_workbench.openWith'] = (uri) => { opened.push(uri.path.split('/')[1]); };
  control.state.closedTabs.length = 0;
  control.setTabs([control.chatTab(GHOST)], 0);
  activate();
  const note = await until(() => notes.find(([w]) => w.startsWith('{')));
  const closedIds = control.state.closedTabs.map((t) => t && t.input && t.input.uri && t.input.uri.path.split('/')[1]);
  assert.ok(closedIds.includes(GHOST), `GHOST's tab is closed again: ${JSON.stringify(closedIds)}`);
  assert.deepStrictEqual([opened, note && JSON.parse(note[0]).n], [[CX1], 1], 'and CX1, which VS Code dropped, opens again');
  close();
});
