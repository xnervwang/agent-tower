// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation whose tab was closed during its turn and that its source still lists itself, as the Codex source lists
 * one not open here while Codex counts it running (chat/src/host/codex-listed.js), with the agent's own unread mark,
 * which does not know of the reply (src/unshown-runs.js, src/views.js, src/attention.js). Its session list row, with a
 * reply newer than the one the user saw, is unread: once its turn ends, the window reports it stopped with its reply
 * unread, as for a conversation no source lists, and shown by no window, so it is not announced. Another the source
 * lists the same way, whose reply the user has seen, is not reported unread.
 */
const fs = require('fs');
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
    lastActiveAt: r.lastActiveAt, lastReplyAt: r.lastReplyAt, ...(r.waitingFor ? { waitingFor: r.waitingFor } : {}) }));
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
  /* The window's own report of each, from its attention file. */
  const attention = require(path.join(root, 'src', 'attention.js'));
  const reportOf = (id) => {
    const dir = path.join(b.home, attention.ATTENTION_DIR);
    for (const n of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
      try { const it = JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')).items.find((x) => x.sessionId === id); if (it) return it; } catch (_) { /* being written */ }
    }
    return null;
  };
  let stop = null;
  for (let t = 0; t < 5000 && !(stop && stop.activity === 'stopped'); t += 20) { stop = reportOf('closed'); await wait(20); }
  const seen = reportOf('read');
  eq([stop && [stop.activity, stop.unseen, stop.here === true], !!(seen && seen.unseen)], [['stopped', true, false], false],
    'a conversation whose source lists it with nothing unseen, while its row has a reply nobody read, is reported with its reply unread once its turn ends with the tab closed; one whose reply was seen is not');
  /* Past the stable period, the other conversation waits: by the time that wait is announced, the stop would have been. */
  const due = Date.now() + attention.STABLE_MS + 500;
  while (Date.now() < due) await wait(50);
  rows = rows.map((r) => (r.sessionId === 'read' ? { ...r, activity: 'waiting', waitingFor: { kind: 'permission', tool: 'Bash' }, lastActiveAt: Date.now() } : r));
  changed.fire();
  await until(/Seen reply/);
  eq(said(), ['"Seen reply" is waiting for you to approve Bash.'], 'the stop of one no window shows is not announced, while a wait is');
  b.close();
};
