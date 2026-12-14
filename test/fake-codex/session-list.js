// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The fake app-server's part for the session list (src/engines/codex/session-list.js), used through FAKE_CODEX_EXTRA.
 * It answers from the JSON file FAKE_CODEX_THREADS names, read again for each request so that a check can change it
 * between two listings:
 *
 *   threads     Codex's threads as thread/list gives them, each with `archived` (true for one Codex archived) and
 *               `parentByFolder` (the parentThreadId Codex gives it only when asked by folder), which the answer leaves out
 *   readStates  { <id>: { firstUnread, revision } }, the read receipts thread/list gives with a page
 *   turns       { <id>: [turn, ...] }, newest first, for thread/turns/list
 *   sections    threadSection/list's sections
 *   failList    thread/list fails
 *   holdList    thread/list answers only after the next thread/name/set, with what it read when asked
 *
 * thread/list filters as Codex does: by source kind, archived or not, folder (a link and its target match each other),
 * and includedThreadIds; it pages `limit` at a time, newest updatedAt first. thread/readState/update refuses a revision
 * that is not the thread's current one with Codex's "read state changed", and otherwise writes the new state to the
 * file and sends thread/readState/changed. thread/name/set writes the name and sends thread/name/updated.
 */
const fs = require('fs');

const file = process.env.FAKE_CODEX_THREADS || '';
const load = () => JSON.parse(fs.readFileSync(file, 'utf8'));
/* Written whole and then put in place, since the check may be reading it; on Windows as the engine puts its own files. */
const { renameSync } = require('../../src/engines/codex/replace-file');
const save = (d) => { fs.writeFileSync(`${file}.${process.pid}`, JSON.stringify(d)); renameSync(`${file}.${process.pid}`, file); };
/* As the engine reads folders (src/folders.js realPath): on Windows in their long form, not as an 8.3 short name. */
const real = (p) => { try { return fs.realpathSync.native(p); } catch (_) { return p; } };
let held = [];
let revisions = 0;

/* The source kind thread/list filters by, from a thread's `source`. */
function kindOf(source) {
  if (typeof source === 'string') return source;
  const sub = source && source.subAgent;
  if (!sub) return 'unknown';
  if (sub === 'review') return 'subAgentReview';
  if (sub === 'compact') return 'subAgentCompact';
  if (sub.thread_spawn) return 'subAgentThreadSpawn';
  return 'subAgentOther';
}

function list(p, d) {
  const kinds = Array.isArray(p.sourceKinds) && p.sourceKinds.length ? p.sourceKinds : ['cli', 'vscode'];
  const cwds = p.cwd ? [].concat(p.cwd).map(real) : null;
  let all = (d.threads || []).filter((t) => kinds.includes(kindOf(t.source)) && !!t.archived === (p.archived === true)
    && (!cwds || cwds.includes(real(t.cwd))) && (!Array.isArray(p.includedThreadIds) || p.includedThreadIds.includes(t.id)));
  all = all.sort((a, b) => b.updatedAt - a.updatedAt);
  const from = Number(p.cursor) || 0;
  const n = Number(p.limit) || 50;
  const data = all.slice(from, from + n).map(({ archived, parentByFolder, ...t }) => ({ turns: [], ...t, ...(cwds && parentByFolder ? { parentThreadId: parentByFolder } : {}) }));
  const readStates = {};
  for (const t of data) if (d.readStates && d.readStates[t.id]) readStates[t.id] = d.readStates[t.id];
  return { data, nextCursor: from + n < all.length ? String(from + n) : null, readStates };
}

function handle(method, p, fake) {
  if (!file) return false;
  switch (method) {
    case 'thread/list': {
      if (p.ancestorThreadId || p.parentThreadId) return false;
      const d = load();
      if (d.failList) { fake.fail('the state database is locked'); return true; }
      const answer = list(p, d);
      if (d.holdList) held.push(() => fake.reply(answer)); else fake.reply(answer);
      return true;
    }
    case 'thread/turns/list': {
      const turns = (load().turns || {})[p.threadId];
      if (!turns) { fake.fail(`no rollout found for thread id ${p.threadId}`); return true; }
      fake.reply({ data: turns.slice(0, Number(p.limit) || turns.length), nextCursor: null });
      return true;
    }
    case 'thread/readState/update': {
      const d = load();
      const now = (d.readStates || {})[p.threadId];
      if (!now || now.revision !== p.expectedRevision) { fake.fail('read state changed'); return true; }
      const op = p.operation && p.operation.type;
      const next = { firstUnread: op === 'unread' ? { type: 'threadStart' } : null, revision: `rev-${process.pid}-${++revisions}` };
      d.readStates[p.threadId] = next;
      save(d);
      fake.reply({ readState: next });
      fake.send({ method: 'thread/readState/changed', params: { threadId: p.threadId, readState: next } });
      return true;
    }
    case 'threadSection/list':
      fake.reply({ data: load().sections || [], nextCursor: null });
      return true;
    case 'thread/name/set': {
      const d = load();
      const t = (d.threads || []).find((x) => x.id === p.threadId);
      if (t) { t.name = p.name; save(d); }
      fake.reply({});
      fake.send({ method: 'thread/name/updated', params: { threadId: p.threadId, threadName: p.name } });
      for (const answer of held.splice(0)) setImmediate(answer);
      return true;
    }
    default:
      return false;
  }
}

module.exports = { handle, kindOf };
