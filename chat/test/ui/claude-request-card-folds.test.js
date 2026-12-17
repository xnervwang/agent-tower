// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code's request and question cards as the Claude Code panel's new look draws them while they wait, and the row
 * of the call above them (media/claude-folded-ask.css, media/claude-folded-dot.css, media/claude-row-waits.css and their
 * wiring in media/chat.js):
 *   a folded question     "Waiting for your answer..." after its headers in the quiet ink at 12/13 of the chat's text,
 *                         kept right and hidden once it does not fit; no cancel button, the expand button ending the row
 *   a folded request      its title's words 14px in on every line, the dot in those 14px taking no room from them
 *   an MCP call's row     nothing under its head while the call waits on its request
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { rulesOf, of, specificity, compare } = require('./css-rules');

const ROOT = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, 'media', f), 'utf8');
const PAGE = read('chat.js');
const ASK = rulesOf(read('claude-folded-ask.css'));
const DOTS = rulesOf(read('claude-folded-dot.css'));
const WAITS = rulesOf(read('claude-row-waits.css'));
const LOOK = rulesOf(read('claude-look.css'));
const CHAT = rulesOf(read('chat.css'));

const CC = 'body[data-agent="Claude Code"]';
const Q = `${CC} .question.cc-ask.cc-tabs`;

test('a folded question says it waits for an answer after its headers, as the panel\'s folded card does', () => {
  assert.deepEqual(of(ASK, `${Q} .q-card-wait`), { display: 'none' }, 'an open card has no such words');
  assert.deepEqual(of(ASK, `${Q}.q-folded .q-card-wait`), {
    display: 'flex',
    flex: '1 1 0',
    'flex-wrap': 'wrap',
    'justify-content': 'flex-end',
    overflow: 'hidden',
    'min-width': '4px',
    height: '1lh',
    'font-size': 'calc(var(--vscode-chat-font-size, 13px) * 12 / 13)',
    'font-weight': '400',
    color: 'var(--cc-quiet)',
  });
  /* One line high, its words wrap out of sight once they no longer fit beside the headers. */
  assert.deepEqual(of(ASK, `${Q}.q-folded .q-card-wait::before`), { content: '""', height: '1lh' });
  assert.deepEqual(of(ASK, `${Q}.q-folded .q-card-wait::after`), {
    content: '"Waiting for your answer\\2026" / ""',
    'white-space': 'nowrap',
    'margin-left': '8px',
    'margin-right': '4px',
  });
  /* The headers no longer take the room that the words take. */
  assert.deepEqual(of(ASK, `${Q}.q-folded .q-card-head .q-tabs`), { flex: '0 1 auto' });
  assert.ok(compare(specificity(`${Q}.q-folded .q-card-head .q-tabs`), specificity('.question.cc-ask.cc-tabs .q-card-head .q-tabs')) > 0);
});

test('a folded question has no cancel button and its expand button ends the row', () => {
  const close = `${Q}.q-folded .q-card-close`;
  const fold = `${Q}.q-folded .q-card-fold`;
  assert.deepEqual(of(ASK, close), { display: 'none' });
  assert.deepEqual(of(ASK, fold), { 'margin-right': '0' });
  const lookButtons = 'body:not([data-agent="Codex"]) .question.cc-ask.cc-tabs :is(.q-card-fold, .q-card-close)';
  assert.equal(of(LOOK, lookButtons).display, 'flex');
  assert.ok(compare(specificity(close), specificity(lookButtons)) > 0, 'the folded rule outweighs the buttons\' display');
  const lookFold = 'body:not([data-agent="Codex"]) .question.cc-ask.cc-tabs .q-card-fold';
  assert.equal(of(LOOK, lookFold)['margin-right'], '6px');
  assert.ok(compare(specificity(fold), specificity(lookFold)) > 0, 'the folded rule outweighs the open card\'s 6px');
});

