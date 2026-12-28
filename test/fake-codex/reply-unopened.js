// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The stand-in app-server's threads for test/parts/96zzk-codex-reply-unopened.js (FAKE_CODEX_EXTRA): the JSON file
 * FAKE_CODEX_REPLY_THREADS, read at each request so that a check can change it between listings, holds
 * { threads: [{ id, cwd, source, updatedAt, name, turns: [{ id, status, startedAt, completedAt, items }] }] }, times in
 * epoch seconds; a sub-agent's source is Codex's object for one ({ subAgent: { thread_spawn: { parent_thread_id } } }).
 *
 *   thread/list        the threads whose source is among the sourceKinds asked for and, when a cwd is asked for, whose
 *                      folder is one of them; none for a descendants' listing or the archived ones
 *   thread/turns/list  a listed thread's turns: newest first unless sortDirection is "asc", `limit` of them, with their
 *                      items only for itemsView "full"
 */
const fs = require('fs');
/* The model provider the stand-in reports for a conversation (thread-provider.js). */
const PROVIDER = require('./thread-provider');

const load = () => { try { return JSON.parse(fs.readFileSync(process.env.FAKE_CODEX_REPLY_THREADS || '', 'utf8')).threads || []; } catch (_) { return []; } };
const listed = (t) => ({ id: t.id, sessionId: t.id, preview: t.name || '', name: t.name || null, cwd: t.cwd, createdAt: 1797000000, updatedAt: t.updatedAt,
  status: { type: 'idle' }, model: 'gpt-test', modelProvider: PROVIDER, source: t.source, path: null, turns: [] });

function handle(method, params, fake) {
  if (!process.env.FAKE_CODEX_REPLY_THREADS) return false;
  const p = params || {};
  if (method === 'thread/list') {
    if (p.ancestorThreadId || p.archived) { fake.reply({ data: [], nextCursor: null }); return true; }
    const kinds = Array.isArray(p.sourceKinds) ? p.sourceKinds : [];
    const cwds = p.cwd ? [].concat(p.cwd) : null;
    /* A sub-agent's source is an object, listed under the kind Codex gives a spawned one. */
    const kindOf = (t) => (typeof t.source === 'string' ? t.source : 'subAgentThreadSpawn');
    fake.reply({ data: load().filter((t) => kinds.includes(kindOf(t)) && (!cwds || cwds.includes(t.cwd))).map(listed), nextCursor: null });
    return true;
  }
  if (method === 'thread/turns/list') {
    const t = load().find((x) => x.id === p.threadId);
    if (!t) return false;
    const turns = (t.turns || []).slice();
    if (p.sortDirection !== 'asc') turns.reverse();
    const page = turns.slice(0, Number(p.limit) > 0 ? Number(p.limit) : turns.length);
    fake.reply({ data: page.map((x) => ({ ...x, items: p.itemsView === 'full' ? x.items || [] : [], itemsView: p.itemsView || 'summary' })), nextCursor: null });
    return true;
  }
  return false;
}

module.exports = { handle };
