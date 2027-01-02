// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * processesOf(), how Agent Tower's own chat pages learn that their conversation is open in more than one process at
 * once, for the line at the top of the page: the count its row in this window's session list has, as the row's red
 * "N processes" says, a row the list hides included, 0 for one open in a single process or none. It follows the
 * source once the source tells of a change, and sessionHistory.onDidChange fires then.
 */
const { boot } = require('../boot');

module.exports = async ({ eq, tmp, root, wait }) => {
  const at = Date.now() - 3600e3;
  let twice = 2;
  let fire = () => {};
  const source = (vscode) => {
    const ev = new vscode.EventEmitter();
    fire = () => ev.fire();
    const row = (id, o) => ({ sessionId: id, title: id.toUpperCase(), cwd: '/w', running: false, activity: 'stopped', lastActiveAt: at, lastReplyAt: at, ...o });
    return { protocol: 1, id: 'claude-code', label: 'Claude Code', features: ['sessions', 'sessionSeen'], onDidChangeSessions: ev.event,
      listConversations: async () => [], onDidChangeConversations: ev.event,
      /* `a` is open in `twice` processes, `b` in one; `kid`, a subagent the list hides, in three. */
      listSessions: async () => ({ sessions: [row('a', twice > 1 ? { processes: twice } : {}), row('b'),
        row('kid', { kind: 'subagent', parentId: 'a', processes: 3 })], cursor: null }),
      sessionActions: { open: ['tab'], create: [], rename: false, delete: false, own: [] }, runSessionAction: async (a, ids) => ({ results: ids.map((x) => ({ sessionId: x, outcome: 'done' })) }),
      noteSeen: () => {} };
  };

  {
    const b = boot(root, tmp, {});
    b.vscode.workspace.workspaceFolders = [{ uri: b.vscode.Uri.file(tmp('ws-processes-of')) }];
    b.api.registerSource(source(b.vscode));
    await wait(600);
    eq(typeof b.api.processesOf, 'function', 'the chat pages can ask');
    eq([b.api.processesOf('claude-code', 'a'), b.api.processesOf('claude-code', 'b'), b.api.processesOf('claude-code', 'kid')], [2, 0, 3],
      'two for a conversation two processes have open, none for one open in one, and a row the list hides counts too');
    eq([b.api.processesOf('claude-code', 'nowhere'), b.api.processesOf('nobody', 'a'), b.api.processesOf('', 'a'), b.api.processesOf(null, null)], [0, 0, 0, 0],
      'none for a conversation or a source the list has not, or no id');
    let told = 0;
    const sub = b.api.sessionHistory.onDidChange(() => { told += 1; });
    twice = 1;
    fire();
    await wait(600);
    eq([b.api.processesOf('claude-code', 'a'), told > 0], [0, true], 'once the other process has gone and the source says so, none, and the chat pages are told the list changed');
    sub.dispose();
    eq(b.api.features.includes('processesOf'), false, 'it is for the chat pages, not a feature of the protocol');
    b.close();
  }
  {
    const b = boot(root, tmp, { views: false });
    eq(b.api.processesOf('claude-code', 'a'), 0, 'and none without the views');
    b.close();
  }
};
