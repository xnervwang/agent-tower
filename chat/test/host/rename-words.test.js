// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What Rename Conversation says when the agent refuses: for a Codex conversation it names Codex, for the others it uses
 * the chat pages' own wording (chat/index.js renameConversation).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const INDEX = fs.readFileSync(path.join(__dirname, '..', '..', 'index.js'), 'utf8');

test('a Codex conversation Codex will not rename says Codex could not rename it, with Codex\'s reason', () => {
  const body = INDEX.slice(INDEX.indexOf('registerCommand(`${brand.prefix}.renameConversation`'), INDEX.indexOf('registerCommand(`${brand.prefix}.forkConversation`'));
  assert.ok(body.length > 0);
  assert.match(body, /fail\(backend\.engineOf\(id\) === 'codex' \? 'Codex could not rename it' : "Couldn't rename the conversation", e\);/);
  const fail = INDEX.slice(INDEX.indexOf('  const fail = (what, e) => {'), INDEX.indexOf('  const fail = (what, e) => {') + 300);
  assert.match(fail, /`\$\{what\}: \$\{\(e && e\.message\) \|\| e\}`/, 'the reason after a colon');
});
