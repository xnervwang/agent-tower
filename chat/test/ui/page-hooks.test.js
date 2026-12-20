// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * media/chat.js asks the page's own parts (codex-chat.js, opencode-chat.js, claude-chat.js) for hooks through one list
 * and one function that it declares once, PAGE_PARTS and hook(name); each part puts itself in the list by a line of its
 * own where it is made. A second declaration of either would stop the whole script with a SyntaxError although git
 * merges it in without a conflict, so this pins one of each, the form and order of the lines that fill the list, and
 * what hook() gives.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const chatText = require('./page-text');

const SRC = chatText.script();
const LIST = '\n  const PAGE_PARTS = [];\n';
const HOOK = '\n  function hook(name) {\n';

test('chat.js declares the list of the page\'s parts and hook() once, before the Codex page\'s log is made', () => {
  assert.equal(SRC.split(LIST).length, 2, 'one PAGE_PARTS');
  assert.equal(SRC.split(HOOK).length, 2, 'one hook()');
  assert.equal((SRC.match(/\bPAGE_PARTS\s*=(?!=)/g) || []).length, 1, 'set nowhere else');
  assert.equal((SRC.match(/\bfunction hook\b|\b(?:const|let|var) hook\b/g) || []).length, 1, 'no other hook declared');
  const at = SRC.indexOf(LIST);
  assert.ok(at > SRC.lastIndexOf('\n(function () {\n') && at < SRC.indexOf('\n  const CT = '), 'in the page\'s closure of chat.js, before CT');
  assert.ok(SRC.indexOf(HOOK) > at, 'hook() after the list');
});

test('each part goes in by one line of its own, at most once, OpenCode\'s before Claude Code\'s', () => {
  const lines = SRC.split('\n').filter((l) => /\bPAGE_PARTS\.(?:push|unshift|splice)\(/.test(l));
  for (const l of lines) assert.match(l, /^ {2}if \((CXK|OCK|CLK)\) PAGE_PARTS\.push\(\1\);$/, `${l} (and no comment writes that line out)`);
  const at = (k) => lines.findIndex((l) => l.includes(`(${k})`));
  for (const k of ['CXK', 'OCK', 'CLK']) assert.ok(lines.filter((l) => l.includes(`(${k})`)).length <= 1, `${k} once at most`);
  if (at('OCK') >= 0 && at('CLK') >= 0) assert.ok(at('OCK') < at('CLK'), 'an OpenCode page asks its own part before the panel look\'s');
});

test('hook() gives the function of the first part that has it, and null when none has', () => {
  const from = SRC.indexOf(LIST);
  const to = SRC.indexOf('\n  }\n', SRC.indexOf(HOOK, from)) + 4;
  const { PAGE_PARTS, hook } = new Function(`${SRC.slice(from, to)}\nreturn { PAGE_PARTS, hook };`)();
  assert.equal(hook('markTip'), null, 'no part: every call keeps the shared way');
  const own = { markTip: () => 'own', words: 'not a function' };
  const look = { markTip: () => 'look', words: () => 'look words', only: () => 'look only' };
  PAGE_PARTS.push(own, look);
  assert.equal(hook('markTip')(), 'own', 'the page\'s own part first');
  assert.equal(hook('words')(), 'look words', 'a part\'s value that is no function is passed over');
  assert.equal(hook('only')(), 'look only');
  assert.equal(hook('none'), null);
});
