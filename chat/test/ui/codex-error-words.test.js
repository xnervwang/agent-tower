// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the words of a failed or retried turn in Claude Code and Codex conversations, as their own panels write
 * them: the error's words with no label before them, and on a Codex page no Retrying line under the conversation.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model');

const PAGE = fs.readFileSync(path.join(__dirname, '../../media/chat.js'), 'utf8');

const failed = (engine, error) => {
  let s = vm.initialState();
  if (engine) s = vm.reduce(s, { type: 'ui.agent', engine }, 900);
  s = vm.reduce(s, { type: 'turnStart', turnId: 't1', at: 1000 }, 1000);
  s = vm.reduce(s, { type: 'turnEnd', turnId: 't1', reason: 'error', error, at: 1200 }, 1200);
  return s.items.filter((i) => i.kind === 'notice').pop().text;
};

test('a failed turn in a Codex or Claude Code conversation shows the error with no label', () => {
  const error = { kind: 'unavailable', message: 'Service down.' };
  assert.equal(failed('codex', error), 'Service down.');
  assert.equal(failed('claude', { kind: 'throttled', message: 'API Error: 429' }), 'API Error: 429');
  assert.equal(failed('codex', { kind: 'unavailable', message: '' }), 'The turn failed.', 'an empty message still says the turn failed');
  assert.equal(failed('opencode', error), 'Model unavailable: Service down.', 'OpenCode keeps its labels');
  assert.equal(failed(null, error), 'Model unavailable: Service down.');
});

test('a retry in a Codex conversation carries no label either, and the Codex page writes no Retrying line', () => {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' }, 900);
  s = vm.reduce(s, { type: 'turnStart', turnId: 't1', at: 1000 }, 1000);
  s = vm.reduce(s, { type: 'retry', attempt: 1, waitMs: 0, error: { kind: 'unavailable', message: 'stream disconnected' } }, 1100);
  assert.equal(vm.head(s).retry.error, 'stream disconnected');
  assert.match(PAGE, /const r = AGENT === 'Codex' \? null : head\.retry;\n\s*statusEl\.hidden = head\.status === 'waiting' && !r;\n\s*if \(r\) \{/);
});
