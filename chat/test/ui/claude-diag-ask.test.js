// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Claude Code call of the editor's getDiagnostics tool on the server named claude-vscode, as Claude Code's panel
   draws it: its row's name (media/agent-own.js diagnosticsView, mcpHead), the question its permission request asks in
   the new look, "Allow MCP tool getDiagnostics from claude-vscode?" (agent-own.js mcpAsk, media/chat.js), and its box
   of problems (media/chat.css). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const O = require('../../media/agent-own.js');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const TOOL = 'mcp__claude-vscode__getDiagnostics';

test('the row of a call on claude-vscode is "Claude-vscode MCP", and other servers keep their names', () => {
  assert.deepEqual(O.diagnosticsView({ kind: 'tool', name: TOOL, state: 'running', input: '{}' }).head, { name: 'Claude-vscode MCP', summary: 'get diagnostics' });
  assert.deepEqual(O.diagnosticsView({ kind: 'tool', name: 'mcp__ide__getDiagnostics', state: 'running', input: '{}' }).head, { name: 'Ide MCP', summary: 'get diagnostics' },
    'a terminal\'s claude names the server ide');
  assert.equal(O.mcpHead('mcp__claude-vscode__getOpenEditors', {}).name, 'Claude-vscode MCP', 'any tool of the server');
  assert.deepEqual(['mcp__github__create_issue', 'mcp__claude-in-chrome__navigate', 'mcp__claude_ai_Gmail__search', 'mcp__plugin_docs_docs__find', 'mcp__importer__import_details']
    .map((n) => O.mcpHead(n, {}).name), ['GitHub MCP', 'Claude in Chrome MCP', 'claude.ai Gmail MCP', 'Docs plugin MCP', 'Importer MCP']);
});

test('mcpAsk takes an MCP tool\'s name apart into the tool and its server, as the question names them', () => {
  assert.deepEqual(O.mcpAsk(TOOL), { tool: 'getDiagnostics', server: 'claude-vscode' });
  assert.deepEqual(O.mcpAsk('mcp__plugin_docs_docs__find_page'), { tool: 'find_page', server: 'plugin_docs_docs' }, 'underscores inside either part');
  assert.deepEqual(O.mcpAsk(`mcp__srv__${'a'.repeat(40)}`), { tool: 'a'.repeat(40), server: 'srv' }, 'a tool of 40 characters');
  for (const name of ['Bash', 'mcp__srv', `mcp__srv__${'a'.repeat(41)}`, 'mcp__srv___tool', 'mcp___srv__tool', 'mcp__srv__tool_', '', undefined]) {
    assert.equal(O.mcpAsk(name), null, String(name));
  }
});

test('the page asks about an MCP tool in the new look as "Allow MCP tool <tool> from <server>?"', () => {
  assert.match(PAGE, /mcpAsk = O\.mcpAsk\(tool\);/);
  assert.match(PAGE, /else if \(mcpAsk\) Object\.assign\(lines, \{ label: 'Allow MCP tool', tool: '', what: lines\.what\.toLowerCase\(\) === mcpAsk\.tool\.toLowerCase\(\) \|\| lines\.what === tool \? '' : lines\.what \}\);/,
    'no tool after the words, and the display name the program gives (GetDiagnostics) not again under them');
  assert.match(PAGE, /if \(mcpAsk && !lines\.headed && lines\.label === 'Allow MCP tool'\) \{\n\s*entry\.heading\.querySelector\('\.perm-label'\)\.replaceChildren\(\.\.\.\(NB \? NB\.mcpQuestion\(document, mcpAsk\.tool, mcpAsk\.server\)\n\s*: \['Allow MCP tool ', el\('span', 'perm-mono', mcpAsk\.tool\), ' from ', el\('span', 'perm-mono', mcpAsk\.server\), '\?'\]\)\);\n\s*entry\.heading\.querySelector\('\.tool-name'\)\.hidden = true;\n\s*\}/,
    'the whole question in one run of words with spaces in it, so that its text reads as it shows, its two names in blocks that wrap as the panel\'s (media/claude-name-breaks.js mcpQuestion)');
  const at = PAGE.indexOf('let mcpAsk = null;');
  assert.ok(at > 0 && PAGE.indexOf('if (NEW_LOOK && AGENT === \'Claude Code\' && !decided && !lines.headed) {', at) - at < 40, 'only in the new look of a Claude Code page, for a request still open');
  assert.match(CSS, /\n\.perm-label \{\n\s*font-weight: 700;\n\}/, 'the whole question is bold, as the label is');
  assert.match(CSS, /\.perm-title \.perm-mono \{\n\s*font-family: var\(--mono\);\n\s*font-size: inherit;\n\}/, 'the tool and the server in the editor\'s font');
  assert.equal(CSS.split('perm-mono').length - 1, 1, 'and in the title\'s colour: no other rule names the class, as .perm-path, the card\'s grey path line, does');
  assert.equal(PAGE.split('perm-mono').length - 1, 2, 'the page sets the class only on the question\'s two names');
});

test('the box of problems has the file in the text\'s own colour and a long problem\'s further lines set in', () => {
  assert.doesNotMatch(CSS, /\.problem-file \{\n\s*color: var\(--vscode-textLink-foreground\);/, 'not in the colour of a link');
  assert.match(CSS, /\.tool-out \.problem \{\n\s*padding-left: 2ch;\n\s*text-indent: -2ch;\n\}/, 'the first line at the edge, the rest two characters in');
  assert.match(PAGE, /if \(r\.file\) return el\('div', 'problem-file', inFolder\(r\.file\)\);/, 'the file is a row of text, not a link');
});
