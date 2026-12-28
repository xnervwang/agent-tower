// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Open session to fix in the Account and usage dialog the Conversations list draws in place: it opens the Account and
 * usage of the conversation whose figures the dialog shows, the link the dialog was opened by, kept by the host with
 * the dialog's number (src/session-list-view.js accountLink, src/session-list.js accountOpen). The list's links may
 * change while the dialog is open, a conversation's tab closing (leaving Log out alone) or another coming to the front;
 * the button runs neither. Sessions and accounts are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..');
const fake = require(path.join(ROOT, 'test', 'fake-vscode.js'));
const H = require(path.join(ROOT, 'src', 'session-list-host.js'));
const V = require(path.join(ROOT, 'src', 'session-list-view.js'));

const DETAILS = 'agentTower.chat.openClaudeAccountUsage';
const LOG_OUT = 'agentTower.chat.logOutOfClaude';
const details = (sessionId) => ({ label: 'View details', command: DETAILS, arguments: [{ sessionId }] });
const logOut = { label: 'Log out', command: LOG_OUT, arguments: [{}] };

/* The list and its view, the Claude Code source's links those `links` holds when the list reads them. */
async function setup(run) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'list-usage-open-'));
  const { vscode } = fake.create();
  vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(path.join(tmp, 'ws')) }];
  const state = { links: [details('s1'), logOut] };
  const changed = new fake.EventEmitter();
  const entries = [{ id: 'claude-code', source: { protocol: 1, id: 'claude-code', label: 'Claude Code', features: ['sessions', 'accountInfo'],
    onDidChangeSessions: new fake.EventEmitter().event, onDidChangeAccountInfo: changed.event, listSessions: async () => ({ sessions: [], cursor: null }),
    sessionActions: { open: ['tab'], create: ['tab'], rename: false, delete: false, own: [] }, accountInfo: () => ({ rows: [], links: state.links.slice() }) } }];
  const registry = { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source || null };
  const context = { workspaceState: fake.memento(), globalState: fake.memento(), extensionUri: vscode.Uri.file('/ext') };
  const ran = [];
  const answer = { opens: true };
  vscode.commands.registerCommand(DETAILS, (a) => { ran.push([DETAILS, a && a.sessionId]); return answer.opens; });
  vscode.commands.registerCommand(LOG_OUT, () => { ran.push([LOG_OUT]); return true; });
  vscode.commands.registerCommand('agentTower.chat.claudeAccountUsageView', (a) => ({ view: { rows: [], sessionId: a && a.sessionId } }));
  const said = [];
  vscode.window.showInformationMessage = (text) => { said.push(text); return Promise.resolve(undefined); };
  const s = H.startSessionList({ vscode, context, registry, say: () => {}, trusted: () => true, shared: (n) => path.join(tmp, n), planOf: () => ({ plan: null }), openElsewhere: async () => 'nowhere' }, { tickMs: 3600e3 });
  const told = [];
  let hear = null;
  const v = new V.SessionListView(vscode, { list: s.list, extensionUri: vscode.Uri.file('/ext') });
  v.resolveWebviewView({ visible: true, webview: { options: {}, html: '', cspSource: 'vscode-resource:', asWebviewUri: (u) => `webview:${u.path}`,
    postMessage: async (m) => { told.push(m); return true; }, onDidReceiveMessage: (fn) => { hear = fn; return { dispose() {} }; } },
  onDidChangeVisibility: new fake.EventEmitter().event, onDidDispose: new fake.EventEmitter().event });
  const relink = async (links) => { state.links = links; changed.fire(); await s.list.refresh(); };
  try {
    await s.list.refresh();
    /* The view posts to the page a moment after it hears from it. */
    const heard = async (m) => { const r = await hear(m); await new Promise((ok) => setTimeout(ok, 30)); return r; };
    await run({ hear: heard, told, ran, said, answer, relink, dialogs: () => told.filter((m) => m && m.type === 'usageDialog' && m.view) });
  } finally {
    if (typeof v.dispose === 'function') v.dispose();
    s.dispose();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
/* The page's word for Open session to fix in the dialog of View details `seq`, with the link it was opened by. */
const press = (seq) => ({ kind: 'accountOpen', seq, sourceId: 'claude-code', i: 0 });

test('Open session to fix opens the conversation the dialog was opened for, though its tab closed and Log out is the list\'s only link', async () => {
  await setup(async ({ hear, ran, dialogs, relink }) => {
    await hear({ kind: 'accountLink', sourceId: 'claude-code', i: 0 });
    const seq = dialogs().pop().seq;
    assert.ok(Number.isInteger(seq) && seq > 0, 'the dialog is drawn in place with its number');
    await relink([logOut]);
    await hear(press(seq));
    assert.deepEqual(ran, [[DETAILS, 's1']], 'Account and usage of that conversation, not Log out');
  });
});

test('Open session to fix opens the conversation the dialog was opened for, though another one came to the front', async () => {
  await setup(async ({ hear, ran, dialogs, relink }) => {
    await hear({ kind: 'accountLink', sourceId: 'claude-code', i: 0 });
    const seq = dialogs().pop().seq;
    await relink([details('s2'), logOut]);
    await hear(press(seq));
    assert.deepEqual(ran, [[DETAILS, 's1']], 'not the conversation now in front');
  });
});

test('Open session to fix runs nothing for a dialog that is not the last opened, or with no dialog opened', async () => {
  await setup(async ({ hear, ran, dialogs }) => {
    await hear(press(1));
    assert.deepEqual(ran, [], 'no dialog was opened');
    await hear({ kind: 'accountLink', sourceId: 'claude-code', i: 0 });
    const first = dialogs().pop().seq;
    await hear({ kind: 'accountLink', sourceId: 'claude-code', i: 0 });
    const second = dialogs().pop().seq;
    assert.ok(second > first);
    await hear(press(first));
    assert.deepEqual(ran, [], 'a dialog opened before the last');
    await hear(press(second));
    assert.deepEqual(ran, [[DETAILS, 's1']]);
  });
});

test('Open session to fix says so when the conversation cannot be opened', async () => {
  await setup(async ({ hear, ran, said, answer, dialogs }) => {
    await hear({ kind: 'accountLink', sourceId: 'claude-code', i: 0 });
    const seq = dialogs().pop().seq;
    answer.opens = false;
    await hear(press(seq));
    assert.deepEqual(ran, [[DETAILS, 's1']]);
    assert.equal(said.length, 1, 'one line');
    assert.match(said[0], /could not be opened/);
  });
});
