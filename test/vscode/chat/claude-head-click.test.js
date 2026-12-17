// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Checks what the window step of a click on a call row's head (lib/claude-head-click.js) takes from the page and the
   stand-in program: the OpenCode turn it posts draws one edit with a change to count, done before the turn ends; the
   Claude Code turn it plays (helper/stand-in-turns/claude-row-carets.js) declines, fails and makes an Edit in a folder
   of its own, so that each row has a folder to click, and asks for a command; the page's own pointer it wants is the
   one the page's sheet gives such a head; and the steps that clicked a row's name to fold it now click the row's
   button. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const HC = require('./lib/claude-head-click');
const TURN = require('./helper/stand-in-turns/claude-row-carets');

const LIB = path.join(__dirname, 'lib');
const MEDIA = path.join(__dirname, '..', '..', '..', 'chat', 'media');

test('the OpenCode turn makes one edit, with its result, between the message and the reply, and ends', () => {
  const v = HC.viewOf(Date.now());
  const kinds = v.items.map((i) => i.kind);
  assert.deepEqual(kinds.slice(0, 3), ['user', 'tool', 'text'], JSON.stringify(kinds));
  const call = v.items[1];
  assert.equal(call.name, 'edit');
  assert.equal(call.state, 'done');
  assert.equal(path.posix.basename(call.summary), 'limits.js');
  assert.match(call.input, /const LIMIT = 10;[\s\S]*const LIMIT = 12;/);
  assert.equal(v.items[2].text, 'The limit is 12.');
});

test('the Claude Code turn\'s Edits are in a folder of their own, and the command waits on its request', () => {
  for (const e of [TURN.DECLINED, TURN.FAILED, TURN.DONE]) assert.equal(path.posix.dirname(e.file), 'carets', e.file);
  assert.equal(new Set([TURN.DECLINED, TURN.FAILED, TURN.DONE].map((e) => path.posix.basename(e.file))).size, 3);
  assert.ok(TURN.BASH.command && TURN.END);
});

test('the pointer the step wants over such a head is the one the page\'s sheet gives it', () => {
  const sheet = fs.readFileSync(path.join(MEDIA, 'claude-ended-fold.css'), 'utf8');
  assert.match(sheet, new RegExp(`\\.tool-head\\.state-folds \\{\\s*cursor: ${HC.OWN};\\s*\\}`));
  assert.match(sheet, new RegExp(`\\.tool-head\\.state-folds > \\.tool-state\\.ended-fold \\{\\s*cursor: ${HC.HAND};\\s*\\}`));
});

test('the steps that shut an Edit\'s row with a click now click its count, the row\'s one button, not its name', () => {
  const src = (n) => fs.readFileSync(path.join(LIB, n), 'utf8');
  for (const n of ['claude-row-folds.js', 'claude-row-answered.js']) {
    assert.match(src(n), /await C\.tap\(f, nameOf\('Edit'\)\);\n\s*await C\.tap\(f, countOf\('Edit'\)\);/, `${n}: the name, then the count`);
  }
  assert.match(src('claude-row-waits.js'), /await C\.tap\(f, HEAD_NAME\);\n\s*await C\.tap\(f, COUNT\);/);
  assert.doesNotMatch(src('claude-folded-open-diff.js'), /C\.tap\(f, `\$\{headOf\('Edit'\)\} \.tool-name`\)/);
  assert.doesNotMatch(src('claude-find-rest.js'), /data-test-find-head="list"\] \.tool-name/);
});
