// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A window's session table for the supervisors (src/supervisors/window.js) has a conversation that only the
 * conversation host runs, no window showing it, from the host's list (src/agent-host/alive.js list()): an Antigravity
 * one is keyed antigravity:<session id> and labelled Antigravity, beside a Codex and a Claude Code one labelled as
 * before. The host's list is a stand-in here, so what alive.js reads of the host's state file is not part of this.
 */
const path = require('path');
const { boot } = require('../boot');

const AGID = 'c3d4e5f6-0718-4293-a4b5-c6d7e8f90a1b', CXID = 'Thread0064va', CCID = '64a00000-0000-4000-8000-0000000000a1';

module.exports = async ({ eq, tmp, root, wait }) => {
  const aliveFile = path.join(root, 'src', 'agent-host', 'alive.js');
  const row = (sourceId, sessionId, engine, title) => ({ sourceId, sessionId, engine, state: 'working', attached: 0, title, cwd: '/w', lastActiveAt: 5 });
  const rows = [row('antigravity', AGID, 'antigravity', 'Port the parser'), row('codex', CXID, 'codex', 'Night build'), row('claude-code', CCID, 'claude', 'Docs pass')];
  const stand = () => ({
    has: (sourceId, sessionId) => rows.some((r) => r.sourceId === sourceId && r.sessionId === sessionId),
    engineOf: (sessionId) => (rows.find((r) => r.sessionId === sessionId) || {}).engine || '',
    list: () => rows.map((r) => ({ ...r })),
  });
  let alive = null, real = null, views = null;
  const b = boot(root, tmp, { config: { 'agentTower.notifications.enabled': false },
    /* The host reads alive.js when it first asks the host's list, after this. */
    views: (host, o) => {
      alive = require(aliveFile);
      real = alive.createAlive;
      alive.createAlive = stand;
      views = require(path.join(root, 'src', 'views.js')).create(host, o);
      return views;
    },
    viewOptions: { listWaitMs: 40, refreshMs: 1e9, attentionWarmupMs: 0, attentionBatchMs: 10 } });
  const until = async (fn, tries = 250) => { for (let i = 0; i < tries && !(await fn()); i++) await wait(20); return fn(); };
  try {
    const svcOf = () => views && views._parts.supervisors() && views._parts.supervisors().service();
    const want = [`antigravity:${AGID}`, `codex:${CXID}`, CCID];
    const listed = () => { const svc = svcOf(); if (!svc) return []; svc.refresh(); return svc.sessions().filter((c) => want.includes(c.key)); };
    await until(() => listed().length === want.length);
    eq(want.map((k) => { const c = listed().find((x) => x.key === k) || {}; return [c.key, c.label, c.title, c.onPanel]; }),
      [[`antigravity:${AGID}`, 'Antigravity', 'Port the parser', true], [`codex:${CXID}`, 'Codex', 'Night build', true], [CCID, 'Claude Code', 'Docs pass', true]],
      'a conversation only the conversation host runs is listed for the supervisors with its agent\'s name: Antigravity, Codex and Claude Code');
  } finally {
    b.close();
    if (alive && real) alive.createAlive = real;
  }
};
