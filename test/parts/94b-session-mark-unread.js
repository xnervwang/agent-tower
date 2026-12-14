// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * markUnread(), the way Mark as Unread on a tab of Agent Tower's own chat pages reaches the session list: the row menu's
 * Mark as Unread for the rows this window's list has, with the source told as for that menu (noteSeen(ids, false)).
 */
const { boot } = require('../boot');

module.exports = async ({ eq, tmp, root, wait }) => {
  const at = Date.now() - 3600e3;
  const source = (vscode, seen) => {
    const ev = new vscode.EventEmitter();
    return { protocol: 1, id: 'codex', label: 'Codex', features: ['sessions', 'sessionSeen'], onDidChangeSessions: ev.event,
      listConversations: async () => [], onDidChangeConversations: ev.event,
      listSessions: async () => ({ sessions: ['a', 'b'].map((id) => ({ sessionId: id, title: id.toUpperCase(), cwd: '/w', running: false, activity: 'stopped', lastActiveAt: at, lastReplyAt: at })), cursor: null }),
      sessionActions: { open: ['tab'], create: [], rename: false, delete: false, own: [] }, runSessionAction: async (a, ids) => ({ results: ids.map((x) => ({ sessionId: x, outcome: 'done' })) }),
      noteSeen: (ids, s) => seen.push([ids.slice(), s]) };
  };

  {
    const b = boot(root, tmp, {});
    b.vscode.workspace.workspaceFolders = [{ uri: b.vscode.Uri.file(tmp('ws-unread')) }];
    const seen = [];
    b.api.registerSource(source(b.vscode, seen));
    await wait(600);
    seen.length = 0;
    const marked = await b.api.markUnread('codex', ['a', 'nowhere', 'a']);
    eq([marked, Object.isFrozen(marked), seen], [['a'], true, [[['a'], false]]],
      'markUnread() marks the rows the list has, each once, and tells their source as the row menu does');
    eq([await b.api.markUnread('nobody', ['a']), await b.api.markUnread('codex', []), await b.api.markUnread('', ['a']), await b.api.markUnread(null, null)],
      [[], [], [], []], 'nothing for a source with no rows here, no ids or no source');
    eq(b.api.features.includes('markUnread'), false, 'it is for the chat pages, not a feature of the protocol');
    b.close();
  }
  {
    const b = boot(root, tmp, { views: false });
    eq(await b.api.markUnread('codex', ['a']), [], 'and nothing without the views');
    b.close();
  }
};
