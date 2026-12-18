// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The messages sent in Codex conversations, for Up on a Codex page with no message of its own (src/host/codex-prompt-history.js). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { createPromptHistory, withPrompt, typed, KEY, MAX } = require('../../src/host/codex-prompt-history');

const memoOf = () => { const m = new Map(); return { get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { m.set(k, v); }, m }; };

test('the messages typed in any Codex conversation are kept in the global state, the latest last', async () => {
  const memo = memoOf();
  const one = createPromptHistory({ memo });
  const two = createPromptHistory({ memo });
  one.record('Fix the parser');
  two.record('Add a test');
  two.record('Add a test');
  one.record('   ');
  await Promise.resolve();
  assert.deepEqual(two.list(), ['Fix the parser', 'Add a test'], 'every page reads the one list; the same message twice in a row is kept once, a blank one not at all');
  assert.equal(KEY, 'agentTower.chat.codexPromptHistory');
  assert.deepEqual(createPromptHistory({ memo: null }).list(), [], 'without a global state nothing is kept');
});

test('at most MAX are kept, and only what the user typed', () => {
  let list = [];
  for (let n = 0; n < MAX + 5; n++) list = withPrompt(list, `m${n}`);
  assert.deepEqual([list.length, list[0], list[list.length - 1]], [MAX, 'm5', `m${MAX + 4}`]);
  assert.equal(typed({ type: 'userMessage', text: 'hi' }), true);
  for (const extra of [{ synthetic: true }, { sender: { id: 'x' } }, { supervisor: { id: 'y' } }, { wakeup: true }]) {
    assert.equal(typed({ type: 'userMessage', text: 'hi', ...extra }), false, JSON.stringify(extra));
  }
  assert.equal(typed({ type: 'text', text: 'hi' }), false);
});

test('Up on a Codex page with no message of its own brings back the kept messages; on a page with messages of its own, it brings back those', () => {
  const page = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
  assert.match(page, /const before = none && AGENT === 'Codex' && CH && typeof CH\.prompts === 'function' \? CH\.prompts\(\) : \[\];\n\s*return before\.length \? \[\.\.\.before, \.\.\.ownTexts\(\)\]\.slice\(-200\) : ownTexts\(\);/);
  const chrome = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'host', 'codex-chrome.js'), 'utf8');
  const index = fs.readFileSync(path.join(__dirname, '..', '..', 'index.js'), 'utf8');
  assert.match(index, /if \(\(inner\.engine \|\| 'opencode'\) === 'codex'\) conv\.on\(\(ev\) => \{ if \(typedPrompt\(ev\)\) codexPrompts\.record\(ev\.text\); \}\);/,
    'each message typed in a Codex conversation is recorded as the window hears it, the first message of a new conversation included');
  assert.match(chrome, /if \(typedPrompt\(ev\)\) Promise\.resolve\(\)\.then\(sendPrompts\);/, 'each typed message sends the page the list again');
  assert.match(chrome, /sendTurnExtras\(\);\n\s*sendPrompts\(\);/, 'the page gets the list when it loads');
});
