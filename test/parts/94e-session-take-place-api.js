// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * takePlace(), the way a rewind on Agent Tower's own chat pages that goes on in a copy reaches the session list: this
 * window's list gives the copy the original's place (src/session-list.js takePlaceFor), as the chat pages' other calls
 * into the list (markUnread, addToGroup) go.
 */
const { boot } = require('../boot');

module.exports = async ({ eq, tmp, root, wait }) => {
  const at = Date.now() - 3600e3;
  const source = (vscode) => {
    const ev = new vscode.EventEmitter();
    return { protocol: 1, id: 'codex', label: 'Codex', features: ['sessions'], onDidChangeSessions: ev.event,
      listConversations: async () => [], onDidChangeConversations: ev.event,
      listSessions: async () => ({ sessions: ['a', 'b'].map((id) => ({ sessionId: id, title: id.toUpperCase(), cwd: '/w', running: false, activity: 'stopped', lastActiveAt: at, lastReplyAt: at })), cursor: null }),
      sessionActions: { open: ['tab'], create: [], rename: false, delete: false, own: [] }, runSessionAction: async (a, ids) => ({ results: ids.map((x) => ({ sessionId: x, outcome: 'done' })) }) };
  };

  {
    const b = boot(root, tmp, {});
    b.vscode.workspace.workspaceFolders = [{ uri: b.vscode.Uri.file(tmp('ws-take-place')) }];
    b.api.registerSource(source(b.vscode));
    await wait(600);
    eq([typeof b.api.takePlace, await b.api.takePlace({ sourceId: 'codex', fromId: 'a', toId: 'b' })], ['function', true],
      'takePlace() hands the copy the original\'s place in this window\'s list');
    eq([await b.api.takePlace({ sourceId: 'codex', fromId: 'a', toId: 'a' }), await b.api.takePlace({ sourceId: '', fromId: 'a', toId: 'b' }),
      await b.api.takePlace({ sourceId: 'codex', fromId: 'a' }), await b.api.takePlace(null)], [false, false, false, false],
    'nothing for its own place, or without a source or either conversation');
    eq(b.api.features.includes('takePlace'), false, 'it is for the chat pages, not a feature of the protocol');
    b.close();
  }
  {
    const b = boot(root, tmp, { views: false });
    eq(await b.api.takePlace({ sourceId: 'codex', fromId: 'a', toId: 'b' }), false, 'and nothing without the views');
    b.close();
  }
};
