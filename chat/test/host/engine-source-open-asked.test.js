// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude Code and Codex sources' openHere (src/host/engine-source.js): one the backend has not listed or opened is
 * not opened here unasked, as a link with no window of its project goes to Agent Tower's notice first; when the user
 * picks Open Here there (`asked`), it opens.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fake = require('./fake-vscode');

const { vscode } = fake.create();
fake.install(vscode);
const { createEngineSource, AGENTS } = require('../../src/host/engine-source');

const KNOWN = 'c1a0d000-1111-4222-8333-4444dddd0001';
const OTHER = 'c1a0d000-1111-4222-8333-4444dddd0002';

for (const engine of ['claude', 'codex']) {
  test(`${engine}: openHere opens one the backend does not know only when the user asked for it here`, async () => {
    const opened = [];
    const agent = AGENTS.find((a) => a.engine === engine);
    const manager = { has: () => false, get: () => null, snapshot: () => null, list: () => [], panelOf: () => null, onDidChange: () => ({ dispose() {} }) };
    const { source } = createEngineSource(agent, { vscode, manager, restored: () => false,
      backend: { listSessions: async () => [], onDidChangeSessions: () => ({ dispose() {} }), engineOf: (id) => (id === KNOWN ? engine : '') },
      open: async (id) => { opened.push(id); return true; }, isChatTab: () => false, sessionOfUri: () => '', folders: () => [], log: () => {} });
    assert.equal(await source.openHere(KNOWN, { title: 'K', cwd: '/w' }), true, 'one the backend knows opens');
    assert.equal(await source.openHere(OTHER, { title: 'O', cwd: '/x' }), false, 'one it does not know is not opened unasked');
    assert.equal(await source.openHere(OTHER, { title: 'O', cwd: '/x' }, { asked: true }), true, 'asked for here, it opens');
    assert.equal(await source.openHere('../x', {}, { asked: true }), false, 'an id of no conversation does not');
    assert.deepEqual(opened, [KNOWN, OTHER]);
  });
}
