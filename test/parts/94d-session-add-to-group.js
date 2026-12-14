// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * addToGroup(), the way Add to Group on Agent Tower's own chat pages reaches the session list: the group picked from this
 * window's list's groups takes the conversation, as the row menu's Add to Group does (src/session-list.js addToGroupFrom).
 */
const { boot } = require('../boot');

module.exports = async ({ eq, tmp, root, wait }) => {
  const at = Date.now() - 3600e3;
  const source = (vscode) => {
    const ev = new vscode.EventEmitter();
    return { protocol: 1, id: 'codex', label: 'Codex', features: ['sessions'], onDidChangeSessions: ev.event,
      listConversations: async () => [], onDidChangeConversations: ev.event,
      listSessions: async () => ({ sessions: ['a'].map((id) => ({ sessionId: id, title: id.toUpperCase(), cwd: '/w', running: false, activity: 'stopped', lastActiveAt: at, lastReplyAt: at })), cursor: null }),
      sessionActions: { open: ['tab'], create: [], rename: false, delete: false, own: [] }, runSessionAction: async (a, ids) => ({ results: ids.map((x) => ({ sessionId: x, outcome: 'done' })) }) };
  };

  {
    const b = boot(root, tmp, {});
    b.vscode.workspace.workspaceFolders = [{ uri: b.vscode.Uri.file(tmp('ws-add-group')) }];
    b.api.registerSource(source(b.vscode));
    await wait(600);
    const offered = [];
    b.vscode.window.showQuickPick = async (items) => { offered.push(items.map((x) => x.label)); return items[items.length - 1]; };
    b.vscode.window.showInputBox = async () => 'Reviews';
    const r = await b.api.addToGroup('codex', 'a');
    eq([r, offered, typeof b.api.addToGroup], ['done', [['$(add) New Group...']], 'function'],
      'addToGroup() offers the groups and New Group..., and the conversation goes into the one made');
    eq([await b.api.addToGroup('nobody', 'a'), await b.api.addToGroup('codex', 'nowhere'), await b.api.addToGroup('', 'a'), await b.api.addToGroup(null, null)],
      ['gone', 'gone', 'gone', 'gone'], 'gone for a source or a conversation the list does not have');
    eq(b.api.features.includes('addToGroup'), false, 'it is for the chat pages, not a feature of the protocol');
    b.close();
  }
  {
    const b = boot(root, tmp, { views: false });
    eq(await b.api.addToGroup('codex', 'a'), 'gone', 'and gone without the views');
    b.close();
  }
};