test('the page puts the words\' room between the headers and the fold button, unspoken, on a Claude Code page only', () => {
  const at = PAGE.indexOf("entry.askHead.append(entry.askTitle, fold, close);");
  assert.ok(at > 0);
  const after = PAGE.slice(at, at + 500);
  assert.match(after, /if \(entry\.ccTabs\) \{\s*const wait = el\('span', 'q-card-wait'\);\s*wait\.setAttribute\('aria-hidden', 'true'\);\s*entry\.askHead\.insertBefore\(wait, fold\);/);
  assert.match(PAGE, /entry\.ccTabs = AGENT === 'Claude Code' && NEW_LOOK;/);
});

test('a folded request\'s title has its words 14px in on every line, the dot in those 14px', () => {
  const title = 'body:not([data-agent="Codex"]) .permission.folded:not(.settled) > .perm-title';
  const pad = of(DOTS, title)['padding-left'];
  assert.equal(pad, '14px');
  const dot = of(DOTS, `${title}::before`);
  assert.equal(dot.float, 'left');
  const [, right, , left] = dot.margin.replace(/calc\([^)]*\)/, 'C').split(' ');
  /* The dot's 6px and the 8px after it are the 14px it is pulled back by: it takes no room from any line. */
  assert.equal(parseFloat(dot.width) + parseFloat(right), parseFloat(pad));
  assert.equal(parseFloat(left), -parseFloat(pad));
  const open = 'body:not([data-agent="Codex"]) .permission:not(.settled) .perm-title';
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
  assert.match(PAGE, /entry\.el\.classList\.toggle\('mcp-call', NEW_LOOK && AGENT === 'Claude Code' && \/\^mcp__\/\.test\(String\(item\.name \|\| ''\)\)\);/);
  assert.match(PAGE, /const waiting = item\.state === 'running' && !!item\.permissionItem;/);
  assert.match(PAGE, /const blank = entry\.el\.classList\.contains\('mcp-call'\) && \(waiting \|\| \(!!declined && !declined\.reason\)\);\s*entry\.el\.classList\.toggle\('mcp-blank', blank\);/);
  /* Such a row opens nothing, so it says nothing of opening. */
  assert.match(PAGE, /entry\.el\.classList\.toggle\('mcp-blank', blank\);\s*if \(blank\) \{ entry\.head\.title = ''; entry\.head\.removeAttribute\('aria-expanded'\); \}/);
});

test('an MCP call\'s row wraps its words whole to the next line where the row runs out, 6px apart on one line', () => {
  const ROW = rulesOf(read('tool-file-row.css'));
  const FILE = ROW;
  const LEAD = 'body:not([data-agent="Codex"]) .tool.mcp-call > .tool-head > .tool-lead';
  assert.deepEqual(of(ROW, LEAD), { display: 'flex', flex: '1 1 auto', 'flex-wrap': 'wrap', 'align-items': 'baseline', 'column-gap': '6px', 'row-gap': '0', 'min-width': '0' });
  /* 6px apart on a line, as the head's own parts are. */
  assert.equal(of(CHAT, '.tool-head').gap, '6px');
  /* Every other row's lead is no box of its own; this outweighs that. */
  assert.equal(of(FILE, 'body:not([data-agent="Codex"]) .tool-lead').display, 'contents');
  assert.ok(compare(specificity(LEAD), specificity('body:not([data-agent="Codex"]) .tool-lead')) > 0);
  assert.deepEqual(of(ROW, `${LEAD} > .tool-name`), { flex: '0 1 auto', 'min-width': '0', 'white-space': 'normal' });
  assert.equal(of(CHAT, '.tool-name')['white-space'], 'nowrap');
  assert.deepEqual(of(ROW, `${LEAD} > .tool-summary`), { 'max-width': '100%' });
  /* The words stay one line cut with an ellipsis only where they alone are wider than the row. */
  assert.deepEqual([of(CHAT, '.tool-summary')['white-space'], of(CHAT, '.tool-summary')['text-overflow']], ['nowrap', 'ellipsis']);
  assert.deepEqual(of(ROW, `${LEAD} > .tool-summary::before`), { 'font-weight': '400' });
  /* The lead holds the name and the words on any page but Codex's. */
  assert.match(PAGE, /if \(FR\) FR\.lead\(entry\.name, entry\.summary, document\);/);
});
