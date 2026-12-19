// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * newAgent, the way Agent Tower's own chat pages share one agent of new conversations with this window's session list:
 * now() is the agent its New bar shows (src/session-list.js newAgent); setDefault() hands the list the agent the chat
 * pages' settings pick, which the bar shows while none is picked in it; choose() picks an agent as the bar's menu does;
 * onDidChange() fires when now() may answer differently. Without the views, now() is '' and the others do nothing.
 */
const { boot } = require('../boot');

module.exports = async ({ eq, tmp, root, wait }) => {
  const source = (vscode, id) => {
    const ev = new vscode.EventEmitter();
    return { protocol: 1, id, label: id, features: ['sessions'], onDidChangeSessions: ev.event,
      listConversations: async () => [], onDidChangeConversations: ev.event,
      listSessions: async () => ({ sessions: [], cursor: null }),
      sessionActions: { open: ['tab', 'sidebar'], create: ['tab', 'sidebar'], rename: false, delete: false, own: [] },
      runSessionAction: async (a, ids) => ({ results: ids.map((x) => ({ sessionId: x, outcome: 'done' })) }) };
  };

  {
    const b = boot(root, tmp, {});
    b.vscode.workspace.workspaceFolders = [{ uri: b.vscode.Uri.file(tmp('ws-new-agent')) }];
    let told = 0;
    const sub = b.api.newAgent.onDidChange(() => { told++; });
    for (const id of ['opencode', 'codex', 'claude-code']) b.api.registerSource(source(b.vscode, id));
    await wait(600);
    eq([typeof b.api.newAgent.now, b.api.newAgent.now()], ['function', 'claude-code'], 'with nothing picked and no default, the first agent of the New bar\'s order');
    const before = told;
    b.api.newAgent.setDefault('opencode');
    eq([b.api.newAgent.now(), told > before], ['opencode', true], 'the default the chat pages hand in is the agent at once, and the change is told');
    b.api.newAgent.setDefault('nobody');
    eq(b.api.newAgent.now(), 'claude-code', 'a default no source is registered as leaves the usual order');
    b.api.newAgent.setDefault('opencode');
    b.api.newAgent.choose('codex');
    eq(b.api.newAgent.now(), 'codex', 'an agent chosen is the agent over the default, as one picked in the New bar');
    await wait(400);
    eq(b.context.globalState.get('agentTower.sessions.lastNew'), { where: 'tab', agent: 'codex' }, 'and is saved as the New bar\'s pick, with the half used last');
    const n = told;
    b.api.newAgent.choose('');
    b.api.newAgent.choose('nobody');
    eq([b.api.newAgent.now(), told], ['codex', n], 'choosing no agent, or one not registered, changes nothing');
    eq(b.api.features.includes('newAgent'), false, 'it is for the chat pages, not a feature of the protocol');
    sub.dispose();
    b.close();
  }
  {
    const b = boot(root, tmp, { views: false });
    b.api.newAgent.setDefault('codex');
    b.api.newAgent.choose('codex');
    eq(b.api.newAgent.now(), '', 'without the views there is no New bar: now() is empty, and the chat pages use their settings');
    b.close();
  }
};
