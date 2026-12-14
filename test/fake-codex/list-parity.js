// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The fake app-server's part for test/parts/96x-codex-list-parity.js, used through FAKE_CODEX_EXTRA. It answers from the
 * JSON file FAKE_CODEX_LP names, read again for each request so that a check can change it between two:
 *
 *   threads       Codex's threads, each with `archived` (true for one in Codex's archive) and, for a sub-agent or a
 *                 run Codex started for a conversation, `ancestor` (the conversation it was started for); the answers
 *                 leave both out
 *   turns         { <id>: [turn, ...] }, newest first, for thread/turns/list
 *   terminals     { <id>: [{ itemId, processId, command, cwd, osPid }] }, for thread/backgroundTerminals/list
 *   userAgent     what initialize answers with, in place of the stand-in's own
 *   archiveFails  thread/archive fails
 *   unkept        ids Codex has no record of, as one started and sent no message once its app-server has stopped:
 *                 thread/read answers "thread not loaded" and thread/delete "no rollout found", as Codex 0.177.4 does
 *   rolloutDir    a folder: thread/read of a thread thread/start made names its file there, as Codex names the file a
 *                 conversation it started is written to with its first turn; a check writes the file or not
 *   strayDelete   ids thread/delete answers "no rollout found" for although thread/read names their file (`path` of
 *                 the thread), on disk
 *
 * As Codex 0.177 does, thread/list gives a sub-agent or such a run only when asked for the descendants of its ancestor
 * (ancestorThreadId), the archived ones when asked for those; asked by source kind, it gives none of them. Its other
 * answers filter by source kind, archived or not and folder, and also give the threads thread/start made. thread/name/set
 * refuses a thread in the archive with Codex's "no rollout found"; thread/archive and thread/unarchive move it in and
 * out. A turn whose message is "leave" leaves its command running, as Codex's unified exec does when the model stops
 * waiting on one; "stdin" and "grant" ask for an approval of input to a running command and for more permissions.
 */
const fs = require('fs');
const path = require('path');

const file = process.env.FAKE_CODEX_LP || '';
const load = () => JSON.parse(fs.readFileSync(file, 'utf8'));
const save = (d) => { fs.writeFileSync(`${file}.${process.pid}`, JSON.stringify(d)); fs.renameSync(`${file}.${process.pid}`, file); };
const strip = ({ archived, ancestor, ...t }) => ({ turns: [], ...t });

function handle(method, p, fake) {
  if (!file) return false;
  const d = load();
  const find = (id) => (d.threads || []).find((t) => t.id === id);
  if ((d.unkept || []).includes(p.threadId) && (method === 'thread/read' || method === 'thread/delete')) {
    fake.fail(method === 'thread/read' ? `thread not loaded: ${p.threadId}` : `no rollout found for thread id ${p.threadId}`);
    return true;
  }
  switch (method) {
    case 'initialize':
      if (!d.userAgent) return false;
      fake.reply({ userAgent: d.userAgent, codexHome: process.env.CODEX_HOME || '/nowhere', platformFamily: 'unix', platformOs: 'linux' });
      return true;
    case 'thread/list': {
      const archived = p.archived === true;
      let all;
      if (p.ancestorThreadId) {
        all = (d.threads || []).filter((t) => t.ancestor === p.ancestorThreadId && !!t.archived === archived);
      } else {
        const kinds = Array.isArray(p.sourceKinds) && p.sourceKinds.length ? p.sourceKinds : ['cli', 'vscode'];
        const cwds = p.cwd ? [].concat(p.cwd) : null;
        all = (d.threads || []).concat([...fake.threads.values()]).filter((t) => !t.ancestor && typeof t.source === 'string' && kinds.includes(t.source)
          && !!t.archived === archived && (!cwds || cwds.includes(t.cwd)) && (!Array.isArray(p.includedThreadIds) || p.includedThreadIds.includes(t.id)));
      }
      fake.reply({ data: all.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, Number(p.limit) || 50).map(strip), nextCursor: null });
      return true;
    }
    case 'thread/turns/list': {
      const turns = (d.turns || {})[p.threadId];
      if (!turns) return false;
      fake.reply({ data: turns.slice(0, Number(p.limit) || turns.length), nextCursor: null });
      return true;
    }
    case 'thread/name/set': {
      const t = find(p.threadId);
      if (!t) return false;
      if (t.archived) { fake.fail(`no rollout found for thread id ${p.threadId}`); return true; }
      t.name = p.name;
      save(d);
      fake.reply({});
      return true;
    }
    case 'thread/archive':
    case 'thread/unarchive': {
      const t = find(p.threadId);
      if (!t) return false;
      if (method === 'thread/archive' && d.archiveFails) { fake.fail('the state database is locked'); return true; }
      t.archived = method === 'thread/archive';
      save(d);
      fake.reply(method === 'thread/archive' ? {} : { thread: strip(t) });
      return true;
    }
    case 'thread/read': {
      const started = fake.threads.get(p.threadId);
      const t = find(p.threadId) || started;
      const file = (t && t.path) || (started && d.rolloutDir ? path.join(d.rolloutDir, `rollout-${p.threadId}.jsonl`) : '');
      if (!file) return false;
      fake.reply({ thread: { ...strip(t), path: file } });
      return true;
    }
    case 'thread/delete':
      if (!(d.strayDelete || []).includes(p.threadId)) return false;
      fake.fail(`no rollout found for thread id ${p.threadId}`);
      return true;
    case 'thread/backgroundTerminals/list':
      fake.reply({ data: (d.terminals || {})[p.threadId] || [], nextCursor: null });
      return true;
    case 'thread/backgroundTerminals/terminate':
      fake.reply({ terminated: true });
      return true;
    case 'turn/start': {
      const text = ((p.input || []).find((c) => c.type === 'text') || {}).text || '';
      if (!['leave', 'stdin', 'grant'].includes(text)) return false;
      const turnId = `turn-lp-${Date.now()}`;
      fake.reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
      setImmediate(async () => {
        const n = (m, params) => fake.send({ method: m, params: { threadId: p.threadId, turnId, ...params } });
        n('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
        if (text === 'leave') {
          const item = { type: 'commandExecution', id: 'lc1', command: '/bin/bash -lc \'sleep 30; echo late\'', cwd: '/w', status: 'inProgress', commandActions: [],
            aggregatedOutput: null, exitCode: null, durationMs: null, processId: '7', source: 'unifiedExecStartup' };
          n('item/started', { item, startedAtMs: Date.now() });
        } else if (text === 'stdin') {
          await fake.ask('item/commandExecution/requestApproval', { threadId: p.threadId, turnId, itemId: 'w1', kind: 'writeStdin', startedAtMs: Date.now(), command: 'y', cwd: '/w', reason: null });
        } else {
          await fake.ask('item/permissions/requestApproval', { threadId: p.threadId, turnId, itemId: 'g1', reason: 'needs the network', permissions: { network: { enabled: true } } });
        }
        n('turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
      });
      return true;
    }
    default:
      return false;
  }
}

module.exports = { handle };
