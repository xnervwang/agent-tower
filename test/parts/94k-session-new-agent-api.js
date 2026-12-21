// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * newAgent, through which Agent Tower's own chat pages and this window's session list agree on the agent for new
 * conversations: now() is the agent its New bar shows (src/session-list.js newAgent); setDefault() gives the list the
 * agent chosen in the chat pages' settings, which the bar shows until one is picked in it; choose() picks an agent as
 * the bar's menu does; onDidChange() fires when now() may answer differently. Without the views, now() is '' and the
 * others do nothing.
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
    eq([b.api.newAgent.now(), told > before], ['opencode', true], 'a default from the chat pages takes effect at once and fires onDidChange');
    b.api.newAgent.setDefault('nobody');
    eq(b.api.newAgent.now(), 'claude-code', 'a default that is not a registered source leaves the usual order');
    b.api.newAgent.setDefault('opencode');
    b.api.newAgent.choose('codex');
    eq(b.api.newAgent.now(), 'codex', 'a chosen agent wins over the default, as a pick in the New bar does');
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
    /* onDidWantAgents(fn): the chat pages' look for the agents' programs, which the session list asks for as a menu of
       the agents for a new conversation opens; the list waits for what fn returns, a short while at most. */
    const b = boot(root, tmp, {});
    b.vscode.workspace.workspaceFolders = [{ uri: b.vscode.Uri.file(tmp('ws-agents-wanted-api')) }];
    for (const id of ['codex', 'claude-code']) b.api.registerSource(source(b.vscode, id));
    await wait(600);
    let asked = 0, finish = null;
    const can = typeof b.api.newAgent.onDidWantAgents === 'function';
    const sub = can ? b.api.newAgent.onDidWantAgents(() => { asked++; return new Promise((r) => { finish = r; }); }) : null;
    const thrower = can ? b.api.newAgent.onDidWantAgents(() => { throw new Error('no look'); }) : null;
    const view = b.control.state.webviews['agentTower.sessions'];
    let done = false;
    const wanted = Promise.resolve(view && view.receive({ kind: 'agentsWanted' })).then(() => { done = true; });
    await wait(50);
    const early = [asked, done];
    if (finish) finish();
    await wanted;
    eq([early, done], [[1, false], true], 'a menu of the agents opening asks the chat pages to look for the agents\' programs, and the list waits for the look, one that fails too');
    if (sub) sub.dispose();
    if (thrower) thrower.dispose();
    await view.receive({ kind: 'agentsWanted' });
    eq(asked, 1, 'disposed, it is asked no more');
    b.close();
  }
  {
    const b = boot(root, tmp, { views: false });
    b.api.newAgent.setDefault('codex');
    b.api.newAgent.choose('codex');
    eq(b.api.newAgent.now(), '', 'without the views now() is empty, and the chat pages use their settings');
    b.close();
  }
};
