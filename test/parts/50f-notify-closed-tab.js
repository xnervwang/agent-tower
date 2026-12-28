// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Notifications of conversations the conversation host runs after their tab was closed (src/unshown-runs.js,
 * src/views.js, src/attention.js). The source lists nothing open here; its session list has one conversation that
 * waits for an approval and one whose turn runs, as the conversation host keeps them with no tab. The focused window
 * says the first waits for the user to approve its tool. The second, once its turn ends, is reported stopped with an
 * unread reply and shown by no window, and is not announced: no notification tells of a stop no window shows. A
 * conversation a terminal has open is left to that place. Then src/attention.js alone: a conversation that
 * waits while the user has it in front, whose tab is then closed, is announced once the hold after the close ends.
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
  let rows = [
    { sessionId: 'asks', title: 'Closed tab waits', activity: 'waiting', waitingFor: { kind: 'permission', tool: 'Bash' }, lastActiveAt: now - 2000 },
    { sessionId: 'turning', title: 'Closed tab turn', activity: 'working', lastActiveAt: now - 3000 },
    { sessionId: 'term', title: 'In a terminal', activity: 'waiting', waitingFor: { kind: 'permission', tool: 'Edit' }, lastActiveAt: now - 3000,
      elsewhere: [{ kind: 'terminal', label: 'terminal pts/4', detail: [], running: true }] },
  ];
  const changed = new vscode.EventEmitter();
  b.api.registerSource({ protocol: 1, id: 'claude-code', label: 'Claude Code', features: ['sessions'], planPath: (id) => path.join(plans, id + '.json'),
    planDir: () => plans, listConversations: async () => [], onDidChangeConversations: changed.event,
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

  await until(/Closed tab waits/);
  eq(said(), ['"Closed tab waits" is waiting for you to approve Bash.'],
    'a conversation the conversation host runs with its tab closed is announced when it waits, and one a terminal has open is not');

  /* The window's own report of a conversation, from its attention file. */
  const at = require(path.join(root, 'src', 'attention.js'));
  const reportOf = (id) => {
    const dir = path.join(b.home, at.ATTENTION_DIR);
    for (const n of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
      try { const it = JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')).items.find((x) => x.sessionId === id); if (it) return it; } catch (_) { /* being written */ }
    }
    return null;
  };
  const stopped = async (id, ms = 5000) => { for (let t = 0; t < ms; t += 20) { const it = reportOf(id); if (it && it.activity === 'stopped') return it; await wait(20); } return null; };
  rows = rows.map((r) => (r.sessionId === 'turning' ? { ...r, activity: 'stopped', lastReplyAt: Date.now(), lastActiveAt: Date.now() }
    : r.sessionId === 'asks' ? { ...r, activity: 'working', lastActiveAt: Date.now() } : r));
  changed.fire();
  const stop = await stopped('turning');
  eq(stop && [stop.unseen, stop.here === true], [true, false], 'one whose turn ends while its tab is closed is reported with its reply unread, shown by no window');
  /* Past the stable period after which a stop would be announced, the other conversation waits again: by the time that
     wait is announced, the stop would have been too. */
  const due = Date.now() + at.STABLE_MS + 500;
  while (Date.now() < due) await wait(50);
  rows = rows.map((r) => (r.sessionId === 'asks' ? { ...r, activity: 'waiting', waitingFor: { kind: 'permission', tool: 'Edit' }, lastActiveAt: Date.now() } : r));
  changed.fire();
  await until(/approve Edit/);
  eq(said(), ['"Closed tab waits" is waiting for you to approve Bash.', '"Closed tab waits" is waiting for you to approve Edit.'],
    'and it is not announced as finished, while a new wait of a conversation with no tab is');
  b.close();

  /* attention.js alone: the user has a waiting conversation in front, then closes its tab. */
  let clock = 9000000;
  const here = new Set(['w']);
  const shown = [];
  const att = at.createAttention({ dir: tmp('att'), windowId: 'a-00000000', now: () => clock, focused: () => true,
    lookedAt: (it) => here.has(it.sessionId), shownHere: (it) => here.has(it.sessionId), settings: () => ({ enabled: true, finished: true, waiting: true }),
    warmupMs: 0, batchMs: 10, show: (text) => shown.push(text) });
  const lists = () => [{ sourceId: 'claude-code', label: 'Claude Code', askedAt: 0, conversations: [{ sessionId: 'w', title: 'Front wait', cwd: '/w',
    state: 'prompt', activity: 'waiting', running: true, waitingFor: { kind: 'permission', tool: 'Bash' } }] }];
  const settle = () => new Promise((r) => setTimeout(r, 30));
  att.publish(lists()); att.refresh(); await settle(); att.refresh();
  const inFront = shown.length;
  here.delete('w');
  clock += 1000; att.publish(lists()); att.refresh(); await settle(); att.refresh();
  const held = shown.length;
  clock += at.HOLD_MS; att.publish(lists()); att.refresh(); await settle(); att.refresh();
  eq([inFront, held, shown], [0, 0, ['"Front wait" is waiting for you to approve Bash.']],
    'a wait the user had in front is announced once its tab is closed and the hold after the close ends, not before');
  att.dispose();
};
