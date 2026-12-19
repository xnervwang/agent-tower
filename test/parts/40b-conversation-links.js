// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A supervisor's link to a conversation (src/conversation-uri.js): vscode://xnervwang.agent-tower/
 * open?session=<id>[&source=<source id>] opens it through Agent Tower's URI handler (src/views.js) as a row of the
 * Conversations view does, a Claude Code conversation unless `source` names another; in a chat page such a link, and
 * one under Claude Code Plus's id that older replies hold, opens it the same way (chat/src/ui/chat-panel.js openLink).
 */
const path = require('path');
const { boot } = require('../boot');

const CL = '40b00000-0000-4000-8000-0000000000a1';

module.exports = async ({ eq, tmp, root, wait }) => {
  const uri = require(path.join(root, 'src', 'conversation-uri.js'));
  eq([uri.targetOf('/open', `session=${CL}`), uri.targetOf('/open', 'session=ses_1&source=opencode-plus'), uri.targetOf('/other', `session=${CL}`), uri.targetOf('/open', 'session=../x')],
    [{ sourceId: 'claude-code', sessionId: CL }, { sourceId: 'opencode-plus', sessionId: 'ses_1' }, null, null], 'an /open link names a conversation, Claude Code\'s unless its source says');
  eq([uri.targetOfHref(`vscode://xnervwang.agent-tower/open?session=${CL}`), uri.targetOfHref(`vscode://xnervwang.claude-code-plus/open?source=codex&session=${CL}`),
    uri.targetOfHref(`vscode://someone.else/open?session=${CL}`), uri.targetOfHref('https://example.com/open?session=x')],
  [{ sourceId: 'claude-code', sessionId: CL }, { sourceId: 'codex', sessionId: CL }, null, null], 'a whole address under Agent Tower\'s id or Claude Code Plus\'s');

  const b = boot(root, tmp, { config: { 'agentTower.notifications.enabled': false } });
  /* The conversations are of this window's folder, so that a link opens them here (src/views.js homeOf). */
  b.vscode.workspace.workspaceFolders = [{ uri: b.vscode.Uri.file('/w'), name: 'w', index: 0 }];
  try {
    const opened = [];
    b.api.registerSource({ protocol: 1, id: 'claude-code', label: 'Claude Code', features: ['shows', 'openHere'],
      listConversations: async () => [{ sessionId: CL, title: 'Night build', cwd: '/w', lastActiveAt: 1, running: true, state: 'idle' }],
      shows: () => false, openHere: async (id) => { opened.push(id); return true; } });
    const listen = b.api.onDidChangeAllConversations(() => {});
    for (let i = 0; i < 150 && !b.api.allConversations().length; i++) await wait(20);
    const handler = b.control.state.uriHandler;
    eq(!!handler, true, 'Agent Tower registers a URI handler');
    handler.handleUri({ path: '/open', query: `session=${CL}` });
    for (let i = 0; i < 400 && !opened.length; i++) await wait(25);
    eq(opened, [CL], 'the link opens its conversation here');
    /* Claude Code Plus's links name OpenCode's earlier source id; a chat page opens one through agentTower.openConversation. */
    const ocOpened = [];
    b.api.registerSource({ protocol: 1, id: 'opencode', label: 'OpenCode', features: ['shows', 'openHere'],
      listConversations: async () => [{ sessionId: 'ses_1', title: 'Notes', cwd: '/w', lastActiveAt: 1, running: false, state: 'idle' }],
      shows: () => false, openHere: async (id) => { ocOpened.push(id); return true; } });
    for (let i = 0; i < 150 && !b.api.allConversations().some((c) => c.sessionId === 'ses_1'); i++) await wait(20);
    await b.control.state.handlers['agentTower.openConversation']({ sourceId: 'opencode-plus', sessionId: 'ses_1' });
    for (let i = 0; i < 400 && !ocOpened.length; i++) await wait(25);
    eq(ocOpened, ['ses_1'], 'a link naming OpenCode\'s earlier source id opens the conversation of OpenCode\'s source');
    listen.dispose();
  } finally { b.close(); }

  const { ChatPanel } = require(path.join(root, 'chat', 'src', 'ui', 'chat-panel.js'));
  const ran = [], external = [];
  const tab = Object.create(ChatPanel.prototype);
  Object.assign(tab, { vscode: { commands: { executeCommand: async (...a) => { ran.push(a); } }, env: { openExternal: async (u) => { external.push(String(u)); } }, Uri: { parse: (s) => s } } });
  tab.onMessage({ type: 'openLink', href: `vscode://xnervwang.claude-code-plus/open?session=${CL}` });
  tab.onMessage({ type: 'openLink', href: 'https://example.com/' });
  await wait(10);
  eq([ran, external], [[['agentTower.openConversation', { sourceId: 'claude-code', sessionId: CL }]], ['https://example.com/']],
    'a chat page opens a conversation link through Agent Tower and a web link in the browser');
};
