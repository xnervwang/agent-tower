// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The stand-in app-server's answers for test/parts/96y-codex-images.js, loaded through FAKE_CODEX_EXTRA. The turns of
 * its threads are kept in the JSON file FAKE_IMAGES_FILE, read and written at each request, so that a conversation
 * opened again by another app-server finds them:
 *   { threads: { <id>: [turn] }, noTurnsList?: true }
 *
 *   turn/start          a message with an image starts a turn that reports the message as Codex 0.177 does, live
 *                       (item/started, then item/completed, with the input as it was sent, each image's detail and the
 *                       request's clientUserMessageId as its clientId),
 *                       and replies; the turn is kept in the file
 *   thread/turns/list   the thread's turns, oldest first; with noTurnsList, the error of an app-server that has none
 *   thread/read         with includeTurns, the thread with its turns
 * An image whose url in the file is BIG or BIGGER is given as a data: URL of a PNG of MAX_BYTES bytes, or one byte
 * more, so that no check has to keep megabytes in the file.
 */
const fs = require('fs');

const file = process.env.FAKE_IMAGES_FILE || '';
const read = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch (_) { return {}; } };
/* Written whole through a file beside it: a reader, a test or another stand-in, finds the old content or the new. */
const write = (d) => { const tmp = `${file}.${process.pid}.tmp`; fs.writeFileSync(tmp, JSON.stringify(d)); fs.renameSync(tmp, file); };

const MAX_BYTES = 8 * 1024 * 1024;
const BIG = 'BIG';
const BIGGER = 'BIGGER';
const PNG_HEAD = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const pngOf = (n) => Buffer.concat([PNG_HEAD, Buffer.alloc(n - PNG_HEAD.length)]);
const dataUrlOf = (n) => `data:image/png;base64,${pngOf(n).toString('base64')}`;

const sized = (c) => (c && c.type === 'image' && (c.url === BIG || c.url === BIGGER) ? { ...c, url: dataUrlOf(c.url === BIG ? MAX_BYTES : MAX_BYTES + 1) } : c);
const expand = (turns) => turns.map((t) => ({ status: 'completed', startedAt: 1797000000, completedAt: 1797000001, error: null, ...t,
  items: (t.items || []).map((i) => (i && i.type === 'userMessage' ? { ...i, content: (i.content || []).map(sized) } : i)) }));

/* A part of the input as Codex gives it back: an image with its detail, null when none was asked for. */
const echoed = (c) => (c && (c.type === 'image' || c.type === 'localImage') ? { ...c, detail: c.detail == null ? null : c.detail } : c);

function handle(method, params, fake) {
  const d = read();
  const turns = d.threads && d.threads[params.threadId];
  if (method === 'turn/start') {
    const input = Array.isArray(params.input) ? params.input : [];
    if (!input.some((c) => c && (c.type === 'image' || c.type === 'localImage'))) return false;
    const turnId = `turn-${fake.uuid()}`;
    const user = { type: 'userMessage', id: `u-${turnId}`, clientId: params.clientUserMessageId || null, content: input.map(echoed) };
    const reply = { type: 'agentMessage', id: `m-${turnId}`, text: 'Seen.', phase: 'final_answer' };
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
  if (method === 'thread/turns/list' && d.noTurnsList) {
    fake.fail('unknown method thread/turns/list');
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

module.exports = { handle, MAX_BYTES, BIG, BIGGER, dataUrlOf };
