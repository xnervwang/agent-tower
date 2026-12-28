// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * message-tool.js, the Node form of message-tool.py, with a stand-in messaging.js: what it passes to
 * request_message() and describe(), what it says for a request it cannot read, and its exit status, run in this
 * process and started as a program.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { sandbox } = require('./node-script-sandbox');

const SID = 'ses_df3c20000ffeFakeSession016';
const UNREAD = 'The tool could not read its request, so nothing was done.\n';
const MESSAGING = `
exports.request_message = (...args) => { record('request_message', ...args); return { answer: 'given' }; };
exports.describe = (...args) => { record('describe', ...args); return 'DESCRIBED'; };
`;

test('a list or a send goes to request_message() as the tool gave it, and its answer to describe()', (t) => {
  const box = sandbox(t, 'message-tool.js', { 'messaging.js': MESSAGING });
  const send = box.run([], JSON.stringify({ kind: 'send', session: SID, to: `claude-code:${SID}`, text: '  Please rebase.\n' }));
  assert.deepEqual(send, { code: 0, out: 'DESCRIBED\n', err: '' });
  assert.deepEqual(box.calls(), [
    ['request_message', 'send', SID, { to: `claude-code:${SID}`, text: '  Please rebase.\n', via: 'tool' }],
    ['describe', { answer: 'given' }, 'message_conversation to %s'],
  ]);
  /* A missing session is None; a missing or false `to` and `text` are "", a true one is passed on as it is. */
  assert.equal(box.run([], JSON.stringify({ kind: 'list' })).code, 0);
  assert.deepEqual(box.calls()[0], ['request_message', 'list', null, { to: '', text: '', via: 'tool' }]);
  assert.equal(box.run([], JSON.stringify({ kind: 'send', session: SID, to: [], text: 0 })).code, 0);
  assert.deepEqual(box.calls()[0], ['request_message', 'send', SID, { to: '', text: '', via: 'tool' }]);
  assert.equal(box.run([], JSON.stringify({ kind: 'send', session: 7, to: 'k', text: { a: 1 } })).code, 0);
  assert.deepEqual(box.calls()[0], ['request_message', 'send', 7, { to: 'k', text: { a: 1 }, via: 'tool' }]);
});

test('a request it cannot read is said to be unread, with status 2, and nothing is asked', (t) => {
  const box = sandbox(t, 'message-tool.js', { 'messaging.js': MESSAGING });
  for (const input of ['', 'not json', '{"kind": "send"', '[]', '"send"', 'null', '{"kind": "delete"}', '{"kind": ["send"]}', '{}', '\ufeff{"kind": "list"}']) {
    assert.deepEqual(box.run([], input), { code: 2, out: UNREAD, err: '' }, input);
  }
  assert.deepEqual(box.calls(), []);
});

test('started as a program it writes its answer and exits with its status', (t) => {
  const box = sandbox(t, 'message-tool.js', { 'messaging.js': MESSAGING });
  assert.deepEqual(box.spawn([], JSON.stringify({ kind: 'list', session: SID })), { code: 0, out: 'DESCRIBED\n', err: '' });
  assert.deepEqual(box.spawn([], 'nope'), { code: 2, out: UNREAD, err: '' });
  assert.deepEqual(box.calls().map((c) => c[0]), ['request_message', 'describe']);
});
