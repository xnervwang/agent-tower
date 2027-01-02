// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Conversations view's title bar ends with the two buttons of the Claude Code panel's Sessions view, New Session
 * and New Group, with its icons and words. New Session starts a conversation as the New bar's half in the button
 * colour would; New Group is no longer in the view's "..." menu. Its filter of the agents shown is a robot head, so that
 * it does not look like the status filter's funnel under the New bar.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const cmd = (id) => pkg.contributes.commands.find((c) => c.command === id) || {};
  const titleBar = (pkg.contributes.menus['view/title'] || []).filter((m) => m.when === 'view == agentTower.sessions');
  const order = (g) => { const i = String(g).lastIndexOf('@'); return i > 0 ? Number(g.slice(i + 1)) || 0 : 0; };
  const shown = titleBar.filter((m) => /^navigation(@|$)/.test(m.group)).sort((a, b) => order(a.group) - order(b.group)).map((m) => m.command);
  eq(shown, ['agentTower.searchSessions', 'agentTower.filterSessions', 'agentTower.newSession', 'agentTower.newSessionGroup', 'agentTower.openDependencyGraph',
    'agentTower.openGlobalConversations'],
  'the title bar shows search and the agents\' filter, then New Session and New Group, as the Sessions view has them, and the dependency graph and Global Conversations at its end');
  eq(titleBar.filter((m) => !/^navigation(@|$)/.test(m.group)).map((m) => m.command), ['agentTower.reopenClosedConversation', 'agentTower.findConversation'],
    'the "..." menu keeps Reopen Closed Conversation and Find Conversation, without New Group');
  eq([cmd('agentTower.newSession').title, cmd('agentTower.newSession').category, cmd('agentTower.newSession').icon, cmd('agentTower.newSession').enablement],
    ['New Session', 'Agent Tower', '$(add)', 'isWorkspaceTrusted'], 'New Session: the Sessions view\'s words and plus icon, disabled in Restricted Mode');
  eq([cmd('agentTower.newSessionGroup').title, cmd('agentTower.newSessionGroup').category, cmd('agentTower.newSessionGroup').icon, cmd('agentTower.newSessionGroup').enablement],
    ['New Group', 'Agent Tower', '$(new-folder)', 'isWorkspaceTrusted'], 'New Group: the Sessions view\'s words and folder icon; the Command Palette still lists it as Agent Tower: New Group');
  eq((pkg.contributes.menus.commandPalette || []).filter((m) => m.command === 'agentTower.newSession').map((m) => m.when), ['false'],
    'New Session is left out of the Command Palette, as the Sessions view\'s is, beside the New Conversation commands there');
  const hostSrc = fs.readFileSync(path.join(root, 'src', 'host.js'), 'utf8');
  const commandList = hostSrc.slice(hostSrc.indexOf('const COMMANDS = ['), hostSrc.indexOf('];', hostSrc.indexOf('const COMMANDS = [')));
  eq(/'newSessionGroup', 'newSession',/.test(commandList), true, 'agentTower.newSession is registered with the others');

  const page = fs.readFileSync(path.join(root, 'src', 'page', 'session-list-page.js'), 'utf8');
  /* The title bar's filter of the agents shown has an icon of its own, VS Code's robot head, not the funnel that the
     status filter under the New bar draws (the page's ICONS.filter, as Claude Code's Sessions view has it), so the two
     filters are told apart. */
  eq([cmd('agentTower.filterSessions').icon, /\n\s+filter: \['M2\.5 3h11L9\.5 8v4\.5l-3 1V8z'\],\n/.test(page)], ['$(hubot)', true],
    'the agents\' filter in the title bar is a robot head, and the status filter under the New bar keeps its funnel');
  eq(/else if \(msg\.type === 'newSession'\) \{ if \(!model\) send\(\{ kind: 'newSessionMissed' \}\); else startNew\(\[newTab, newSide\]\.find\(\(b\) => b\.classList\.contains\('sl-primary'\)\) \|\| \[newTab, newSide\]\.find\(\(b\) => !b\.disabled\)\); \}/.test(page), true,
    'the page starts New Session from the New bar\'s half in the button colour, or the other half when that one is disabled; with no model yet it tells the host, which starts it');
  eq(/if \(half && !half\.disabled\) \{ if \(!\(e\.detail > 1\)\) startNew\(half\); return; \}/.test(page), true,
    'a click on either half starts the same way, and the second click of a double click starts nothing more');
  eq(/function startNew\(half\) \{\n\s+if \(!model \|\| !half \|\| half\.disabled \|\| starting\) return;\n\s+starting = \+\+startSeq;\n\s+send\(\{ kind: 'create', id: starting, sourceId: model\.newSource, where: half\.dataset\.where, temporary: tempOn \}\);\n\s+setTempOn\(false\);\n\s+drawTop\(\);\n\s+\}/.test(page), true,
    'in the agent the bar shows, temporary while the hourglass is on (which then turns off), numbered, and not while the previous one is still starting');
  eq(/else if \(msg\.type === 'created'\) \{ if \(msg\.id === starting\) starting = 0; \}/.test(page), true,
    'the bar starts conversations again once the host answers that the one it asked for has started');

  /* ── The command ── */
  {
    const fake = require(path.join(root, 'test', 'fake-vscode.js'));
    const H = require(path.join(root, 'src', 'session-list-host.js'));
    const { vscode, control } = fake.create();
    vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(tmp('ws')) }];
    const entries = [];
    const registry = { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source || null };
    const context = { workspaceState: fake.memento(), globalState: fake.memento(), extensionUri: vscode.Uri.file('/ext') };
    const calls = [];
    const src = { protocol: 1, id: 'codex', label: 'Codex', features: ['sessions'], onDidChangeSessions: new fake.EventEmitter().event,
      listSessions: async () => ({ sessions: [], cursor: null }), sessionActions: { open: ['tab', 'sidebar'], create: ['tab', 'sidebar'], rename: false, delete: false, own: [] },
      runSessionAction: async (action, ids, args) => { calls.push([action, ids, args]); return { results: [{ sessionId: 'new-1', outcome: 'done' }] }; } };
    entries.push({ id: 'codex', source: src });
    const shared = tmp('shared');
    const s = H.startSessionList({ vscode, context, registry, say: () => {}, trusted: () => true, shared: (n) => path.join(shared, n),
      planOf: () => ({ plan: null }), openElsewhere: async () => 'nowhere' }, { tickMs: 3600e3 });
    await s.list.refresh();
    await context.globalState.update('agentTower.sessions.lastNew', { where: 'sidebar' });
    await s.commands.newSession();
    eq([calls.pop(), control.state.commands.some((c) => c[0] === 'agentTower.sessions.focus')], [['create', [], { where: 'sidebar' }], true],
      'with the view not drawn, New Session shows it and starts a conversation in the agent and place the New bar would use');
    /* With the view drawn, the page starts it, so that the hourglass and a disabled half count. */
    const view = control.state.webviews['agentTower.sessions'];
    const sent = [];
    let fromPage = null;
    view.resolveWebviewView({ visible: true, badge: undefined,
      webview: { options: {}, html: '', cspSource: 'vscode-resource:', asWebviewUri: (u) => `webview:${u.path}`,
        postMessage: async (m) => { sent.push(m); return true; }, onDidReceiveMessage: (fn) => { fromPage = fn; return { dispose() {} }; } },
      onDidChangeVisibility: () => ({ dispose() {} }), onDidDispose: () => ({ dispose() {} }) });
    await wait(0);
    sent.length = 0;
    const made = calls.length;
    await s.commands.newSession();
    eq([sent.filter((m) => m.type === 'newSession').length, calls.length - made, calls[calls.length - 1]], [0, 1, ['create', [], { where: 'sidebar' }]],
      'with the view on screen but its page not ready yet, New Session starts the conversation itself rather than ask a page that would drop it');
    fromPage({ kind: 'ready' });
    await wait(0);
    eq(sent.some((m) => m.type === 'model'), true, 'once the page is ready it is sent the model');
    sent.length = 0;
    await s.commands.newSession();
    eq([sent.map((m) => m.type), calls.length - made], [['newSession'], 1], 'then New Session asks the page, which starts it as a click on the bar does');
    fromPage({ kind: 'newSessionMissed' });
    await wait(50);
    eq([calls.length - made, calls[calls.length - 1]], [2, ['create', [], { where: 'sidebar' }]],
      'when the page answers that it has no model yet, the host starts the conversation, with the agent and place the bar would use');
    s.dispose();
  }
};
