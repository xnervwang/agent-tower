// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat panel's side of a Codex conversation made for the sidebar's empty view (src/host/chat-sidebar.js standby),
 * which has no thread and sends nothing (its standsBy()): the page's first message, with what goes with it, and a goal
 * set on the page go to `startAnew`, which starts a conversation in its place, and not to the conversation; the
 * message shows as sending meanwhile, and one sent before startAnew has answered comes back to the box. When startAnew
 * says no or fails, the words go back to the box and the next message tries again. A conversation that does not stand
 * by, or a page without startAnew, sends as before.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');

const ROOT = path.join(__dirname, '..', '..');

/* A Codex conversation in /w/app that stands by (or not), recording what is sent to it and the goals set on it. */
function codexConversation({ stands = true } = {}) {
  const c = {
    id: '01a20000-0000-7000-8000-00000000aa01', engine: 'codex', cwd: '/w/app', sent: [], goals: [],
    on: () => () => {},
    send: (text, extra) => { c.sent.push({ text, extra }); return Promise.resolve({ type: 'turnEnd', turnId: '', reason: 'error', at: 0, error: { kind: 'unavailable', message: 'no', standby: true } }); },
    abort() {}, setModel: async () => {},
    setGoal: async (g) => { c.goals.push(g); return true; },
    goal: () => null,
    standsBy: () => stands,
  };
  return c;
}
/* A page of `conversation`; startAnew answers with each of `answers` in turn (a Promise to hold it), recording its calls. */
function setup(conversation, { answers = [], withHook = true } = {}) {
  const vscode = createFakeVscode();
  const errors = [];
  vscode.window.showErrorMessage = (m) => { errors.push(String(m)); return Promise.resolve(undefined); };
  const panel = createFakePanel();
  const calls = [];
  const startAnew = (m) => { calls.push(m); return answers.length ? answers.shift() : true; };
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {},
    ...(withHook ? { startAnew } : {}) });
  return { panel, chat, calls, errors };
}
/* Every microtask and timer the panel queued has run. */
const drained = () => new Promise((r) => setImmediate(r));
const drafts = (panel) => panel.posted.filter((m) => m && m.type === 'draft').map((m) => m.text);
const sendingRows = (chat) => chat.state.items.filter((i) => i.kind === 'user' && i.sending && !i.hidden).map((i) => i.text);

test('the first message of a page whose conversation stands by goes to startAnew with what goes with it, not to the conversation', async () => {
  const c = codexConversation();
  let release = null;
  const held = new Promise((r) => { release = r; });
  const { panel, chat, calls } = setup(c, { answers: [held] });
  panel.fromPage({ type: 'ready' });
  const image = { mediaType: 'image/png', data: 'iVBORw0KGgo=', name: 'shot.png' };
  panel.fromPage({ type: 'send', text: 'fix the parser', images: [image] });
  await drained();
  assert.deepEqual(calls.map((m) => [m.text, m.extra.images.map((i) => i.name), m.goal === true]), [['fix the parser', ['shot.png'], false]],
    'startAnew gets the words and the image, as a goal not');
  assert.deepEqual(c.sent, [], 'nothing is sent to the conversation');
  assert.deepEqual(sendingRows(chat), ['fix the parser'], 'the message shows as sending meanwhile');
  panel.fromPage({ type: 'send', text: 'and the lexer' });
  await drained();
  assert.deepEqual([calls.length, drafts(panel)], [1, ['and the lexer']], 'one sent before startAnew answers comes back to the box');
  release(true);
  await drained();
  assert.deepEqual([c.sent, drafts(panel)], [[], ['and the lexer']], 'once it has started the other one, nothing more happens here');
  chat.dispose();
});

test('when startAnew says no or fails, the words go back to the box, the row goes, and the next message tries again', async () => {
  const c = codexConversation();
  const failed = Promise.reject(new Error('Codex did not start'));
  failed.catch(() => {});
  const { panel, chat, calls, errors } = setup(c, { answers: [false, failed] });
  panel.fromPage({ type: 'ready' });
  panel.fromPage({ type: 'send', text: 'first try' });
  await drained();
  assert.deepEqual([drafts(panel), sendingRows(chat)], [['first try'], []], 'no: the words are back in the box and the row is gone');
  panel.fromPage({ type: 'send', text: 'second try' });
  await drained();
  await drained();
  assert.deepEqual([calls.map((m) => m.text), drafts(panel), sendingRows(chat), c.sent], [['first try', 'second try'], ['first try', 'second try'], [], []],
    'a failure does the same');
  assert.deepEqual(errors.filter((m) => /Codex did not start/.test(m)).length, 1, 'and the failure is said');
  chat.dispose();
});

test('a goal set on the page of a conversation that stands by goes to startAnew as its goal', async () => {
  const c = codexConversation();
  const { panel, chat, calls } = setup(c);
  panel.fromPage({ type: 'ready' });
  panel.fromPage({ type: 'setGoal', objective: 'ship the parser' });
  await drained();
  assert.deepEqual([calls.map((m) => [m.text, m.goal]), c.goals], [[['ship the parser', true]], []]);
  chat.dispose();
});

test('a conversation that does not stand by, or a page without startAnew, sends to the conversation as before', async () => {
  const c = codexConversation({ stands: false });
  const a = setup(c);
  a.panel.fromPage({ type: 'ready' });
  a.panel.fromPage({ type: 'send', text: 'hello' });
  await drained();
  assert.deepEqual([a.calls.length, c.sent.map((m) => m.text)], [0, ['hello']]);
  a.chat.dispose();

  const d = codexConversation();
  const b = setup(d, { withHook: false });
  b.panel.fromPage({ type: 'ready' });
  b.panel.fromPage({ type: 'send', text: 'hello' });
  await drained();
  assert.deepEqual(d.sent.map((m) => m.text), ['hello'], 'without startAnew the conversation itself refuses it');
  b.chat.dispose();
});
