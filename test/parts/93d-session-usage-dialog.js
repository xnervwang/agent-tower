// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * View details in Claude Code's part of Account & usage opens the Account and usage dialog over the session list, as
 * Claude Code's Sessions view opens it beside the list, rather than in the conversation's chat page
 * (src/session-list.js accountLink, src/session-list-view.js, src/page/session-list-page.js).
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const H = require(path.join(root, 'src', 'session-list-host.js'));
  const DETAILS = 'agentTower.chat.openClaudeAccountUsage', VIEW = 'agentTower.chat.claudeAccountUsageView';
  const VIEWED = { account: [['Sign-in', 'Amazon Bedrock']], usage: { kind: 'session', rows: [['Estimated cost', '$0.50']], models: [{ label: 'Opus 5.5', cost: '$0.50', tokens: '10 input, 5 output' }] }, manage: false };

  /* A list with Claude Code's source, whose Account & usage part links View details for conversation s1. */
  async function start(viewOf) {
    const { vscode } = fake.create();
    vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(tmp('ws')) }];
    const entries = [];
    const registry = { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source || null };
    const context = { workspaceState: fake.memento(), globalState: fake.memento(), extensionUri: vscode.Uri.file('/ext') };
    const src = { protocol: 1, id: 'claude-code', label: 'Claude Code', features: ['sessions', 'accountInfo'], onDidChangeSessions: new fake.EventEmitter().event, onDidChangeAccountInfo: new fake.EventEmitter().event,
      listSessions: async () => ({ sessions: [], cursor: null }), sessionActions: { open: ['tab'], create: ['tab'], rename: false, delete: false, own: [] },
      accountInfo: () => ({ rows: [{ label: 'Sign-in', value: 'Amazon Bedrock' }], links: [{ label: 'View details', command: DETAILS, arguments: [{ sessionId: 's1' }] }] }) };
    entries.push({ id: 'claude-code', source: src });
    const opened = [], asked = [];
    vscode.commands.registerCommand(DETAILS, (a) => { opened.push(a); return true; });
    if (viewOf) vscode.commands.registerCommand(VIEW, (a) => { asked.push(a); return viewOf(a); });
    const shared = tmp('shared');
    const s = H.startSessionList({ vscode, context, registry, say: () => {}, trusted: () => true, shared: (n) => path.join(shared, n),
      planOf: () => ({ plan: null }), openElsewhere: async () => 'nowhere' }, { tickMs: 3600e3 });
    await s.list.refresh();
    return { s, opened, asked };
  }

  {
    const t = await start(() => ({ view: VIEWED }));
    const r = await t.s.list.accountLink('claude-code', 0);
    eq([r, t.asked, t.opened], [{ usageDialog: VIEWED, link: { command: DETAILS, args: [{ sessionId: 's1' }] } }, [{ sessionId: 's1' }], []],
      'View details asks for the dialog\'s figures of the conversation it names and gives them to the page, with the link it was opened by, '
      + 'without opening the conversation\'s chat page');
  }
  {
    const t = await start(() => null);
    const r = await t.s.list.accountLink('claude-code', 0);
    eq([r, t.opened], [undefined, [{ sessionId: 's1' }]], 'with no figures yet, View details opens the dialog in the conversation\'s chat page as before');
  }
  {
    const t = await start(() => { throw new Error('gone'); });
    await t.s.list.accountLink('claude-code', 0);
    eq(t.opened, [{ sessionId: 's1' }], 'a failure to get the figures opens the dialog in the chat page');
  }

  /* The view hands the figures to the page. */
  {
    const V = require(path.join(root, 'src', 'session-list-view.js'));
    const { vscode } = fake.create();
    const sent = [];
    let hear = null;
    const changes = new fake.EventEmitter();
    const list = { model: () => ({ sections: [], counts: {}, sources: [] }), counts: () => ({}), onDidChange: changes.event, schedule: () => {},
      accountLink: async (id, i) => (id === 'claude-code' && i === 0 ? { usageDialog: VIEWED } : undefined) };
    const v = new V.SessionListView(vscode, { list, extensionUri: vscode.Uri.file('/ext') });
    const view = { visible: true, webview: { options: {}, html: '', cspSource: 'vscode-resource:', asWebviewUri: (u) => `webview:${u.path}`,
      postMessage: async (m) => { sent.push(m); return true; }, onDidReceiveMessage: (fn) => { hear = fn; return { dispose() {} }; } },
      onDidChangeVisibility: new fake.EventEmitter().event, onDidDispose: new fake.EventEmitter().event };
    v.resolveWebviewView(view);
    sent.length = 0;
    await hear({ kind: 'accountLink', sourceId: 'claude-code', i: 0 });
    await hear({ kind: 'accountLink', sourceId: 'codex', i: 0 });
    eq(sent.filter((m) => m.type === 'usageDialog'), [{ type: 'usageDialog', view: VIEWED, seq: 1 }], 'the page is told to draw the dialog only for the link that gave its figures');
  }

  /* The page draws it over the list, at most 400 pixels wide as the panel's, and closes it with Escape, the cross or a
     click outside. */
  const page = fs.readFileSync(path.join(root, 'src', 'page', 'session-list-page.js'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'src', 'page', 'session-list-page.css'), 'utf8');
  eq([/if \(msg\.type === 'usageDialog'\) usageDialog\(msg\);/.test(page), /box\.setAttribute\('role', 'dialog'\);/.test(page),
    /\.sl-dialog-title', 'Account and usage'\)/.test(page) || /'sl-dialog-title', 'Account and usage'/.test(page),
    /if \(ev\.key === 'Escape'\)/.test(page), /if \(view\.manage && typeof view\.manageUrl === 'string' && \/\^https:\\\/\\\/\/\.test\(view\.manageUrl\)\)/.test(page), /close\.addEventListener\('click', closeUsage\)/.test(page), /if \(ev\.target === back\) closeUsage\(\);/.test(page)],
  [true, true, true, true, true, true, true], 'the page draws the dialog it is given, titled Account and usage, with Manage usage on claude.ai when the dialog links it, and Escape, the cross or a click outside closes it');
  eq([/\.sl-dialog \{ width: min\(400px, calc\(100vw - 16px\)\);/.test(css), /\.sl-usage-account \.sl-usage-row \{ grid-template-columns: min\(40%, 6\.5em\) 1fr; \}/.test(css),
    /\.sl-usage-session \.sl-usage-value, \.sl-usage-model \.sl-usage-value, \.sl-usage-bar \.sl-usage-value \{ text-align: end; \}/.test(css)],
  [true, true, true], 'the box is at most 400 pixels wide, the account\'s values start from a column of their own, the session\'s figures sit at the right edge');
};
