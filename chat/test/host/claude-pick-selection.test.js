// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the model a Claude Code page's list checks while a model picked from it is being set (src/ui/chat-panel.js
 * setModel, postModels): the list is given to the page with the conversation's choice (modelSelection), which until the
 * pick is set is still the one from before it. A list given meanwhile, as when the program lists other models as it
 * starts, checks the pick; once the pick is set the page is given the list with the conversation's choice as it now is,
 * and a pick that fails has the list check the choice from before it again. Otherwise the list goes on checking Default
 * with the model picked on the button, and a pick of Default after it is taken for a pick of the row in use, which sends
 * nothing.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('../ui/fake-vscode');
const { createFakeConversation } = require('../ui/fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const DEFAULT = 'claude/default';
const SONNET = 'claude/us.anthropic.claude-sonnet-5-5';
/* The model the program runs on for Default. */
const OPUS = 'claude/us.anthropic.claude-opus-5-5';
const MODELS = Object.freeze([
  { id: DEFAULT, name: 'Default', vendor: 'Anthropic', resolvedModel: 'us.anthropic.claude-opus-5-5' },
  { id: SONNET, name: 'Sonnet', vendor: 'Anthropic' },
  { id: OPUS, name: 'Opus', vendor: 'Anthropic' },
]);
/* Once the promises a message started have settled. */
const drained = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r)); };
const later = () => { let resolve, reject; const p = new Promise((y, n) => { resolve = y; reject = n; }); return { p, resolve, reject }; };

/* A Claude Code conversation on Default whose program runs, its picks set only when the check says, and its page. */
async function setup() {
  const vscode = createFakeVscode();
  vscode.workspace.textDocuments = [];
  vscode.window.tabGroups = { all: [], close: async () => {} };
  const panel = createFakePanel();
  const c = createFakeConversation();
  c.engine = 'claude';
  c.id = 'conv-1';
  c.cwd = '/w';
  const s = { chosen: DEFAULT, running: OPUS, set: later() };
  c.modelSelection = () => s.chosen;
  c.getModel = () => s.running;
  c.setModel = (m) => s.set.p.then(() => { s.chosen = m.id; s.running = m.id; });
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation: c, listModels: async () => MODELS.map((m) => ({ ...m })), respond() {} });
  const lists = () => panel.posted.filter((m) => m.type === 'models');
  chat.onMessage({ type: 'ready' });
  await drained();
  return { c, s, chat, lists };
}

test('a list given while a pick is being set checks the pick, and once it is set the conversation\'s choice', async () => {
  const { c, s, chat, lists } = await setup();
  assert.equal(lists().slice(-1)[0].selection, DEFAULT, 'before a pick the list checks Default');
  chat.onMessage({ type: 'setModel', id: SONNET });
  await drained();
  /* The program lists other models while the pick is being set: the pages are given the list again. */
  const before = lists().length;
  c.emit({ type: 'modelsChanged' });
  await drained();
  assert.equal(lists().length > before, true, 'the page is given the list again');
  assert.equal(lists().slice(-1)[0].selection, SONNET, 'and it checks the pick, not the choice from before it');
  s.set.resolve();
  await drained();
  assert.equal(chat.state.model.id, SONNET, 'once the pick is set the conversation is on it');
  assert.equal(lists().slice(-1)[0].selection, SONNET, 'and the list the page was given last checks the conversation\'s choice, the model picked');
});

test('a pick that fails has the list check the conversation\'s choice from before it again', async () => {
  const { s, chat, lists } = await setup();
  chat.onMessage({ type: 'setModel', id: SONNET });
  await drained();
  s.set.reject(new Error('refused'));
  await drained();
  assert.equal(lists().slice(-1)[0].selection, DEFAULT, 'the list checks Default again');
  chat.postModels();
  assert.equal(lists().slice(-1)[0].selection, DEFAULT, 'and a list given later does too');
});
