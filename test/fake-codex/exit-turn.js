// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An app-server that exits as a message comes, for test/parts/98fa-codex-relay-exit.js, loaded through
 * FAKE_CODEX_EXTRA. Codex given SIGTERM takes a while to exit, and a request that comes meanwhile gets no answer: this
 * stand-in does the same at once, so that nothing in the check hangs on time.
 *
 * FAKE_CODEX_EXIT_TURN names a file, the arming file, JSON { id, on, records, says, noTurnsList, unreadable, refuse }.
 * While it exists and `<file>.<id>.done` does not, the first request of method `on` ('turn/start' unless it says
 * 'turn/steer') writes `<file>.<id>.done` (JSON { pid, method, clientId, text }) and the process exits with code 0
 * without answering it. With `records` it first keeps the message in the record (`<file>.record`, a JSON line
 * { threadId, clientId, text } each), as a Codex that wrote it down before it exited; with `says` it first sends the
 * message's item/started, as one that reported it. An app-server started after that gives the kept messages, each in a
 * turn of its own after the turn the stand-in's thread/resume gives, in thread/turns/list and in thread/read with
 * includeTurns; with `noTurnsList`, thread/turns/list fails as on an app-server that has none; with `unreadable`, it fails
 * as on one that cannot read the record; with `refuse`, a turn/start of the message (its clientUserMessageId) fails.
 */
const fs = require('fs');

const armFile = process.env.FAKE_CODEX_EXIT_TURN || '';
const armed = () => {
  if (!armFile || !fs.existsSync(armFile)) return null;
  try { return JSON.parse(fs.readFileSync(armFile, 'utf8') || '{}'); } catch (_) { return {}; }
};
const textOf = (params) => ((params.input || []).find((c) => c.type === 'text') || {}).text || '';
const kept = (threadId) => {
  let lines = [];
  try { lines = fs.readFileSync(`${armFile}.record`, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (_) { lines = []; }
  return lines.filter((r) => r.threadId === threadId);
};
/* The turns of `threadId`, oldest first: the one thread/resume of the stand-in gives, then each kept message's. */
const turnsOf = (threadId) => [
  { id: 't0', status: 'completed', startedAt: 1797000000, completedAt: 1797000050, error: null,
    items: [{ type: 'userMessage', id: 'u0', content: [{ type: 'text', text: 'Earlier question', text_elements: [] }] }, { type: 'agentMessage', id: 'a0', text: 'Earlier answer' }] },
  ...kept(threadId).map((r, i) => ({ id: `kept-${i + 1}`, status: 'interrupted', startedAt: 1797000100 + i, completedAt: 1797000101 + i, error: null,
    items: [{ type: 'userMessage', id: `ku-${i + 1}`, clientId: r.clientId, content: [{ type: 'text', text: r.text, text_elements: [] }] }] })),
];

module.exports = {
  handle(method, params, fake) {
    const arm = armed();
    const done = arm ? `${armFile}.${arm.id || 'once'}.done` : '';
    if (arm && method === (arm.on || 'turn/start') && !fs.existsSync(done)) {
      const clientId = String(params.clientUserMessageId || '');
      const text = textOf(params);
      if (arm.records) fs.appendFileSync(`${armFile}.record`, `${JSON.stringify({ threadId: params.threadId, clientId, text })}\n`);
      if (arm.says) {
        fake.send({ method: 'item/started', params: { threadId: params.threadId, turnId: params.expectedTurnId || 'turn-cut',
          item: { type: 'userMessage', id: 'u-cut', clientId, content: [{ type: 'text', text, text_elements: [] }] }, startedAtMs: Date.now() } });
      }
      fs.writeFileSync(done, JSON.stringify({ pid: process.pid, method, clientId, text }));
      process.stdout.write('', () => process.exit(0));
      return true;
    }
    if (arm && arm.refuse && method === 'turn/start' && fs.existsSync(done)) {
      let was = {};
      try { was = JSON.parse(fs.readFileSync(done, 'utf8') || '{}'); } catch (_) { was = {}; }
      if (was.clientId && String(params.clientUserMessageId || '') === was.clientId) { fake.fail('the thread is busy'); return true; }
    }
    if (method === 'thread/turns/list' && armFile) {
      if (arm && arm.noTurnsList) { fake.fail('unknown method thread/turns/list'); return true; }
      if (arm && arm.unreadable) { fake.fail('the thread record could not be read'); return true; }
      const all = turnsOf(params.threadId);
      const ordered = params.sortDirection === 'asc' ? all : [...all].reverse();
      fake.reply({ data: params.limit ? ordered.slice(0, params.limit) : ordered, nextCursor: null });
      return true;
    }
    if (method === 'thread/read' && params.includeTurns && armFile && kept(params.threadId).length) {
      fake.reply({ thread: { ...fake.thread(params.threadId, '/w'), turns: turnsOf(params.threadId) } });
      return true;
    }
    return false;
  },
};
