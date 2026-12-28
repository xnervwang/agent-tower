// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The stand-in app-server's answers for test/parts/96zzq-codex-documents.js, loaded through FAKE_CODEX_EXTRA. The turns
 * of its threads are kept in the JSON file FAKE_DOCS_FILE, read and written at each request, so that a conversation
 * opened again by another app-server finds them: { threads: { <id>: [turn] } }.
 *
 *   turn/start          every message starts a turn that reports the message as Codex does, live (item/started, then
 *                       item/completed, with the input as it was sent and the request's clientUserMessageId as its
 *                       clientId), and replies; the turn is kept in the file
 *   thread/turns/list   the thread's turns, oldest first
 *   thread/read         with includeTurns, the thread with its turns
 */
const fs = require('fs');

const file = process.env.FAKE_DOCS_FILE || '';
const read = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch (_) { return {}; } };
/* Written whole through a file beside it: a reader, a test or another stand-in, finds the old content or the new. */
const write = (d) => { const tmp = `${file}.${process.pid}.tmp`; fs.writeFileSync(tmp, JSON.stringify(d)); fs.renameSync(tmp, file); };
const expand = (turns) => turns.map((t) => ({ status: 'completed', startedAt: 1797000000, completedAt: 1797000001, error: null, ...t }));

function handle(method, params, fake) {
  if (!file) return false;
  const d = read();
  const turns = d.threads && d.threads[params.threadId];
  if (method === 'turn/start') {
    const input = Array.isArray(params.input) ? params.input : [];
    const turnId = `turn-${fake.uuid()}`;
    const user = { type: 'userMessage', id: `u-${turnId}`, clientId: params.clientUserMessageId || null, content: input };
    const reply = { type: 'agentMessage', id: `m-${turnId}`, text: 'Read.', phase: 'final_answer' };
    fake.reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
    setImmediate(() => {
      const n = (m, p) => fake.send({ method: m, params: { threadId: params.threadId, turnId, ...p } });
      const at = Date.now();
      n('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
      n('item/started', { item: { ...user, startedAtMs: at, completedAtMs: null } });
      n('item/completed', { item: { ...user, startedAtMs: at, completedAtMs: at } });
      n('item/completed', { item: reply, completedAtMs: at });
      const now = read();
      const threads = now.threads || {};
      threads[params.threadId] = [...(threads[params.threadId] || []), { id: turnId, items: [{ ...user, startedAtMs: at, completedAtMs: at }, reply] }];
      write({ ...now, threads });
      n('turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
    });
    return true;
  }
  if (method === 'thread/turns/list' && turns) {
    fake.reply({ data: expand(turns), nextCursor: null });
    return true;
  }
  if (method === 'thread/read' && params.includeTurns && turns) {
    fake.reply({ thread: { ...fake.thread(params.threadId, '/w'), turns: expand(turns) } });
    return true;
  }
  return false;
}

module.exports = { handle };
