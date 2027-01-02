// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Words of the screen that the handbook quotes, each read against the code that shows them, and the agents a passage
 * names against the code that decides which agents it is about: the empty view's Chats for every agent whose sidebar
 * page is not a new conversation's, the Antigravity row of the agent map's table and its greyed Stop, the dependency
 * graph with no card, the notice of a window that runs an earlier build, the hover of a message another Claude Code
 * session sent, /mcp on an Antigravity page, and Codex's Allow all edits on its card and in its diff's title bar.
 * Only the quoted words and the facts are read, not how the handbook words the sentences around them.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, root }) => {
  const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
  const doc = (name) => read(path.join('docs', name));
  const section = (text, head) => {
    const lines = text.split('\n');
    const at = lines.findIndex((l) => /^#{1,6} /.test(l) && l.replace(/^#+ /, '') === head);
    if (at < 0) return '';
    const level = lines[at].match(/^#+/)[0].length;
    const end = lines.findIndex((l, i) => i > at && /^#{1,6} /.test(l) && l.match(/^#+/)[0].length <= level);
    return lines.slice(at, end < 0 ? lines.length : end).join('\n');
  };
  const page = require(path.join(root, 'chat', 'test', 'ui', 'page-text')).script();
  const registry = require(path.join(root, 'src', 'engines', 'registry.js'));

  /* The empty Agent Tower Chat view shows Chats for an agent whose engine makes no page for a new conversation there
     (registry `standby` false), and the handbook's Chats says so for each of them. */
  const homes = registry.ids((d) => !d.standby).map((id) => registry.labelOf(id));
  const chats = section(doc('chat.md'), 'The Chats list').split('\n\n')[1] || '';
  eq([homes.length > 1, homes.filter((a) => !chats.includes(a))], [true, []], 'the Chats list names every agent whose empty view shows Chats');

  /* The agent map's table has an Antigravity row, and its greyed Stop's words are the page's. */
  const table = section(doc('chat.md'), 'Agent map').split('\n').filter((l) => l.startsWith('| '));
  const agRow = table.find((l) => l.startsWith('| Antigravity |')) || '';
  const noPid = "Antigravity did not say which process runs it.";
  eq([!!agRow, agRow.includes(`\`${noPid}\``), page.includes(`pid: '${noPid}'`)], [true, true, true], "the agent map's table has an Antigravity row, quoting the page's words for a Stop it cannot give");

  /* The dependency graph with no card to draw says so in the tab's words. */
  const { wordsFor } = require(path.join(root, 'src', 'dep-graph-view.js'));
  const empty = wordsFor('en').empty;
  eq(section(doc('conversations.md'), 'See who waits on whom').includes(`\`${empty}\``), true, 'conversations.md quotes what the dependency graph says with no card');

  /* A window that runs an earlier build offers a reload in these words (src/host.js watchUpdates, offerReload). */
  const host = read('src/host.js');
  const offer = /offerReload\(`(Agent Tower \$\{version\} is installed\. [^`]*)`\)/.exec(host);
  const quoted = offer ? offer[1].replace('${version}', '<version>').replace('${running}', '<earlier version>') : '';
  const update = section(doc('background.md'), 'After you update Agent Tower');
  eq([!!offer, update.includes(`\`${quoted}\``), /const reload = 'Reload Window';/.test(host) && update.includes('**Reload Window**')], [true, true, true],
    'background.md quotes the reload notice of a window on an earlier build and its button');

  /* A message another Claude Code session sent with SendMessage: the hover of its sender's name. */
  const hover = 'Sent from another Claude Code session with SendMessage';
  eq([page.includes(`'${hover}'`), doc('messages.md').includes(`\`${hover}\``)], [true, true], "messages.md quotes the hover of a SendMessage sender's name");

  /* An Antigravity page's /mcp runs Show MCP Servers, and the handbook names /mcp where it lists the command. */
  const index = read('chat/index.js');
  const agMcp = /if \(engine === 'antigravity'\) list\.push\(\{ name: 'mcp'/.test(index);
  const agRowMcp = (doc('antigravity.md').split('\n').find((l) => l.startsWith('| **Show MCP Servers**')) || '').includes('`/mcp`');
  const settingsRow = (doc('settings.md').split('\n').find((l) => l.startsWith('| **Show MCP Servers** |')) || '').split('|').map((x) => x.trim());
  eq([agMcp, agRowMcp, /`\/mcp`/.test(settingsRow[3] || '') && /Antigravity/.test(settingsRow[3] || '')], [true, true, true],
    'an Antigravity page lists /mcp for Show MCP Servers, and antigravity.md and settings.md say so');

  /* Codex's second answer to a file change, on its card and in its diff's title bar. */
  const { fileChoicesOf } = require(path.join(root, 'src', 'engines', 'codex', 'native.js'));
  const card = fileChoicesOf()[1].label;
  const pkg = JSON.parse(read('package.json'));
  const title = (pkg.contributes.commands.find((c) => c.command === 'agentTower.chat.diffAllowAllEdits') || {}).title;
  const approvals = section(doc('codex.md'), 'Permissions and approvals');
  eq([card, title, approvals.includes(`**${card}**`), approvals.includes(`**${title}**`), section(doc('chat.md'), 'Answering in the diff').includes(`**${title}**`)],
    ['Allow all edits', 'Allow All Edits', true, true, true], "codex.md and chat.md name Codex's Allow all edits on its card and Allow All Edits in its diff's title bar");
};
