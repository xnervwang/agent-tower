// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat panel's side of the sidebar's empty view (src/host/chat-sidebar.js standby): while `waitToStart` says so, a
 * Claude Code conversation's program does not start once its page is up. It starts once the user has typed in the box
 * of a folder that is trusted then; in a folder Claude Code would ask about, the page asks once it is up (more in
 * claude-trust-ahead.test.js), and typing brings no box. A page whose conversation has had a message, or whose
 * `waitToStart` no longer says so, starts its program as every page does.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { createTrustGate } = require('../../src/host/claude-folder-trust');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const DIALOG = { title: 'Trust this folder in Claude Code?', detail: '/w/app', trust: 'Trust folder', dontTrust: 'Don’t trust' };

/* A Claude Code conversation in /w/app, trusted or not, recording its program's starts and the messages sent. */
function claudeConversation({ trusted = false } = {}) {
  const c = {
    id: '9d0a5b1e-0000-4000-8000-00000000c3d4', engine: 'claude', cwd: '/w/app', trusted, started: 0, sent: [],
    on: () => () => {},
    send: (text) => { c.sent.push(text); return Promise.resolve(); },
    abort() {}, setModel: async () => {},
    startProgram: async () => { c.started++; },
    folderTrust: async () => ({ directory: '/w/app', root: '', key: '/w/app', trusted: c.trusted, home: false, file: '/h/.claude.json', dialog: DIALOG }),
    trustFolder: async () => { c.trusted = true; return { directory: '/w/app', key: '/w/app', trusted: true, written: true, dialog: DIALOG }; },
  };
  return c;
}
/* A page of `conversation` whose waitToStart() answers `waits.on`; the trust box answers with each of `answers`. */
function setup(conversation, { answers = [], waits = { on: true } } = {}) {
  const vscode = createFakeVscode();
  const asked = [];
  vscode.window.showWarningMessage = (m) => { asked.push(m); return Promise.resolve(answers.shift()); };
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {},
    trustGate: createTrustGate({ vscode }), waitToStart: () => waits.on });
  return { panel, chat, asked, waits, vscode };
}
/* Resolves once obj[name] has been called with arguments `when` accepts, and what it returned has settled. */
function calledOnce(obj, name, when = () => true) {
  const was = obj[name];
  return new Promise((done) => {
    obj[name] = (...args) => { const r = was.apply(obj, args); if (when(...args)) Promise.resolve(r).then(() => done(), () => done()); return r; };
  });
}

test('in a trusted folder the program waits until the user types, then starts', async () => {
  const c = claudeConversation({ trusted: true });
  const { panel, chat, asked } = setup(c);
  panel.fromPage({ type: 'ready' });
  await settle();
  assert.equal(c.started, 0, 'not when the page is up');
  panel.fromPage({ type: 'draftKept', text: '   ' });
  await settle();
  assert.equal(c.started, 0, 'nor for a box of blanks');
  panel.fromPage({ type: 'draftKept', text: 'fix the' });
  await settle();
  assert.deepEqual([c.started, asked.length], [1, 0], 'typing starts it, and nothing is asked');
  panel.fromPage({ type: 'draftKept', text: 'fix the parser' });
  await settle();
  assert.equal(c.started, 1, 'once');
  chat.dispose();
});

test('in a folder Claude Code would ask about, the page asks once it is up; typing then asks nothing, and the message goes', async () => {
  const c = claudeConversation();
  const { panel, chat, asked, vscode } = setup(c, { answers: ['Trust folder'] });
  const boxed = calledOnce(vscode.window, 'showWarningMessage');
  const answered = calledOnce(panel.webview, 'postMessage', (m) => m && m.type === 'folderTrust' && m.trusted === true);
  panel.fromPage({ type: 'ready' });
  await boxed;
  await answered;
  assert.deepEqual([asked, c.started], [[DIALOG.title], 0], 'asked before any word is typed; the program still waits');
  const started = calledOnce(c, 'startProgram');
  panel.fromPage({ type: 'draftKept', text: 'hello' });
  await started;
  assert.deepEqual([c.started, asked.length], [1, 1], 'typing starts it, and no box comes up under the user\'s keys');
  const sent = calledOnce(c, 'send');
  panel.fromPage({ type: 'send', text: 'hello' });
  await sent;
  assert.deepEqual([asked.length, c.sent], [1, ['hello']], 'the message goes without another box');
  chat.dispose();
});

test('a page that no longer waits, or whose conversation has had a message, starts its program once it is up', async () => {
  const c = claudeConversation({ trusted: true });
  const { panel, chat, waits } = setup(c);
  panel.fromPage({ type: 'ready' });
  await settle();
  assert.equal(c.started, 0);
  waits.on = false;
  panel.fromPage({ type: 'ready' });
  await settle();
  assert.equal(c.started, 1, 'no longer the empty view\'s: as every page');
  chat.dispose();

  const d = claudeConversation({ trusted: true });
  const again = setup(d);
  again.panel.fromPage({ type: 'ready' });
  again.panel.fromPage({ type: 'send', text: 'hello' });
  await settle();
  assert.deepEqual(d.sent, ['hello']);
  assert.ok(again.chat.state.items.length > 0, 'the message is on the page');
  again.panel.fromPage({ type: 'ready' });
  await settle();
  assert.equal(d.started, 1, 'a page loaded again after a message starts it');
  again.chat.dispose();
});

test('without waitToStart the program starts once the page is up, as before', async () => {
  const c = claudeConversation({ trusted: true });
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation: c, listModels: async () => [], respond: () => {}, trustGate: createTrustGate({ vscode }) });
  panel.fromPage({ type: 'ready' });
  await settle();
  assert.equal(c.started, 1);
  chat.dispose();
});
