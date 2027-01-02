// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A few statements of the handbook and the settings about a Claude Code page and the editor's title bar, read against
 * the code they describe: which buttons agentTower.chat.tabBarButton's `off` hides, where the folder trust dialog
 * sends you to be asked again, which MCP calls have Request, the prompt cache's clock under the message box, the
 * dialog of a folded request's change, and the sign-in page's way to another channel. Each check pins the words the
 * page shows and the fact the code decides, not the handbook's own wording.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, root }) => {
  const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
  const doc = (name) => read(path.join('docs', name));
  /* The section of `text` under the heading `head` (any level), up to the next heading of the same or a higher level. */
  const section = (text, head) => {
    const lines = text.split('\n');
    const at = lines.findIndex((l) => /^#{1,6} /.test(l) && l.replace(/^#+ /, '') === head);
    if (at < 0) return '';
    const level = lines[at].match(/^#+/)[0].length;
    const end = lines.findIndex((l, i) => i > at && /^#{1,6} /.test(l) && l.match(/^#+/)[0].length <= level);
    return lines.slice(at, end < 0 ? lines.length : end).join('\n');
  };
  const pkg = JSON.parse(read('package.json'));

  /* Every editor title bar button that agentTower.chat.tabBarButton decides on, by the word the setting's `off` uses
     for it. A new such button needs a word here and in that description. */
  const WORDS = {
    'agentTower.chat.openLastConversation': 'Agent Tower', 'agentTower.chat.openSidebar': 'Agent Tower',
    'agentTower.chat.openTemporaryConversation': 'hourglass',
    'agentTower.chat.newCodexConversation': 'Codex', 'agentTower.chat.tabBarOpenCodexSidebar': 'Codex',
    'agentTower.openDependencyGraph': 'hierarchy', 'agentTower.openGlobalConversations': 'list',
  };
  const decided = [...new Set((pkg.contributes.menus['editor/title'] || []).filter((m) => /config\.agentTower\.chat\.tabBarButton\b/.test(m.when || '')).map((m) => m.command))];
  eq(decided.filter((c) => !WORDS[c]), [], 'each title bar button agentTower.chat.tabBarButton decides on has its word here');
  const configs = [pkg.contributes.configuration].flat();
  const setting = configs.map((c) => (c.properties || {})['agentTower.chat.tabBarButton']).find(Boolean);
  const off = setting ? setting.enumDescriptions[setting.enum.indexOf('off')] : '';
  eq([...new Set(decided.map((c) => WORDS[c]))].filter((w) => !off.includes(w)), [], "the setting's off names every button it hides");
  const title = (c) => (pkg.contributes.commands.find((x) => x.command === c) || {}).title || '';
  const row = doc('chat.md').split('\n').find((l) => l.startsWith('| `agentTower.chat.tabBarButton` |')) || '';
  eq(row.includes(`**${title('agentTower.openGlobalConversations').replace(/^Agent Tower: /, '')}**`), true, "chat.md's row of the setting names the Show Global Conversations button that off hides too");

  /* The folder trust dialog sends you to Review trust, which is above the message box of the chat page. */
  const trust = require(path.join(root, 'src', 'engines', 'claude', 'trust.js'));
  const page = require(path.join(root, 'chat', 'test', 'ui', 'page-text.js')).script();
  eq([trust.DIALOG.declined.includes('Review trust'), /the Claude Code panel/.test(trust.DIALOG.declined), page.includes("el('button', 'trust-review', 'Review trust')")], [true, false, true],
    'the trust dialog names Review trust, which the chat page draws, not a place in Claude Code\'s panel');

  /* Request is on the row of an MCP call once it ends, but not on a call of the editor's own server or a chart's. */
  const folds = (/const foldsRequest = \(name\) => ([^;]+);/.exec(page) || [])[1] || '';
  const mcp = section(doc('claude.md'), "MCP calls and the editor's diagnostics");
  eq([folds.includes('mcp__claude-vscode__'), /state === 'done' \|\| item\.state === 'error'\) && /.test(page), mcp.includes('**Request**'), mcp.includes('`claude-vscode`')], [true, true, true, true],
    "the rows of claude-vscode's calls have no Request, which shows once a call ends, as the MCP section of claude.md says");

  /* The prompt cache's clock: the words of its hover that chat.md quotes. */
  const extras = read('chat/media/claude-extras.js');
  const buttons = section(doc('chat.md'), 'The buttons under the message box');
  const idle = /`This session has been idle for \$\{idleText\(w\.idleMs\)\}\.`/.test(extras);
  const compacted = "'This session was compacted, so your next message can be slower.'";
  eq([idle, extras.includes(compacted), /`This session has been idle for \d+[mhd](?: \d+[mh])?\.`/.test(buttons), buttons.includes('`This session was compacted, so your next message can be slower.`')], [true, true, true, true],
    "chat.md quotes the cache clock's hover as claude-extras.js words it");

  /* The dialog a folded request's change opens, and its Close. */
  const preview = read('chat/media/claude-diff-preview.js');
  const change = section(doc('claude.md'), 'Requests to change a file');
  eq([/const CLOSE = 'Close';/.test(preview), change.includes('**Close**')], [true, true], "the change's dialog has Close, as claude.md's Requests to change a file says");

  /* The sign-in page's Cancel shows the conversation, whose message box has the channel picker. */
  const panel = read('chat/src/ui/chat-panel.js');
  const signIn = section(doc('claude.md'), 'The sign-in page');
  eq([/class="mode-pick channel-pick/.test(panel), signIn.includes('**Cancel**'), /\bchannel\b/.test(signIn)], [true, true, true],
    "claude.md's sign-in page says Cancel leads to the message box's channel picker");
};
