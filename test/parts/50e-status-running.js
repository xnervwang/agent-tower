// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The number the Conversations entry in the status bar shows when no conversation needs the user (src/views.js): the
 * conversations that run, each once, those whose tab is closed among them. A source with a session list here: one
 * conversation open in a tab and idle, one whose tab is closed while it runs background work and one whose tab is closed
 * while a turn runs, as the conversation host keeps them, one stopped with no tab, and a temporary one open in a tab. The
 * entry counts the first three, as the session list's rows have them, and one fewer once a closed tab's conversation
 * stops; the temporary one counts toward no total.
 */
const path = require('path');
const { boot } = require('../boot');

module.exports = async ({ eq, tmp, root, wait }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const ws = tmp('ws'), plans = tmp('plans');
  let views = null;
  const b = boot(root, tmp, { viewOptions: { listWaitMs: 40, slowMs: 300, refreshMs: 1e9, openWaitMs: 100, attentionMs: 20,
    attentionWarmupMs: 0, attentionBatchMs: 10, debounceMs: 10 }, views: (h, o) => (views = require(path.join(root, 'src', 'views.js')).create(h, o)) });
  const { vscode, control } = b;
  vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(ws) }];
  const now = Date.now();
  const base = { cwd: ws, lastUserAt: now - 3600e3, createdAt: now - 7200e3 };
  /* What the source lists: the conversations open in a tab here (listConversations) and its session list's rows. */
  /* A temporary conversation open in a tab as well, which counts toward no total (docs/temporary-conversations.md). */
  const scratch = { sessionId: 'scratch', title: 'Scratch', lastUserAt: 0, createdAt: now };
  let open = [{ sessionId: 'shown', title: 'Open and idle', state: 'idle', activity: 'stopped', running: true, lastActiveAt: now - 1000 },
    { ...scratch, state: 'idle', activity: 'stopped', running: true, lastActiveAt: now - 500 }];
  let rows = [
    { ...scratch, activity: 'stopped', lastActiveAt: now - 500 },
    { sessionId: 'shown', title: 'Open and idle', activity: 'stopped', lastActiveAt: now - 1000 },
    { sessionId: 'tabless', title: 'Tab closed, background work', activity: 'background', lastActiveAt: now - 2000 },
    { sessionId: 'turning', title: 'Tab closed, turn running', activity: 'working', lastActiveAt: now - 3000 },
    { sessionId: 'done', title: 'Stopped, no tab', activity: 'stopped', lastActiveAt: now - 4000 },
  ];
  const changed = new vscode.EventEmitter();
  b.api.registerSource({ protocol: 1, id: 'codex', label: 'Codex', features: ['sessions', 'temporary'], planPath: (id) => path.join(plans, id + '.json'), planDir: () => plans,
    listConversations: async () => open.map((c) => Object.assign({}, base, c)), onDidChangeConversations: changed.event,
    listSessions: async () => ({ sessions: rows.map((c) => Object.assign({}, base, c)), cursor: null }), onDidChangeSessions: changed.event,
    sessionForTab: (tab) => (tab && tab.input && tab.input.source === 'codex' ? tab.input.sid : null),
    sessionActions: { open: ['tab'], create: ['tab'], temporary: ['tab'], rename: false, delete: true, own: [] },
    runSessionAction: async (action, ids) => ({ results: ids.map((id) => ({ sessionId: id, outcome: 'done' })) }) });
  control.setTabs([{ label: 'Scratch', input: { source: 'codex', sid: 'scratch' } }], 0);
  eq(views.sessionList.addTemporary('codex', 'scratch'), { ok: true, reason: '' }, 'the source registers the new conversation it started as temporary');

  /* The session list's webview view, as VS Code would hand it to the provider. */
  const view = { visible: true, badge: undefined,
    webview: { options: {}, html: '', cspSource: 'vscode-resource:', asWebviewUri: (u) => `webview:${u.path}`,
      postMessage: async () => true, onDidReceiveMessage: () => ({ dispose() {} }) },
    onDidChangeVisibility: new fake.EventEmitter().event, onDidDispose: new fake.EventEmitter().event };
  control.state.webviews['agentTower.sessions'].resolveWebviewView(view);

  const entry = () => control.state.status.find((i) => i.id === 'agentTower.conversations');
  const text = async (want) => {
    for (let t = 0; t < 5000 && !(entry() && entry().text === `$(comment-discussion) ${want}`); t += 20) await wait(20);
    return entry() && entry().text;
  };

  eq([await text('Conversations 3'), views.sessionList.model().counts.running], ['$(comment-discussion) Conversations 3', 2],
    'the entry counts the one open in a tab and the two that run with their tabs closed, as the session list has them running');
  changed.fire();
  await wait(300);
  eq([entry().text, views.sessionList.isTemporary('codex', 'scratch'), /3 conversations running/.test(entry().tooltip.value)],
    ['$(comment-discussion) Conversations 3', true, true],
    'the temporary conversation open in its tab counts in neither the number nor its hover, though the Conversations view has it running');

  rows = rows.map((r) => (r.sessionId === 'tabless' ? { ...r, activity: 'stopped' } : r));
  changed.fire();
  eq(await text('Conversations 2'), '$(comment-discussion) Conversations 2', 'once one of them stops, it is no longer counted');

  open = [];
  rows = rows.map((r) => (r.sessionId === 'turning' ? { ...r, activity: 'stopped' } : r));
  changed.fire();
  eq(await text('Conversations 0'), '$(comment-discussion) Conversations 0', 'with no tab open and nothing running, none');
};
