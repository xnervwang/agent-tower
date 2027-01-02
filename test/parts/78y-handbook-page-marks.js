// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Statements of the handbook and the settings' descriptions about what tells the agents' pages apart, read against the
 * code: every agent whose chat page has a colour of its own (chat/media/palette.css, --at-page-logo, which tints your
 * messages' bar and fill) is named in the description of agentTower.chat.userMessageEdge in package.json and in its
 * row of docs/chat.md's Settings table; the sentence of docs/chat.md that says which pages' right-click menu has
 * Rename Session Tab does not give it to Antigravity, whose conversations cannot be renamed; and docs/claude.md gives a
 * Claude Code request's card no View diff, which the page does not draw on it.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, root }) => {
  const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

  const palette = read('chat/media/palette.css').replace(/\/\*[\s\S]*?\*\//g, '');
  /* A page is named by its agent (data-agent), the Codex page by its look (data-look="codex"). */
  const coloured = [...palette.matchAll(/body\[data-(agent|look)="([^"]+)"\][^{]*\{[^}]*--at-page-logo:/g)]
    .map((m) => (m[1] === 'look' && m[2] === 'codex' ? 'Codex' : m[2]));
  eq(coloured.length >= 4, true, 'palette.css gives each agent\'s page a colour of its own');
  const setting = [].concat(JSON.parse(read('package.json')).contributes.configuration)
    .flatMap((c) => Object.entries(c.properties || {})).find(([k]) => k === 'agentTower.chat.userMessageEdge');
  const described = setting ? String(setting[1].markdownDescription || setting[1].description || '') : '';
  const row = read('docs/chat.md').split('\n').find((l) => l.startsWith('| `agentTower.chat.userMessageEdge` |')) || '';
  for (const agent of coloured) {
    eq(described.includes(agent), true, `agentTower.chat.userMessageEdge's description names the colour of ${agent}'s page`);
    eq(row.includes(agent), true, `the userMessageEdge row of chat.md's Settings table names the colour of ${agent}'s page`);
  }

  const handle = read('chat/src/antigravity/handle.js');
  eq(/canRename\(\) \{ return false; \}/.test(handle), true, 'an Antigravity conversation cannot be renamed');
  const sentences = read('docs/chat.md').split(/(?<=\.)\s+/).filter((s) => s.includes('**Rename Session Tab**') && /right-click|the menu/.test(s));
  eq(sentences.length > 0, true, 'chat.md says which pages\' right-click menu has Rename Session Tab');
  for (const s of sentences) {
    const named = /Claude Code|OpenCode/.test(s) && (!/Antigravity/.test(s) || /\b(not|no|except)\b/.test(s));
    eq(named, true, `the sentence names the pages that have Rename Session Tab, and not an Antigravity page: ${s}`);
  }

  /* A Claude Code request's card has no View diff, as the panel's has none: the page hides it on a card that waits
     (claude-chat.js changeOpensItself) and takes an answered card away (answeredCardGoes). */
  const cc = read('chat/media/claude-chat.js');
  eq(/function changeOpensItself\(decided, newLook\) \{\n\s*return !decided && newLook;/.test(cc), true, 'a Claude Code card that waits hides its View diff');
  const claudeDoc = read('docs/claude.md').split(/(?<=\.)\s+|\n/).filter((x) => x.includes('**View diff**'));
  for (const x of claudeDoc) eq(/\bno \*\*View diff\*\*|has none/.test(x), true, `claude.md gives a Claude Code card no View diff: ${x}`);
};
