// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A row that asks the same words again, later, is asking a new question: the Answer view drops what it said about the
 * answer to the earlier asking, as it does when the words change, whether the tree's next pass brings the new time or
 * the reader opens the question again. An answer still on its way to those words keeps its outcome, since it answers
 * them as they are asked now.
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const { AnswerView } = require(path.join(root, 'src', 'answer-view.js'));
  const posted = [];
  const v = new AnswerView({ send() {}, open() {}, age: () => '1m', clock: () => '10:00' });
  v.setLanguage('en');
  v.resolveWebviewView({ webview: { options: {}, html: '', postMessage: (m) => posted.push(m), onDidReceiveMessage() {} }, onDidDispose() {} });
  const last = () => posted.filter((m) => m.type === 'show').slice(-1)[0];
  const q = { sourceId: 'codex', sessionId: 'S', row: '1', rowTitle: 'Pick the branch', question: 'Main or hotfix?', since: 1000, running: true };
  const at = (since) => (k) => Object.assign({}, q, { key: k, since });
  v.show(q);
  const key = v.current.key;
  const sent = () => { const ticket = v.begin(key); v.setState(key, { kind: 'submitted' }, ticket); };

  sent();
  v.revise(at(1000));
  eq([v.states.has(key), last().status], [true, 'Sent at 10:00.'], 'a pass that finds the row asking as it did keeps the line saying when the answer was sent');

  v.revise(at(5000));
  eq([v.states.has(key), last().status, last().can], [false, '', true],
    'the same words asked again later are a new question: the line about the last answer goes, and the box takes an answer');

  sent();
  v.show(Object.assign({}, q, { since: 9000 }));
  eq([v.states.has(key), last().status], [false, ''], 'so it goes too when the question, asked again, is opened from the tree');

  v.show(Object.assign({}, q, { since: 9000 }));
  sent();
  v.show(Object.assign({}, q, { since: 9000 }));
  eq([v.states.has(key), last().status], [true, 'Sent at 10:00.'], 'opening it again while it is asked as before keeps the line');

  const ticket = v.begin(key);
  v.revise(at(12000));
  eq([v.sending(key), v.holds(key, ticket)], [true, true], 'an answer on its way when the same words are asked again keeps its place');
  v.setState(key, { kind: 'submitted' }, ticket);
  v.revise(at(12000));
  eq([v.states.has(key), last().status], [true, 'Sent at 10:00.'], 'and once it arrives the view says when it was sent, and keeps saying so on the next pass');

  v.revise((k) => Object.assign({}, q, { key: k, since: 12000, question: 'Squash first?' }));
  eq([v.states.has(key), last().status], [false, ''], 'other words at the same time are still another question');
};
