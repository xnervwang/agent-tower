// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code's request cards as the Claude Code panel's new look draws them while they wait, and the row of an MCP
 * call (media/claude-folded-dot.css, media/claude-row-waits.css, media/tool-file-row.css and their wiring in
 * media/chat.js):
 *   a folded request      its title's words 14px in on every line, the dot in those 14px taking no room from them
 *   an MCP call's row     nothing under its head while the call waits on its request, or once declined or stopped with
 *                         no words; its words moving whole to the next line where the row runs out
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { rulesOf, of, specificity, compare } = require('./css-rules');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, 'media', f), 'utf8');
const PAGE = chatText.script();
const DOTS = rulesOf(read('claude-folded-dot.css'));
const WAITS = rulesOf(read('claude-row-waits.css'));
const LOOK = rulesOf(read('claude-look.css'));
const CHAT = rulesOf(chatText.style());

const CC = 'body[data-agent="Claude Code"]';

test('a folded request\'s title has its words 14px in on every line, the dot in those 14px', () => {
  const title = 'body[data-look="panel"] .permission.folded:not(.settled) > .perm-title';
  const pad = of(DOTS, title)['padding-left'];
  assert.equal(pad, '14px');
  const dot = of(DOTS, `${title}::before`);
  assert.equal(dot.float, 'left');
  const [, right, , left] = dot.margin.replace(/calc\([^)]*\)/, 'C').split(' ');
  /* The dot's 6px and the 8px after it are the 14px it is pulled back by: it takes no room from any line. */
  assert.equal(parseFloat(dot.width) + parseFloat(right), parseFloat(pad));
  assert.equal(parseFloat(left), -parseFloat(pad));
  const open = 'body[data-look="panel"] .permission:not(.settled) .perm-title';
  assert.equal(of(LOOK, open)['padding-left'], undefined, 'the open title keeps its own start');
});

test('an MCP call\'s row, the editor\'s problems among them, has nothing under its head while it waits on its request or once declined or stopped with no words', () => {
  const sel = `${CC} .tool.mcp-blank > .tool-body`;
  assert.deepEqual(of(WAITS, sel), { display: 'none' });
  /* An open row's box and a prompt's are drawn as blocks; this outweighs both. */
  for (const shown of ['.tool.open > .tool-body', '.tool.has-prompt > .tool-body']) {
    assert.equal(of(CHAT, shown).display, 'block');
    assert.ok(compare(specificity(sel), specificity(shown)) > 0, `the blank row's rule outweighs ${shown}`);
  }
  /* Any MCP call is marked, the editor's problems too, whose row is not an MCP tool's row. */
  assert.match(PAGE, /const mcpCall = hook\('mcpCallRow'\);\n\s*entry\.el\.classList\.toggle\('mcp-call', NEW_LOOK && !!mcpCall && mcpCall\(item\)\);/);
  assert.match(PAGE, /function mcpCallRow\(item\) \{\n\s*return \/\^mcp__\/\.test\(String\(item\.name \|\| ''\)\);/);
  assert.match(PAGE, /const waiting = item\.state === 'running' && !!item\.permissionItem;/);
  assert.match(PAGE, /const blank = entry\.el\.classList\.contains\('mcp-call'\) && \(waiting \|\| \(!!declined && !result\)\);\s*entry\.el\.classList\.toggle\('mcp-blank', blank\);/);
  /* Such a row opens nothing, so it says nothing of opening. */
  assert.match(PAGE, /entry\.el\.classList\.toggle\('mcp-blank', blank\);\s*if \(blank\) \{ entry\.head\.title = ''; entry\.head\.removeAttribute\('aria-expanded'\); \}/);
});

test('an MCP call\'s row wraps its words as one run of text, without splitting a word, to the next line where the row runs out', () => {
  const ROW = rulesOf(read('tool-file-row.css'));
  const HEADS = rulesOf(read('claude-call-heads.css'));
  const LEAD = 'body[data-look="panel"] :where(.tool.cc-shell > .tool-head:has(> .exit-code:not([hidden])), .tool.mcp-call > .tool-head) > .tool-lead';
  assert.equal(of(HEADS, LEAD).display, 'flow-root');
  /* On every other row the lead draws no box of its own (display: contents); this rule comes later and is at least as
     specific, so it wins. */
  assert.equal(of(ROW, 'body[data-look="panel"] .tool-lead').display, 'contents');
  assert.ok(compare(specificity(LEAD), specificity('body[data-look="panel"] .tool-lead')) >= 0);
  assert.equal(of(HEADS, 'body[data-look="panel"] .tool.mcp-call > .tool-head > .tool-lead > .tool-summary[data-together]').display, 'inline-block');
  assert.deepEqual(of(ROW, 'body[data-look="panel"] .tool.mcp-call > .tool-head > .tool-lead'), {}, 'tool-file-row.css does not lay it out');
  /* The lead holds the name and the words on any page but Codex's. */
  assert.match(PAGE, /if \(FR\) entry\.lead = FR\.lead\(entry\.name, entry\.summary, document\);/);
});
