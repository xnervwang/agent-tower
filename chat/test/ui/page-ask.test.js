// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A rewind's question asked as the Claude Code panel's new look asks it: in a box at the top of the page that quotes
   the message, its answers numbered (chat.js showAsk, ChatPanel ask, index.js askRewind); and a Claude Code fork named
   with " (fork)" after the conversation's title. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const PANEL = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');
const HOST = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');

test('the page draws the question at its top: the title, the message quoted, the counts coloured, the files and the warning apart, the answers numbered', () => {
  const show = /function showAsk\(m\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(show, /if \(pageAsk\) answerPageAsk\(''\);/, 'a second question cancels the first');
  assert.match(show, /box\.append\(el\('div', 'ask-title', String\(m\.title \|\| ''\)\)\);/);
  assert.match(show, /if \(typeof m\.quote === 'string' && m\.quote\.trim\(\)\) box\.append\(el\('div', 'ask-quote', m\.quote\)\);/);
  assert.match(show, /\{ label: 'Cancel', cancel: true \}\]/, 'Cancel is the last answer');
  assert.match(show, /row\.dataset\.key = String\(i \+ 1\);/, 'each answer numbered');
  assert.match(show, /log\.before\(box\);/);
  const detail = /function askDetail\(detail\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(detail, /if \(\/\^ \{2\}\\S\/\.test\(line\)\)/, 'an indented line is a file');
  assert.match(detail, /if \(ASK_WARNING\.test\(line\)\) \{ blocks\.push\(el\('div', 'ask-warn', line\)\); continue; \}/);
  assert.match(detail, /el\('span', 'n-del', m\[1\]\)[\s\S]*el\('span', 'n-add', m\[2\]\)/, 'the lines removed in red and added in green');
  assert.match(PAGE, /const row = n \? rows\[n - 1\] : e\.key === 'Escape' \? rows\[rows\.length - 1\] : e\.key === 'Enter'/, 'keys 1 to 9, Esc and Enter');
  assert.match(PAGE, /api\.postMessage\(\{ type: 'askAnswer', id, pick \}\);/);
  assert.match(CSS, /\.page-ask \{\n\s*position: absolute;\n\s*top: 8px;/);
  assert.match(CSS, /\.page-ask \.ask-answer::before \{\n\s*content: attr\(data-key\);/);
});

test('the host asks on the page only where the page can show it, and in a modal of the window otherwise', () => {
  assert.match(PANEL, /if \(this\.disposed \|\| !this\.ready \|\| !list\.length \|\| \(this\.panel && this\.panel\.visible === false\) \|\| \(this\.conversation && this\.conversation\.engine === 'codex'\)\) return Promise\.resolve\(null\);/);
  assert.match(PANEL, /case 'askAnswer': \{/);
  assert.match(HOST, /if \(asked === null\) return showModal\('warning', message, detail, \.\.\.buttons\.map/, 'a page that cannot ask leaves it to a modal');
  for (const call of ['askRewind(chat, target, ask.message, ask.detail, [ask.button])', 'askRewind(chat, target, ask.message, ask.detail, [REWIND])']) assert.ok(HOST.includes(call), call);
  assert.match(HOST, /detail: rewinding\.withoutChoices\(ask\.detail, ask\.buttons\), buttons: ask\.buttons \}\)/, "a choice's words go under it on the page");
});

test('a Claude Code fork is named after the conversation, with " (fork)"', () => {
  assert.match(HOST, /const from = backend\.engineOf\(id\) === 'claude' \? plainTitle\(titleOf\(id\)\) : '';\n\s*if \(from\) await renameConversation\(f\.id, \/ \\\(fork\\\)\$\/\.test\(from\) \? from : `\$\{from\} \(fork\)`\)/);
});
