// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Agent Tower: Next Conversation and Previous Conversation through the session list in a window (src/session-list-host.js),
 * with two made-up sources: they step from the conversation in front as the sources say it is now, the conversation a
 * sidebar shows once it was brought forward after the chat tab, of whichever source, and pass over the conversations
 * with no message yet (`blank`, or of kind 'empty') unless one of them is the one in front, as the Claude Code panel lists
 * a new session's page only on the page that shows it.
 */
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const H = require(path.join(root, 'src', 'session-list-host.js'));
  const { vscode, control } = fake.create();
  const folder = tmp('ws');
  vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(folder) }];
  control.state.config['agentTower.sessions.hideBackground'] = false;
  const now = Date.now(), HOUR = 3600e3;
  const conv = (id, ago, o = {}) => Object.assign({ sessionId: id, title: id, cwd: folder, running: true, activity: 'idle', createdAt: now - 10 * HOUR,
    lastActiveAt: now - ago * HOUR, lastReplyAt: now - ago * HOUR, lastUserAt: now - ago * HOUR }, o);
  /* What each source says is in front: its sidebar's conversation once the sidebar is in front, else its tab's. */
  const front = { claude: '', opencode: '' };
  const source = (id, sessions, sidebar) => {
    const ev = new fake.EventEmitter();
    return { protocol: 1, id, label: id, features: ['sessions', 'shows', 'shownIn'], onDidChangeSessions: ev.event, changed: () => ev.fire(),
      listSessions: async () => ({ sessions, cursor: null }),
      sessionActions: { open: ['tab', 'sidebar'], create: [], rename: false, delete: false, own: [] }, runSessionAction: async () => ({ results: [] }),
      sessionForTab: (t) => (t && t.input && t.input.source === id ? t.input.sid : null),
      shows: (x) => sidebar.has(x), shownIn: (x) => (sidebar.has(x) ? 'sidebar' : 'tab'),
      isFocused: (x) => front[id === 'claude-code' ? 'claude' : 'opencode'] === x };
  };
  /* Ungrouped, newest first: the sidebar's new conversation N with no message, X in the tab, S in OpenCode's sidebar, an
     OpenCode one E with no message, Y. */
  const claude = source('claude-code', [conv('N', 0.5, { blank: true, lastUserAt: 0, lastReplyAt: 0 }), conv('X', 1), conv('Y', 4)], new Set(['N']));
  const opencode = source('opencode', [conv('S', 2), conv('E', 3, { kind: 'empty', lastUserAt: 0, lastReplyAt: 0 })], new Set(['S']));
  const entries = [{ id: 'claude-code', source: claude }, { id: 'opencode', source: opencode }];
  const registry = { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source || null };
  const context = { workspaceState: fake.memento(), globalState: fake.memento(), extensionUri: vscode.Uri.file('/ext') };
  const s = H.startSessionList({ vscode, context, registry, say: () => {}, trusted: () => true, shared: (n) => path.join(tmp('shared'), n),
    planOf: () => ({ plan: null }), openElsewhere: async () => 'nowhere' }, { tickMs: 3600e3 });
  const opened = [];
  s.list.open = async (k) => { opened.push(JSON.parse(k)[1]); return 'done'; };
  const key = (src, id) => JSON.stringify([src, id]);
  const step = async (dir) => { opened.length = 0; await (dir > 0 ? s.commands.nextConversation() : s.commands.previousConversation()); return opened[0] || ''; };

  control.setTabs([{ label: 'X', input: { source: 'claude-code', sid: 'X' } }], 0);
  front.claude = 'X';
  await s.list.refresh();
  eq(s.list.model().sections.find((x) => x.key === 'ungrouped').rows.map((r) => r.id), ['N', 'X', 'S', 'E', 'Y'], 'the rows, newest first');
  eq([s.list.model().front, await step(1), await step(-1)], [key('claude-code', 'X'), 'S', 'Y'],
    'from the tab in front: next is the OpenCode sidebar\'s, and previous passes over the sidebar\'s new conversation with no message to come round to the last');

  /* OpenCode's sidebar brought forward after the Claude Code tab, which is still the active tab. */
  front.claude = '';
  front.opencode = 'S';
  eq(await step(1), 'Y', 'with no refresh since, next steps from the conversation the sidebar of another source brought forward, passing over the one with no message');
  await s.list.refresh();
  eq(s.list.model().front, key('opencode', 'S'), 'the list marks it in front once it has looked again, though the active tab is another source\'s');
  eq(s.list.frontNow(), key('opencode', 'S'), 'as the look taken now says');
  eq(await step(-1), 'X', 'previous from it is the tab');

  /* The sidebar's new conversation in front: it is where the step starts, though the others pass over it. */
  front.opencode = '';
  front.claude = 'N';
  eq([await step(1), await step(-1)], ['X', 'Y'], 'from the new conversation in front, next is the row after it and previous comes round to the last');

  /* Back on the tab: the list steps from it again. */
  front.claude = 'X';
  eq(await step(1), 'S', 'the tab coming forward again puts the step back on it');
  s.dispose();
};
