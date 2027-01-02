// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the walkthrough and the handbook say about a few of the chat page's controls, read against the code that draws
 * them: that no page shows a history button under the message box or in its … menu, and the walkthrough names a way
 * to the folder's conversations that there is; the switches of a Claude Code conversation's model; what a long paste
 * becomes on a Codex page; an MCP server's request to open a link on a Codex page; and that the rows of the page's
 * commands which name OpenCode also name Antigravity where both pages have the command.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, root }) => {
  const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
  const docs = fs.readdirSync(path.join(root, 'docs')).filter((f) => f.endsWith('.md'));
  /* The section of `text` under the heading `head` (any level), up to the next heading of the same or a higher level. */
  const section = (text, head) => {
    const lines = text.split('\n');
    const at = lines.findIndex((l) => /^#{1,6} /.test(l) && l.replace(/^#+ /, '') === head);
    if (at < 0) return '';
    const level = lines[at].match(/^#+/)[0].length;
    const end = lines.findIndex((l, i) => i > at && /^#{1,6} /.test(l) && l.match(/^#+/)[0].length <= level);
    return lines.slice(at, end < 0 ? lines.length : end).join('\n');
  };
  /* A text's sentences, a table's cells each apart. */
  const sentences = (text) => text.split(/(?<=[.!?])\s+|\n+|\s\|\s/).map((s) => s.trim()).filter(Boolean);
  const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pkg = JSON.parse(read('package.json'));

  /* The history button of chat.js stays hidden under the message box of every page: a page of the panel look has a
     header (chat-panel.js), under which the button is hidden, and a Codex page Codex's chrome, which hides it too; in
     neither has it given way to a narrow row, so the … menu does not list it (composer-fit.js). */
  const hides = (css, selector) => new RegExp(`${escape(selector)}\\s*\\{[^}]*display:\\s*none;[^}]*--given-way:\\s*0;`).test(css);
  eq([hides(read('chat/media/chat-box.css'), '#pageHead ~ #bottom #tools #historyBtn'),
    hides(read('chat/media/codex-chrome.css'), 'body.cx-chrome #tools #historyBtn'),
    /const pageHead = panelLook \? \(/.test(read('chat/src/ui/chat-panel.js')),
    /document\.body\.classList\.add\('cx-chrome'\)/.test(read('chat/media/codex-chrome.js'))], [true, true, true, true],
  'no page shows the history button under the message box, nor lists it in the … menu');
  const walk = pkg.contributes.walkthroughs[0];
  const texts = [...walk.steps.flatMap((s) => [[`walkthrough ${s.id}`, s.description],
    ...(s.media && s.media.markdown ? [[s.media.markdown, read(s.media.markdown)]] : [])]),
  ['README.md', read('README.md')], ...docs.map((f) => [`docs/${f}`, read(path.join('docs', f))])];
  const underBox = texts.flatMap(([where, text]) => sentences(text)
    .filter((s) => /history button/i.test(s) && !/title bar/i.test(s) && (/message box/i.test(s) || /\bmenu\b[^.]*\blists?\b|\blists?\b[^.]*\bmenu\b/i.test(s)))
    .map((s) => `${where}: ${s.slice(0, 100)}`));
  eq(underBox, [], 'neither the walkthrough nor the handbook puts a history button under the message box or in its … menu');
  /* Find your conversations names /history, which the host offers every page, or a button of the Agent Tower Chat
     view's title bar by its command's title. */
  const conv = walk.steps.find((s) => s.id.endsWith('.conversations'));
  const sideTitles = pkg.contributes.commands.filter((c) => (pkg.contributes.menus['view/title'] || [])
    .some((m) => m.command === c.command && /\bview == agentTower\.chat\.sidebar\b/.test(m.when || ''))).map((c) => c.title);
  const offersHistory = /\{ name: 'history', description: '[^']+', icon: 'history' \}/.test(read('chat/index.js'));
  const typed = /(^|\s)\/history\b/.test(conv.description);
  const buttons = sideTitles.filter((t) => new RegExp(`\\b${escape(t)}\\b`).test(conv.description));
  eq([typed || buttons.length > 0, !typed || offersHistory], [true, true],
    'Find your conversations names /history or a button of the Agent Tower Chat view that there is');

  /* Claude Code's model switches (src/engines/claude/conversation.js SWITCHES), each named in the chapter's Model and
     effort by the name the page gives it. */
  const switchesAt = read('src/engines/claude/conversation.js').match(/const SWITCHES = Object\.freeze\(\{([\s\S]*?)\n\}\);/);
  const switches = switchesAt ? [...switchesAt[1].matchAll(/name: '([^']+)'/g)].map((m) => m[1]) : [];
  const modelPart = section(read('docs/claude.md'), 'Model and effort');
  eq([switches.length >= 3, switches.filter((n) => !modelPart.includes(n))], [true, []],
    "the Claude Code chapter's Model and effort names each of the model's switches");

  /* A long paste on a Codex page is a card over the message box (media/codex-messages.js): the handbook's Pasting
     long text names the length it takes and the card's Show in text field. */
  const cm = read('chat/media/codex-messages.js');
  const show = (cm.match(/const PASTE_SHOW = '([^']+)';/) || [])[1];
  const chars = Number((cm.match(/const PASTE_ATTACH_CHARS = (\d+);/) || [])[1]);
  const paste = section(read('docs/chat.md'), 'Pasting long text');
  /* The length as a number in any of the handbook's ways of writing one: 5000, 5,000 or 5k. */
  const spelled = chars > 0 ? [String(chars), chars.toLocaleString('en-US'), ...(chars % 1000 === 0 ? [`${chars / 1000}k`] : [])] : [];
  eq([!!show && paste.includes(`**${show}**`), spelled.some((n) => new RegExp(`(?<![\\d,.])${escape(n)}(?![\\d,])`).test(paste))], [true, true],
    `Pasting long text says that a Codex page puts a paste of ${chars} characters or more on a card with ${show}`);

  /* An MCP server's request to open a link on a Codex page is asked as the Claude Code panel asks it
     (src/engines/codex/approvals.js urlRequestOf): the Codex chapter's row for it names the card's title and its three
     buttons, and no row names an Action required card, which no page draws. */
  const ap = read('src/engines/codex/approvals.js');
  const label = (name) => (ap.match(new RegExp(`const ${name} = Object\\.freeze\\(\\{ id: '\\w+', label: '([^']+)'`)) || [])[1];
  const labels = ['URL_OPEN', 'URL_DONE', 'URL_DECLINE'].map(label);
  const asks = (ap.match(/`MCP server “\$\{server\}” (asks you to open a link)`/) || [])[1];
  const codexDoc = read('docs/codex.md').split('\n').filter((l) => l.startsWith('| '));
  const linkRows = asks ? codexDoc.filter((l) => l.includes(asks)) : [];
  eq([labels.every(Boolean), linkRows.length, linkRows.length ? labels.filter((w) => !linkRows[0].includes(`**${w}**`)) : labels,
    codexDoc.filter((l) => /^\| `Action required` \|/.test(l)).length], [true, 1, [], 0],
  "the Codex chapter's row for an MCP server's request to open a link names its title and its buttons as the page does");

  /* The page's commands that every page of an agent speaking ACP has (media/chat.js: /effort, /bookmarks, /mention
     and /help), and /focus, which every page of the panel look has: a row of the handbook's table of them that names
     one such agent names all of them. */
  const registry = require(path.join(root, 'src', 'engines', 'registry.js'));
  const acpAgents = registry.PAGE_ENGINES.filter((id) => registry.byId(id).acp).map((id) => registry.labelOf(id));
  const panelAgents = registry.PAGE_ENGINES.filter((id) => registry.byId(id).look === 'panel').map((id) => registry.labelOf(id));
  const chat = read('chat/media/chat.js');
  const from = chat.indexOf("if (CAPS.has('acpCommands')) {\n      if (!modelSel.hidden");
  const to = chat.indexOf('if (REW && caps.rewind)', from);
  const acpOwn = from >= 0 && to > from ? [...chat.slice(from, to).matchAll(/own\(\{ name: '([\w-]+)'/g)].map((m) => m[1]) : [];
  const focusOnPanel = /if \(LOOK === 'panel'\) own\(\{ name: 'focus'/.test(chat);
  eq([acpAgents.length > 1, ['effort', 'bookmarks', 'mention', 'help'].every((n) => acpOwn.includes(n)), focusOnPanel], [true, true, true],
    'every page of an agent speaking ACP has /effort, /bookmarks, /mention and /help, and every page of the panel look /focus');
  const table = section(read('docs/chat.md'), 'Slash commands').split('\n').filter((l) => l.startsWith('| `/'));
  const half = (name, agents) => {
    const row = table.find((l) => l.startsWith(`| \`/${name}\``));
    if (!row) return [];
    const first = row.split(' | ')[1] || '';
    const named = agents.filter((a) => first.includes(a));
    return named.length && named.length < agents.length ? [`/${name}: ${agents.filter((a) => !named.includes(a)).join(', ')}`] : [];
  };
  eq([...acpOwn.filter((n) => n !== 'rewind').flatMap((n) => half(n, acpAgents)), ...half('focus', panelAgents)], [],
    'a row of the page\'s commands that names one agent which has the command names every other agent which has it');
};
