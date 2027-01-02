// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The page's side of the line at its top while its conversation is open in more than one process at once
 * (src/host/processes-line.js): its words, as the session list's hover says it, the line with no button over the log,
 * gone at 0, in the theme's warning colours as the banner of a conversation open elsewhere.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../../media/chat.js');
const chatText = require('./page-text');

const PAGE = chatText.script();
const CSS = chatText.style();

test('the words say how many processes have the conversation open and that what is sent to it can reach any of them, as the row\'s hover does', () => {
  assert.equal(typeof P.processesWords, 'function');
  assert.equal(P.processesWords(2), 'This conversation is open in 2 processes at once, and what is sent to it can reach any of them.');
  assert.equal(P.processesWords(3), 'This conversation is open in 3 processes at once, and what is sent to it can reach any of them.');
  assert.deepEqual([P.processesWords(1), P.processesWords(0), P.processesWords(null), P.processesWords('2')], ['', '', '', ''], 'none for one process or none');
});

test('the page draws the line over the log while the count is two or more, with no button, and takes it away at 0', () => {
  assert.match(PAGE, /\} else if \(m\.type === 'processes'\) \{\n\s*applyProcesses\(m\.count\);/);
  const fn = PAGE.slice(PAGE.indexOf('function applyProcesses(count)'), PAGE.indexOf('/* ---------- messages from the extension ---------- */'));
  assert.ok(fn.length > 0, 'the page has applyProcesses');
  const body = fn.slice(0, fn.indexOf('\n  }\n'));
  assert.match(body, /const words = P\.processesWords\(count\);/);
  assert.match(body, /if \(!words\) \{ if \(twiceBar\) twiceBar\.hidden = true; return; \}/, 'gone at 0');
  assert.match(body, /const before = heldBar && heldBar\.nextElementSibling === \$\('middle'\) \? heldBar : \$\('middle'\);\n\s*if \(twiceBar\.nextElementSibling !== before\) document\.body\.insertBefore\(twiceBar, before\);/,
    'over the log, right over a banner that is over it, so that neither moves the other');
  assert.doesNotMatch(body, /'button'|innerHTML/, 'no button, and its words set as text');
  const block = CSS.slice(CSS.indexOf('.twice-bar {'), CSS.indexOf('}', CSS.indexOf('.twice-bar {')));
  assert.ok(block.length > 0, 'it has a style of its own');
  assert.doesNotMatch(block, /#[0-9a-f]{3,8}\b|rgba?\(/i, 'no colour of its own');
  assert.match(block, /background: var\(--vscode-inputValidation-warningBackground/);
  assert.match(block, /border-left: 3px solid var\(--vscode-inputValidation-warningBorder/);
});
