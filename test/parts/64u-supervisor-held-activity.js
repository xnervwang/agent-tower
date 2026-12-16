// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Supervisor panel's dot of a conversation the Agent Tower background process still runs in a window that runs
 * its conversations itself (agentTower.chat.runInBackground off, after a reload). Its tab here waits for that process to
 * let go of it, so its source lists it not running, and the session list's row says what it does there; the window's
 * report (src/unshown-runs.js, src/attention.js) takes the row's account, and the panel draws the dot of background
 * work, of a turn or of a wait, as before the reload. Then src/unshown-runs.js alone: a row only the background process
 * has, with no tab, is reported as one no window shows; a row another place has, or one this window runs, is left as
 * before.
 */
const path = require('path');
const { boot } = require('../boot');

const PLACE = 'the Agent Tower background process';

module.exports = async ({ eq, tmp, root, wait }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const viewModule = require(path.join(root, 'src', 'supervisors', 'view.js'));
  const until = async (fn, n = 250) => { for (let i = 0; i < n && !fn(); i++) await wait(20); return fn(); };
  const X1 = 'Sup0001', BG = 'Held0002', RUN = 'Held0003', ASK = 'Held0004';

  /* ── The panel ── */
  {
    let views = null;
    const ws = tmp('held-sup-ws');
    const b = boot(root, tmp, { config: { 'agentTower.notifications.enabled': false },
      views: (host, o) => { views = require(path.join(root, 'src', 'views.js')).create(host, o); return views; },
      viewOptions: { listWaitMs: 40, refreshMs: 1e9, attentionMs: 20, attentionWarmupMs: 0, attentionBatchMs: 10, debounceMs: 10 } });
    const { vscode, control } = b;
    vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(ws) }];
    const now = Date.now();
    const conv = (sessionId, title, extra = {}) => ({ sessionId, title, cwd: ws, lastActiveAt: now - 5000, running: true, state: 'idle', activity: 'stopped', ...extra });
    /* Its tabs here hold the three, which it does not run: its source lists them stopped and not running, as for a
       restored tab (chat/src/host/engine-source.js listConversations). A Codex conversation, as each agent's goes the same way. */
    const held = (id, title) => conv(id, title, { running: false });
    const place = [{ kind: 'other', label: PLACE, detail: [], running: false, background: true }];
    const row = (sessionId, title, activity, extra = {}) => ({ sessionId, title, cwd: ws, createdAt: now - 7200e3, lastActiveAt: now - 5000, lastUserAt: now - 3600e3,
      activity, elsewhere: place, ...extra });
    b.api.registerSource({ protocol: 1, id: 'codex', label: 'Codex', features: ['supervise', 'messages', 'shows', 'sessions'],
      listConversations: async () => [conv(X1, 'Supervisor'), held(BG, 'Background command'), held(RUN, 'Turn running'), held(ASK, 'Asks')],
      shows: () => true, canDeliver: () => true,
      listSessions: async () => ({ sessions: [{ sessionId: X1, title: 'Supervisor', cwd: ws, createdAt: now - 7200e3, lastActiveAt: now - 5000, activity: 'stopped' },
        row(BG, 'Background command', 'background'), row(RUN, 'Turn running', 'working'),
        row(ASK, 'Asks', 'waiting', { waitingFor: { kind: 'permission', tool: 'Bash' } })], cursor: null }),
      sessionActions: { open: ['tab'], create: [], rename: false, delete: false, own: [] },
      runSessionAction: async (action, ids) => ({ results: ids.map((id) => ({ sessionId: id, outcome: 'done' })) }) });
    const view = { visible: true, badge: undefined,
      webview: { options: {}, html: '', cspSource: 'vscode-resource:', asWebviewUri: (u) => `webview:${u.path}`,
        postMessage: async () => true, onDidReceiveMessage: () => ({ dispose() {} }) },
      onDidChangeVisibility: new fake.EventEmitter().event, onDidDispose: new fake.EventEmitter().event };
    control.state.webviews['agentTower.sessions'].resolveWebviewView(view);
    const listen = b.api.onDidChangeAllConversations(() => {});
    const svc = () => views && views._parts.supervisors().service();
    const activityOf = (id) => { const s = svc(); const c = s && s.sessions().find((x) => x.key === `codex:${id}`); return c ? c.activity : ''; };
    const all = () => [activityOf(BG), activityOf(RUN), activityOf(ASK)];
    await until(() => all().join() === 'background,working,waiting');
    eq(all(), ['background', 'working', 'waiting'],
      "the window's session table has what the background process does with each conversation whose tab here waits for it");
    const m = viewModule.model(svc(), { sourceId: 'codex', sessionId: X1 });
    const dots = Object.fromEntries(m.groups.flatMap((g) => g.rows).map((r) => [r.key, r.dot]));
    eq([dots[`codex:${BG}`], dots[`codex:${RUN}`], dots[`codex:${ASK}`]], ['background', 'working', 'waiting'],
      'and the Supervisor panel draws the dot of background work, of a turn and of a wait for them');
    listen.dispose();
    b.close();
  }

  /* ── src/unshown-runs.js ── */
  {
    const { createUnshown } = require(path.join(root, 'src', 'unshown-runs.js'));
    const u = createUnshown({ now: () => 1000 });
    const bgPlace = [{ kind: 'other', label: PLACE, detail: [], running: false, background: true }];
    const term = [{ kind: 'terminal', label: 'terminal pts/4', detail: [], running: true }];
    const r = (sessionId, activity, extra = {}) => ({ key: `k:${sessionId}`, sourceId: 'claude-code', sessionId, title: sessionId, cwd: '/w', activity, here: false, elsewhere: [], alsoIn: [], ...extra });
    const listed = (sessionId, extra = {}) => ({ sessionId, title: sessionId, cwd: '/w', state: 'idle', activity: 'stopped', unseen: false, running: true, lastActiveAt: 1, ...extra });
    const lists = [{ sourceId: 'claude-code', label: 'Claude Code', conversations: [listed('open-here'), listed('held', { running: false })] }];
    const rows = [
      r('open-here', 'working', { here: true }),
      r('held', 'background', { here: true, alsoIn: bgPlace }),
      r('held-term', 'working', { here: true, alsoIn: term }),
      r('alone', 'background', { elsewhere: bgPlace }),
      r('in-term', 'working', { elsewhere: term }),
    ];
    const out = Object.fromEntries((u.lists(lists, rows)[0].conversations).map((c) => [c.sessionId, [c.activity, c.running]]));
    eq(out, { 'open-here': ['stopped', true], held: ['background', true], alone: ['background', true] },
      'a tab here that does not run its conversation takes the row\'s account, and so does a row only the background process has; one this window runs, and one a terminal has, are left to them');
  }
};
