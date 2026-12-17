// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat panel replays a long conversation's history (chat/src/ui/chat-panel.js replay) copying the view's items once
 * for the whole replay, as view-model's reduceAll does, not once for each event, and ends with the items the events
 * reduced one by one give.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const vm = require('../../src/ui/view-model');
const { ChatPanel } = require('../../src/ui/chat-panel');
const pages = require('../../src/host/turn-pages');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
const { history } = require('../../../test/vscode/chat/lib/big-history-events');

const ROOT = path.join(__dirname, '..', '..');

test('the panel replays a long history copying its items once, to the view the events give one by one', () => {
  for (const engine of ['claude', 'codex', 'opencode']) {
    const events = history(engine, { rows: 1500, seed: 3 });
    const vscode = createFakeVscode();
    const panel = createFakePanel();
    const conversation = createFakeConversation({ turns: [] });
    conversation.engine = engine;
    const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {}, history: [] });
    const lists = new Set();
    const dispatch = chat.dispatch.bind(chat);
    chat.dispatch = (ev) => { dispatch(ev); lists.add(chat.state.items); };
    chat.replay(events);
    assert.ok(lists.size <= 3, `${engine}: the items are copied ${lists.size} times for ${events.length} events`);
    /* A Claude Code or OpenCode page is drawn from the latest turns (src/host/turn-pages.js), Codex's from all it is given. */
    const cut = engine === 'codex' ? null : pages.page(events);
    assert.equal(!!cut, engine !== 'codex', `${engine}: drawn from its latest turns`);
    const one = (cut ? cut.shown : events).reduce((s, ev) => vm.reduce(s, ev, 0), vm.reduce(vm.initialState(), { type: 'ui.agent', engine }));
    assert.deepEqual(chat.state.items, one.items, `${engine}: the same items as the events drawn reduced one by one`);
    chat.dispose();
  }
});
