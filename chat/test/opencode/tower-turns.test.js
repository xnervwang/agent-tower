// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* The first lines of the two turns Agent Tower starts in an OpenCode conversation (src/opencode/tower-turns.js) are the
   ones the chat page and the turn's owner know, so that neither turn counts as the user's. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { WAKEUP_PREFIX, NOTICE_HEAD, isWakeup, isTowerNotice, isTowerTurn } = require('../../src/opencode/tower-turns');
const vm = require('../../src/ui/view-model');
const { messageOwner, WAKEUP_HEAD } = require('../../src/host/turn-owner');

test('a wake-up\'s first line is the one the page draws as a wake-up and the turn owner takes as not the user\'s', () => {
  assert.equal(vm.WAKEUP_LINE.test(`${WAKEUP_PREFIX}Check the build.`), true);
  assert.equal(WAKEUP_PREFIX.startsWith(WAKEUP_HEAD), true);
  assert.equal(messageOwner({ type: 'userMessage', text: `${WAKEUP_PREFIX}Check the build.` }), 'other');
  const st = vm.reduceAll([{ type: 'turnStart', turnId: 't1', at: 1 }, { type: 'userMessage', text: `${WAKEUP_PREFIX}Check the build.`, at: 1 }], vm.initialState());
  const item = st.items.find((it) => it.kind === 'user');
  assert.deepEqual([item.wakeup, item.text], [true, 'Check the build.']);
});

test('the notice head is the other engines\' word for a notice of Agent Tower\'s', () => {
  const text = `${NOTICE_HEAD} No longer running: a command this conversation left running detached.`;
  assert.equal(isTowerNotice(text), true);
  assert.equal(isTowerNotice(`  ${text}`), true);
  assert.equal(isWakeup(text), false);
  assert.equal(isTowerTurn(text) && isTowerTurn(`${WAKEUP_PREFIX}x`) && isWakeup(`${WAKEUP_PREFIX.replace('\n', '\r\n')}x`), true);
  assert.equal(isTowerTurn('Please check the build.'), false);
  assert.equal(isTowerTurn(undefined), false);
});
