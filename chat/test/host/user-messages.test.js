// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The user's messages of a conversation, for its source's userMessages() and the Answer view's list of the answers
 * sent to a question (src/host/user-messages.js): what its engine reads from the conversation's record, else, for an
 * engine that cannot (Antigravity's), the messages of its history while it is open here, page by page. Each agent's
 * source lists 'userMessages' and reads nothing for a conversation not its own or in Restricted Mode.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { userMessagesOf } = require('../../src/host/user-messages');
const { createEngineSource, AGENTS } = require('../../src/host/engine-source');

test('the engine\'s reading of the record comes first', async () => {
  const got = await userMessagesOf('S', { backend: { userMessages: async (id) => [{ id: 'm1', text: `to ${id}`, at: 5 }, { text: 7 }] }, manager: { get: () => null } });
  assert.deepEqual(got, [{ text: 'to S', at: 5 }]);
});

test('an engine that cannot read them leaves the open conversation\'s history, all of its pages', async () => {
  const pages = {
    latest: [{ type: 'earlierHistory', before: 2 }, { type: 'userMessage', text: 'second', at: 20 }, { type: 'userMessage', text: 'a plugin line', synthetic: true, at: 21 }, { type: 'reply', text: 'ok' }],
    2: [{ type: 'userMessage', text: 'first', at: 10 }, { type: 'reply', text: 'hi' }],
  };
  const conversation = { history: async (o) => (o && o.before !== undefined ? pages[o.before] : pages.latest) };
  const backend = { userMessages: async () => { throw new Error('Antigravity cannot do userMessages()'); } };
  assert.deepEqual(await userMessagesOf('S', { backend, manager: { get: (id) => (id === 'S' ? { conversation } : null) } }),
    [{ text: 'first', at: 10 }, { text: 'second', at: 20 }]);
  assert.equal(await userMessagesOf('T', { backend, manager: { get: () => null } }), null, 'and with neither, nothing is known');
});

test('each agent\'s source lists userMessages and reads only its own conversations, only in a trusted workspace', async () => {
  let trusted = true;
  const vscode = {
    Uri: { file: (p) => ({ fsPath: p }) },
    extensions: { getExtension: () => undefined },
    workspace: { get isTrusted() { return trusted; } },
    window: { tabGroups: { activeTabGroup: { activeTab: null }, onDidChangeTabs: () => ({ dispose() {} }) } },
  };
  const asked = [];
  const backend = { listSessions: async () => [], onDidChangeSessions: () => ({ dispose() {} }), engineOf: (id) => (id === 'mine' ? 'codex' : 'claude'),
    userMessages: async (id) => { asked.push(id); return [{ text: 'hello', at: 1 }]; } };
  const manager = { has: () => false, get: () => null, snapshot: () => null, list: () => [], onDidChange: () => ({ dispose() {} }) };
  const made = createEngineSource(AGENTS.find((a) => a.engine === 'codex'), { vscode, log: () => {}, isChatTab: () => false, sessionOfUri: () => '', folders: () => [], backend, manager });
  try {
    const s = made.source;
    assert.ok(s.features.includes('userMessages'));
    assert.deepEqual(await s.userMessages('mine'), [{ text: 'hello', at: 1 }]);
    assert.equal(await s.userMessages('theirs'), null, 'a conversation of another agent is its own source\'s');
    trusted = false;
    assert.equal(await s.userMessages('mine'), null, 'nothing is read in Restricted Mode');
    assert.deepEqual(asked, ['mine']);
  } finally { made.dispose(); }
});
