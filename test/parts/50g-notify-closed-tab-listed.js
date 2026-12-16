// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation whose tab was closed during its turn and that its source still lists itself, as the Codex source lists
 * one not open here while Codex counts it running (chat/src/host/codex-listed.js), with the agent's own unread mark,
 * which does not know of the reply (src/unshown-runs.js, src/views.js, src/attention.js). Its session list row, with a
 * reply newer than the one the user saw, is unread: once its turn ends, the focused window says it finished, as for a
 * conversation no source lists. Another the source lists the same way, whose reply the user has seen, gets no
 * notification.
 */
const path = require('path');
const { boot } = require('../boot');

module.exports = async ({ eq, tmp, root, wait }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const ws = tmp('ws'), plans = tmp('plans');
  const b = boot(root, tmp, { viewOptions: { listWaitMs: 40, slowMs: 300, refreshMs: 1e9, openWaitMs: 100, attentionMs: 20,
    attentionWarmupMs: 0, attentionBatchMs: 10, debounceMs: 10 } });
  const { vscode, control } = b;
  vscode.window.state = { focused: true };
  vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(ws) }];
  const now = Date.now();
  const base = { cwd: ws, lastUserAt: now - 3600e3, createdAt: now - 7200e3 };
  /* `read` has a reply from before the list started, which counts as seen; `closed` runs a turn. */
  let rows = [
    { sessionId: 'closed', title: 'Closed tab reply', activity: 'working', lastActiveAt: now - 3000, lastReplyAt: now - 7200e3 + 1000 },
    { sessionId: 'read', title: 'Seen reply', activity: 'stopped', lastActiveAt: now - 7000e3, lastReplyAt: now - 7000e3 },
  ];
  /* What the source says of them itself: running, as Codex counts a conversation active lately, and nothing unseen. */
  const listed = () => rows.map((r) => ({ sessionId: r.sessionId, title: r.title, cwd: ws, state: 'idle', activity: r.activity, unseen: false, running: true,
    lastActiveAt: r.lastActiveAt, lastReplyAt: r.lastReplyAt }));
  const changed = new vscode.EventEmitter();
  b.api.registerSource({ protocol: 1, id: 'codex', label: 'Codex', features: ['sessions'], planPath: (id) => path.join(plans, id + '.json'),
    planDir: () => plans, listConversations: async () => listed(), onDidChangeConversations: changed.event,
    listSessions: async () => ({ sessions: rows.map((c) => Object.assign({}, base, c)), cursor: null }), onDidChangeSessions: changed.event,
    sessionActions: { open: ['tab'], create: [], rename: false, delete: false, own: [] },
    runSessionAction: async (action, ids) => ({ results: ids.map((id) => ({ sessionId: id, outcome: 'done' })) }) });
  const view = { visible: true, badge: undefined,
    webview: { options: {}, html: '', cspSource: 'vscode-resource:', asWebviewUri: (u) => `webview:${u.path}`,
      postMessage: async () => true, onDidReceiveMessage: () => ({ dispose() {} }) },
    onDidChangeVisibility: new fake.EventEmitter().event, onDidDispose: new fake.EventEmitter().event };
  control.state.webviews['agentTower.sessions'].resolveWebviewView(view);
  const said = () => control.state.said.map((m) => m.message).filter((m) => /waiting|finished/.test(m));
  const until = async (re, ms = 5000) => { for (let t = 0; t < ms && !said().some((m) => re.test(m)); t += 20) await wait(20); return said(); };

  /* The list reads the turn running, then its end. */
  await wait(600);
  changed.fire();
  await wait(600);
  const at = Date.now();
  rows = rows.map((r) => (r.sessionId === 'closed' ? { ...r, activity: 'stopped', lastReplyAt: at, lastActiveAt: at } : { ...r, lastActiveAt: at }));
  changed.fire();
  await until(/finished/, 12000);
  eq(said().filter((m) => /finished/.test(m)), ['"Closed tab reply" finished.'],
    'a conversation whose source lists it with nothing unseen, while its row has a reply nobody read, is announced as finished once its turn ends with the tab closed; one whose reply was seen is not');
  b.close();
};
