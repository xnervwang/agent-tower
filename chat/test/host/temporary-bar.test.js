// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The bar a temporary conversation's page has at its top (chat-editor.js retitle, deps.temporaryMinutes): the page of
 * its tab, or of the sidebar, which is given the same way, is told the minutes after its close that the conversation
 * is deleted, and 0 once it is temporary no more. The conversation and its id are made up.
 */
const test = require('node:test');
const assert = require('node:assert');
const fake = require('./fake-vscode');

const { vscode, control } = fake.create();
fake.install(vscode);
const { ChatEditorProvider } = require('../../src/host/chat-editor');
const { createSessionManager } = require('../../src/host/session-manager');
const { uriOf } = require('../../src/host/agenttower-source');

const A = '3f2b6c1e-0000-4000-8000-0000000000e1';
const tick = () => new Promise((r) => setImmediate(r));

test('the page of a temporary conversation is told when it is deleted, and told again once it is temporary no more', async () => {
  const manager = createSessionManager({
    info: async (id) => ({ id, title: 'Scratch question', cwd: '/w', status: 'idle' }),
    makeConversation: async () => ({ on: () => () => {}, send() {}, abort() {}, dispose() {} }),
  });
  let minutes = 10;
  const looks = [];
  const told = [];
  const provider = new ChatEditorProvider({
    manager,
    show: (panel, entry) => ({ panel, entry, dispose() {}, setTemporary: (n) => told.push(n) }),
    focus: () => {},
    busy: async () => false,
    temporaryMinutes: (id) => (id === A ? minutes : 0),
    onDidChangeLook: (fn) => { looks.push(fn); return { dispose() {} }; },
  });
  const panel = control.panel();
  await provider.resolveCustomEditor(provider.openCustomDocument(uriOf(A)), panel);
  for (let i = 0; i < 10 && !told.length; i++) await tick();
  assert.deepStrictEqual(told.slice(-1), [10], 'its page is told it is deleted 10 minutes after it is closed');
  minutes = 0;
  for (const fn of looks) fn();
  assert.deepStrictEqual(told.slice(-1), [0], 'kept, it is told it is temporary no more');
});
