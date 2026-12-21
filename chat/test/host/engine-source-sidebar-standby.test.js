// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The conversation the chat sidebar makes for its empty view (src/host/engine-source.js sidebarStandby), made ahead of
 * a new conversation the user has not started: while the view holds it with no message, the Claude Code and Codex
 * sources leave it out of the session list's rows (listSessions) and out of the list the Conversations view, the
 * Supervisor panel and Agent Tower's list of every conversation take (listConversations), also when the engine lists
 * it itself, and name it with madeAhead(), for the Supervisor panel, which also has it from the conversation host. A
 * new conversation the user opened in a tab, with no message either, is in both, as is the sidebar's once its first
 * message has made it the user's.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fake = require('./fake-vscode');

const { vscode } = fake.create();
fake.install(vscode);
const { createEngineSource, AGENTS } = require('../../src/host/engine-source');

const SPARE = 'c1a0d000-1111-4222-8333-4444eeee0001';
const TAB = 'c1a0d000-1111-4222-8333-4444eeee0002';

/* A source of `engine` whose window has SPARE (in the sidebar) and TAB open, neither with a message yet; `standby` is
   what the sidebar says of its empty view's conversation, and `listed` the engine's own rows. */
function make(engine, { standby, listed = [] }) {
  const snaps = new Map([SPARE, TAB].map((id) => [id, { sessionId: id, title: '', cwd: '/w', lastActiveAt: 0, activity: 'stopped', running: true }]));
  const manager = { has: (id) => snaps.has(id), get: (id) => (snaps.has(id) ? { conversation: {} } : null), snapshot: (id) => snaps.get(id) || null,
    list: () => [...snaps.values()], ids: () => [...snaps.keys()], panelOf: () => null, onDidChange: () => ({ dispose() {} }) };
  const agent = AGENTS.find((a) => a.engine === engine);
  return createEngineSource(agent, { vscode, manager, restored: () => false, folders: () => [], log: () => {},
    backend: { listSessions: async () => listed, onDidChangeSessions: () => ({ dispose() {} }), engineOf: (id) => ([SPARE, TAB].includes(id) ? engine : '') },
    open: async () => true, isChatTab: () => false, sessionOfUri: () => '', sidebarFront: () => SPARE, sidebarStandby: standby }).source;
}
const ids = (list) => list.map((x) => x.sessionId).sort();

for (const engine of ['claude', 'codex']) {
  test(`${engine}: the sidebar's conversation for its empty view is in neither list before its first message`, async () => {
    const source = make(engine, { standby: () => SPARE });
    assert.deepEqual(ids((await source.listSessions({})).sessions), [TAB], 'the session list has the one in the tab only');
    assert.deepEqual(ids(await source.listConversations()), [TAB], 'and so has the list of every conversation');
  });

  test(`${engine}: left out also when the engine lists it`, async () => {
    const source = make(engine, { standby: () => SPARE, listed: [{ id: SPARE, engine, cwd: '/w', title: '' }, { id: TAB, engine, cwd: '/w', title: '' }] });
    assert.deepEqual(ids((await source.listSessions({})).sessions), [TAB]);
    assert.deepEqual(ids(await source.listConversations()), [TAB]);
  });

  test(`${engine}: listed once the sidebar no longer holds it as its empty view's, and when the sidebar cannot say`, async () => {
    for (const standby of [() => '', undefined, () => { throw new Error('gone'); }]) {
      const source = make(engine, { standby });
      assert.deepEqual(ids((await source.listSessions({})).sessions), [SPARE, TAB].sort());
      assert.deepEqual(ids(await source.listConversations()), [SPARE, TAB].sort());
    }
  });

  test(`${engine}: madeAhead() names it to Agent Tower while the lists leave it out, for the Supervisor panel to leave it out too`, () => {
    const source = make(engine, { standby: () => SPARE });
    assert.equal(source.features.includes('madeAhead'), true);
    assert.deepEqual([source.madeAhead(SPARE), source.madeAhead(TAB), source.madeAhead(''), source.madeAhead(undefined)], [true, false, false, false]);
    for (const standby of [() => '', () => { throw new Error('gone'); }]) assert.equal(make(engine, { standby }).madeAhead(SPARE), false, 'not once the sidebar no longer holds it, nor when it cannot say');
    assert.equal(make(engine, { standby: undefined }).features.includes('madeAhead'), false, 'a source with no sidebar does not offer it');
  });
}
