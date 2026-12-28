// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * src/host/session-source.js: a row the conversation host keeps open is `live` (Agent Tower's docs/protocol.md,
 * Session), whatever it does now, so that the session list does not count it closed once its tab closes.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createSessionSource } = require('../../src/host/session-source');

const rec = (id) => ({ id, title: `Title ${id}`, cwd: '/w/p', parentId: '', createdAt: 100, lastActiveAt: 300, lastReplyAt: 300, viewedAt: 0,
  archivedAt: 0, busy: false, cost: 0, tokens: { input: 0, output: 0, reasoning: 0, cacheRead: 0, cacheWrite: 0 }, model: '', outcome: '' });

function sourceOf({ records, hosted, here = {} }) {
  return createSessionSource({
    index: { list: async () => records, all: async () => records, stamp: async () => 's1' },
    elsewhere: { scan: async () => ({ at: 1, procs: [], tabs: new Map(), active: new Set() }), placesOf: () => [], kindOf: () => 'user', noteRuns: () => ({}) },
    manager: { has: (id) => id in here, snapshot: (id) => here[id] || null },
    ours: () => false, holder: () => null, otherWindows: async () => [],
    ...(hosted ? { hosted } : {}),
    open: async () => true, create: async () => 'ses_new', canRename: () => true, rename: async () => {}, remove: async () => {},
    canFork: () => false, fork: async () => {}, markViewed: async () => {}, stats: async () => ({ cost: 0 }),
    commands: {}, now: () => 1000, setInterval: () => 0, clearInterval: () => {}, platform: 'linux',
  });
}

test('a row the conversation host keeps open is live, also stopped; the others and rows with no host are not', async () => {
  const records = [rec('ses_run'), rec('ses_idle'), rec('ses_gone')];
  const source = sourceOf({ records, hosted: async () => [{ id: 'ses_run', state: 'working' }, { id: 'ses_idle', state: 'stopped' }] });
  const by = Object.fromEntries((await source.listSessions({ folders: ['/w/p'] })).sessions.map((s) => [s.sessionId, s]));
  assert.deepEqual([by.ses_run.live, by.ses_run.activity, by.ses_idle.live, by.ses_idle.activity, by.ses_gone.live],
    [true, 'working', true, 'stopped', undefined]);
  const none = sourceOf({ records });
  assert.equal((await none.listSessions({ folders: ['/w/p'] })).sessions.some((s) => 'live' in s), false, 'no host, no live');
  const failing = sourceOf({ records, hosted: async () => { throw new Error('no host'); } });
  assert.equal((await failing.listSessions({ folders: ['/w/p'] })).sessions.some((s) => 'live' in s), false, 'a host that cannot be read, no live');
});

test('a row the conversation host keeps open with no page of it here is open in the background process, as a Claude Code or Codex row is', async () => {
  const records = [rec('ses_run'), rec('ses_idle'), rec('ses_page'), rec('ses_gone')];
  const here = { ses_page: { title: 'Page', lastUserAt: 0, lastReplyAt: 0 } };
  const source = sourceOf({ records, here, hosted: async () => [{ id: 'ses_run', state: 'working' }, { id: 'ses_idle', state: 'stopped' }, { id: 'ses_page', state: 'stopped' }] });
  const by = Object.fromEntries((await source.listSessions({ folders: ['/w/p'] })).sessions.map((s) => [s.sessionId, s]));
  const place = (id) => (by[id].elsewhere || []).map((e) => [e.kind, e.label, e.running, e.background === true]);
  assert.deepEqual([place('ses_run'), place('ses_idle'), place('ses_page'), place('ses_gone')],
    [[['other', 'the Agent Tower background process', true, true]], [['other', 'the Agent Tower background process', false, true]], [], []],
    'held by the host alone, it is open there, so that a temporary one is not taken for closed; one with a page here, or not held, has no such place');
});
