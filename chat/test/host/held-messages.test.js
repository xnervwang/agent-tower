// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A message held behind the running turn (userMessage `held`) has not reached the conversation yet: what follows a
 * conversation's events outside its page takes it in only once a turn takes it up, when the same message comes again
 * without `held`. The latest reply file, the messages a supervisor's checks read as typed, and whose turn it is.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { createReplyState } = require('../../src/host/reply-file');
const { createTurnOwner } = require('../../src/host/turn-owner');
const { createLastTyped } = require(path.join(__dirname, '..', '..', '..', 'src', 'supervisors', 'typed.js'));

test('the reply file keeps the reply of the running turn and says the held message once it is taken up', () => {
  const r = createReplyState();
  r.take({ type: 'userMessage', text: 'first', at: 1 });
  r.take({ type: 'text', delta: 'Working on it' });
  r.take({ type: 'userMessage', text: 'second', at: 2, held: true, messageId: 'u1' });
  r.take({ type: 'text', delta: ' still.' });
  assert.deepEqual([r.state.said.map((x) => x.text), r.state.reply, r.state.lastUserAt], [['first'], 'Working on it still.', 1]);
  r.take({ type: 'userMessage', text: 'second', at: 5, messageId: 'u1' });
  assert.deepEqual([r.state.said.map((x) => x.text), r.state.lastUserAt], [['first', 'second'], 5]);
});

test('a held message is typed once, when it is taken up', () => {
  let listener = null;
  const typed = createLastTyped({ onEvent: (fn) => { listener = fn; return { dispose() {} }; } });
  try {
    listener({ key: 'k', ev: { type: 'userMessage', text: 'held words', at: 1000, held: true, messageId: 'u1' } });
    assert.equal(typed.of('k'), null);
    listener({ key: 'k', ev: { type: 'userMessage', text: 'held words', at: 3000, messageId: 'u1' } });
    assert.deepEqual(typed.of('k'), { text: 'held words', at: 3000 });
  } finally { typed.dispose(); }
});

test('a held message does not make the running turn the user\'s', () => {
  const o = createTurnOwner();
  o.event({ type: 'turnStart' });
  o.event({ type: 'userMessage', text: 'x', synthetic: true, origin: 'peer' });
  assert.equal(o.event({ type: 'userMessage', text: 'mine', held: true, messageId: 'u1' }), '');
  o.event({ type: 'turnEnd' });
  assert.equal(o.byUser(), false);
});
