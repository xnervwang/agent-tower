// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A finished compaction says how it was started and how large the context was before it, when the engine tells
 * (`trigger`, `preTokens` of the compaction event): "Conversation compacted · manual · from 61.2k tokens".
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');

function compaction(...evs) {
  let s = vm.initialState();
  let t = 1000;
  for (const ev of evs) { t += 1000; s = vm.reduce(s, ev, t); }
  return s.items.find((it) => it.kind === 'compaction');
}

test('the trigger and the size before it go on the compaction, with the words for the page', () => {
  const c = compaction({ type: 'compaction', status: 'running' }, { type: 'compaction', status: 'completed', trigger: 'manual', preTokens: 61234, postTokens: 9000 });
  assert.deepEqual([c.status, c.trigger, c.preTokens, c.postTokens, c.detail], ['completed', 'manual', 61234, 9000, 'manual · from 61.2k tokens']);
  const auto = compaction({ type: 'compaction', status: 'completed', trigger: 'auto' });
  assert.deepEqual([auto.trigger, auto.detail, 'preTokens' in auto], ['auto', 'auto', false]);
  const bare = compaction({ type: 'compaction', status: 'completed', trigger: 'sometimes', preTokens: -5 });
  assert.deepEqual(['trigger' in bare, 'detail' in bare], [false, false], 'what the page cannot use is left out');
});

test('the page puts the words after "Conversation compacted"', () => {
  assert.match(PAGE, /item\.status === 'completed' \? `Conversation compacted\$\{item\.detail \? ` \\u00b7 \$\{item\.detail\}` : ''\}`/);
});
