// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat tab and the page of a new OpenCode conversation OpenCode has not named: both show the stand-in title, its
 * first message cut to a title's width, and OpenCode's own title once it comes (new-titles.test.js has the rule).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fake = require('./fake-vscode');

const { vscode, control } = fake.create();
fake.install(vscode);
const { ChatEditorProvider } = require('../../src/host/chat-editor');
const { createSessionManager } = require('../../src/host/session-manager');
const { uriOf } = require('../../src/host/agenttower-source');
const { MAX_WIDTH } = require('../../src/host/title-record');
const { width } = require('../../src/shared/text-width');

const ID = 'ses_1b2c3d4e5f6a7b8c9d0e1f2a3b';
const LONG = 'Why does the nightly export to the reporting bucket stop halfway when the table has more than a million rows?\n'
  + 'It worked last week. Here is the log:\n```\nexport: wrote 512000 rows\n```';

test('a new OpenCode conversation\'s page and tab show its first message cut to a title\'s width, then OpenCode\'s title', async () => {
  let conv = null;
  const manager = createSessionManager({
    info: async (id) => ({ id, title: '', cwd: '/w', status: 'idle' }),
    makeConversation: async () => {
      const listeners = new Set();
      conv = { engine: 'opencode', on: (fn) => { listeners.add(fn); return () => listeners.delete(fn); }, fire: (e) => listeners.forEach((f) => f(e)),
        send() {}, abort() {}, dispose() {} };
      return conv;
    },
  });
  const view = { state: { title: '' }, dispatch(ev) { if (ev.type === 'title') view.state.title = ev.title; }, dispose() {} };
  const provider = new ChatEditorProvider({ manager, show: () => view, focus: () => {}, busy: async () => false, engineOf: () => 'opencode' });
  const panel = control.panel();
  await provider.resolveCustomEditor(provider.openCustomDocument(uriOf(ID)), panel);
  conv.fire({ type: 'userMessage', text: LONG, at: 100 });

  const first = LONG.split('\n')[0];
  assert.notEqual(view.state.title, first, 'the page does not take the whole first line for a title');
  assert.ok(width(view.state.title) <= MAX_WIDTH, `the page's title is at most ${MAX_WIDTH} wide: ${JSON.stringify(view.state.title)}`);
  assert.ok(view.state.title.endsWith('\u2026') && first.startsWith(view.state.title.slice(0, -1).trimEnd()), JSON.stringify(view.state.title));
  assert.ok(panel.title.length <= 25 && first.startsWith(panel.title.replace(/\u2026$/, '').trimEnd()), `the tab: ${JSON.stringify(panel.title)}`);

  conv.fire({ type: 'title', title: 'Nightly export stops' });
  assert.equal(view.state.title, 'Nightly export stops');
  assert.equal(panel.title, 'Nightly export stops');
});
