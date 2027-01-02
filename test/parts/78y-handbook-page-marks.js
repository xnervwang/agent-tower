// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Statements of the handbook and the settings' descriptions about what tells the agents' pages apart, read against the
 * code: every agent whose chat page has a colour of its own (chat/media/palette.css, --at-page-logo, which tints your
 * messages' bar and fill) is named in the description of agentTower.chat.userMessageEdge in package.json and in its
 * row of docs/chat.md's Settings table; and the sentence of docs/chat.md that says which pages' right-click menu has
 * Rename Session Tab does not give it to Antigravity, whose conversations cannot be renamed.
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
};
