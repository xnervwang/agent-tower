// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A message the chat page's box sends is told to the record of the answers sent from Agent Tower's Answer view
 * (`answerMarks`, src/answer-log.js), with this conversation and whether a source id names it, so that an answer the
 * Answer view left in the box is listed as sent once it goes from there; one that comes back to the box unsent is
 * taken back. With the record itself, in a folder of its own: the page writes a file of its own naming the answer, and
 * the answer's file is left as it was.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const ui = require('./fake-vscode');
const L = require('../../../src/answer-log');

const ROOT = path.join(__dirname, '..', '..');
const ID = '3f2b6c1e-0000-4000-8000-0000000000b1';
const ANSWER = 'My answer to row 1 ("Main or hotfix?"):\nFrom main.';

function panel(answerMarks, sendResult) {
  const vscode = ui.createFakeVscode();
  const fakePanel = ui.createFakePanel();
  const sent = [];
  const conv = { id: ID, engine: 'claude', on() { return () => {}; }, send(text) { sent.push(text); return Promise.resolve(sendResult); },
    abort() {}, setModel: async () => {}, setOption: async () => {}, dispose() {} };
  const chat = new ChatPanel({ vscode, panel: fakePanel, extensionUri: ui.Uri.file(ROOT), conversation: conv, listModels: async () => [], respond() {}, answerMarks });
  fakePanel.fromPage({ type: 'ready' });
  return { chat, sent };
}
const settle = () => new Promise((r) => setTimeout(r, 50));

test('each message the box sends is told to the record with this conversation, and a source id that names it', async () => {
  const told = [];
  const marks = { sent: (id, ok, text) => { told.push({ id, text, own: ok('claude'), other: ok('codex') }); return null; }, unsent() {} };
  const { chat, sent } = panel(marks, { type: 'turnEnd', reason: 'done' });
  chat.onMessage({ type: 'send', text: ANSWER });
  await settle();
  assert.deepEqual(sent, [ANSWER]);
  assert.deepEqual(told, [{ id: ID, text: ANSWER, own: true, other: false }]);
  chat.dispose();
});

test('one that comes back to the box unsent is taken back; one that went is not', async () => {
  const unsent = [];
  const marks = { sent: (id, ok, text) => Promise.resolve({ id: 'kz0abc12-0123abcd', text }), unsent: (m) => unsent.push(m.text) };
  const lost = panel(marks, null);
  lost.chat.onMessage({ type: 'send', text: ANSWER });
  await settle();
  assert.deepEqual(unsent, [ANSWER], 'a message the conversation did not take');
  lost.chat.dispose();
  const went = panel(marks, { type: 'turnEnd', reason: 'done' });
  went.chat.onMessage({ type: 'send', text: ANSWER });
  await settle();
  assert.deepEqual(unsent, [ANSWER], 'nothing more for one that went');
  went.chat.dispose();
});

test('with the record: the page marks the answer left in its box, in a file of its own, and leaves the answer\'s file alone', async () => {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'answer-box-')), 'answer-log');
  fs.mkdirSync(dir, { recursive: true });
  const at = Date.now() - 60e3;
  const entry = { format: 1, id: `${at.toString(36)}-0a1b2c3d`, window: 'win-answer', sourceId: 'claude', sessionId: ID, row: '1', question: 'Main or hotfix?',
    since: at - 1000, text: 'From main.', at, kind: 'drafted', reason: '', done: at + 500 };
  const file = path.join(dir, entry.id + '.json');
  fs.writeFileSync(file, JSON.stringify(entry));
  const before = fs.readFileSync(file, 'utf8');
  const marks = { sent: (id, ok, text) => (L.looksLikeAnswer(text) ? L.markSent(dir, { sessionId: id, sourceOk: ok, text, window: 'win-page' }) : null),
    unsent: (m) => L.unmark(dir, m) };
  const { chat } = panel(marks, { type: 'turnEnd', reason: 'done' });
  chat.onMessage({ type: 'send', text: 'Something else.' });
  chat.onMessage({ type: 'send', text: ANSWER });
  let said = [];
  for (let i = 0; i < 40 && !said.length; i++) {
    await settle();
    said = fs.readdirSync(dir).filter((n) => n.endsWith('.sent.json')).map((n) => JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')));
  }
  assert.deepEqual(said.map((m) => [m.entry, m.sourceId, m.sessionId, m.edited, m.window]), [[entry.id, 'claude', ID, false, 'win-page']]);
  assert.equal(fs.readFileSync(file, 'utf8'), before);
  const reader = new L.AnswerLog({ windowId: 'win-other' });
  reader.open(dir);
  assert.deepEqual(reader.answersOf({ sourceId: 'claude', sessionId: ID, row: '1', question: 'Main or hotfix?', since: at - 1000 }).map((a) => a.kind), ['sentFromBox']);
  chat.dispose();
  fs.rmSync(path.dirname(dir), { recursive: true, force: true });
});
