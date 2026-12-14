// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * unreadOf(), how Agent Tower's own chat pages learn which of a conversation's subagents have a reply nobody has read,
 * for the envelope on their cards in the agent map: the rows of this window's session list whose envelope is on,
 * the rows the list hides (a subagent's, while agentTower.sessions.hideBackground is on) included.
 */
const { boot } = require('../boot');

module.exports = async ({ eq, tmp, root, wait }) => {
  const at = Date.now() - 3600e3;
  const source = (vscode) => {
    const ev = new vscode.EventEmitter();
    const row = (id, o) => ({ sessionId: id, title: id.toUpperCase(), cwd: '/w', running: false, activity: 'stopped', lastActiveAt: at, lastReplyAt: at, ...o });
    return { protocol: 1, id: 'codex', label: 'Codex', features: ['sessions', 'sessionSeen'], onDidChangeSessions: ev.event,
      listConversations: async () => [], onDidChangeConversations: ev.event,
      /* `kid` is a subagent of `a` whose reply came after the list started, so nobody has seen it. */
      listSessions: async () => ({ sessions: [row('a'), row('b'), row('kid', { kind: 'subagent', parentId: 'a', lastReplyAt: Date.now() + 60e3 })], cursor: null }),
      sessionActions: { open: ['tab'], create: [], rename: false, delete: false, own: [] }, runSessionAction: async (a, ids) => ({ results: ids.map((x) => ({ sessionId: x, outcome: 'done' })) }),
      noteSeen: () => {} };
  };

  {
    const b = boot(root, tmp, {});
    b.vscode.workspace.workspaceFolders = [{ uri: b.vscode.Uri.file(tmp('ws-unread-of')) }];
    b.api.registerSource(source(b.vscode));
    await wait(600);
    const listed = (b.api.sessionHistory.snapshot() || { rows: [] }).rows.map((r) => r.title);
    eq([listed.includes('A'), listed.includes('KID')], [true, false], "the list hides the subagent's row");
    eq(b.api.unreadOf('codex', ['a', 'b', 'kid']), ['kid'], 'the subagent whose row the list hides has an unread reply');
    await b.api.markUnread('codex', ['b']);
    /* The list builds its rows again a little after the mark is stored. */
    await wait(300);
    const got = b.api.unreadOf('codex', ['a', 'b', 'kid', 'nowhere', 'b', 7]);
    eq([got, Object.isFrozen(got)], [['b', 'kid'], true], 'one marked unread counts too, each once, in the order asked; ids the list has not are left out');
    eq([b.api.unreadOf('nobody', ['kid']), b.api.unreadOf('codex', []), b.api.unreadOf('', ['kid']), b.api.unreadOf(null, null)], [[], [], [], []],
      'nothing for a source with no rows here, no ids or no source');
    eq(b.api.features.includes('unreadOf'), false, 'it is for the chat pages, not a feature of the protocol');
    b.close();
  }
  {
    const b = boot(root, tmp, { views: false });
    eq(b.api.unreadOf('codex', ['kid']), [], 'and nothing without the views');
    b.close();
  }
};
