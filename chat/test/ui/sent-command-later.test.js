// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A slash command you sent, drawn before the page knows the agent's commands (a conversation opened again in a new tab
 * draws its history first), gets its name in the command font once the commands arrive, the same as a command drawn
 * after them
 * (media/chat.js nameSentCommands, called from the 'commands' message).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const X = require('../../media/page-extras');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');

test("the 'commands' message names the sent commands drawn before it and leaves the ones already named alone", () => {
  const at = PAGE.indexOf("} else if (m.type === 'commands') {");
  const handler = PAGE.slice(at, PAGE.indexOf('} else if (m.type', at + 10));
  assert.match(handler, /programVersion = typeof m\.version === 'string' \? m\.version : '';\n\s*nameSentCommands\(\);/, 'once the lists are in place');
  const fn = PAGE.slice(PAGE.indexOf('function nameSentCommands('), PAGE.indexOf('function userWords('));
  assert.match(fn, /if \(AGENT === 'Codex'\) return;/, "a Codex page draws its own command names");
  assert.match(fn, /it\.kind !== 'user' \|\| it\.supervisor/, 'your own messages, not a supervisor\'s');
  assert.match(fn, /e\.body\.querySelector\(':scope > \.sent-cmd'\)/, 'a command already named is skipped');
  assert.match(fn, /e\.body\.replaceChildren\(\.\.\.userWords\(it\.text, true, it\.command === true\)\);/, 'with the same userWords() call that draws a user row');
  assert.match(fn, /if \(again\.length\) paintFolds\(again\);/, 'rows whose new text changes their fold are folded again');
});

test('a sent command gets its name only once the page knows the command, unless the program recorded it as a command', () => {
  const known = [[{ name: 'review' }], []];
  assert.equal(X.sentCommandName('/review the working tree', [[], []], false), '', 'not before the commands come');
  assert.equal(X.sentCommandName('/review the working tree', known, false), '/review');
});
