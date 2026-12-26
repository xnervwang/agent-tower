// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The latest-reply file (chat/src/host/reply-file.js, <plans>/<thread id>.reply.json) of the Codex conversations a person
 * started that Agent Tower does not have open: those that run in Codex's terminal interface, by `codex exec`, or in
 * Codex's own panel. A window writes the file of a conversation it has open at each turn's end (chat/index.js tracks
 * it); for the others the session list's reading (session-list.js) writes it, so that a supervisor's peek
 * (shared/plugin/hooks/peeking.py) reads what such a conversation said as well.
 *
 *   note(s, thread, endedAt)   called with each thread the session list read again because its updatedAt changed, on
 *                              handle `s`, and when its last turn ended (0 for none). Nothing is written for a
 *                              sub-agent or a run Codex started on its own, for one this engine has open (the window that
 *                              opened it tracks it), for one with no turn ended yet, nor when the file was written after
 *                              that turn ended (by a window that has it open, or here before). Otherwise its last TURNS
 *                              turns are read (thread/turns/list, every item) and replayed as createReplyState builds
 *                              the file: what a person did not type (a plugin's text, another conversation's message, an
 *                              Agent Tower notice or hand-off) stays out of `said` and `lastUserAt`, and so does a
 *                              message a wake-up or a scheduled task sent (chat/src/timer-line.js), which starts a new
 *                              reply as a notice does.
 *   idle()                     Promise, settled once the reads asked for so far are done: for the checks
 *
 * The reads go READS_AT_ONCE at a time after the listing, which they do not hold up.
 */
const fs = require('fs');
const path = require('path');
const names = require('./plugin-names');
const { historyEvents, sessionInfoOf } = require('./mapper');
const { isTimerMessage } = require('../../../chat/src/timer-line');
const { createReplyFiles, createReplyState } = require('../../../chat/src/host/reply-file');

/* Turns read for a conversation's file: enough for the user's last messages (reply-file.js MAX_SAID) and the reply. */
const TURNS = 10;
const READS_AT_ONCE = 2;

const personal = (t) => { const info = sessionInfoOf(t); return !!info && (info.kind === 'user' || t.source === 'exec'); };

/* The file's body from a conversation's `events`, as reply-file.js track() replays a history; null when no turn ended. */
function bodyOf(events) {
  const r = createReplyState();
  let ended = false;
  for (const ev of events) {
    if (ev && ev.type === 'userMessage' && !ev.synthetic && isTimerMessage(ev.text)) {
      r.state.reply = '';
      r.state.turn = '';
      r.state.turnAt = Number(ev.at) || 0;
      r.state.joinNext = false;
      continue;
    }
    if (r.take(ev) === true) ended = true;
  }
  return ended ? r.file() : null;
}

function create(api) {
  const log = (line) => api.log(`reply files: ${line}`);
  const dirOf = new Map();
  const files = createReplyFiles({ dir: (id) => dirOf.get(id) || '', log });
  const queue = [];
  const queued = new Set();
  let running = 0;
  let settled = Promise.resolve();
  let release = () => {};

  async function writeOne(s, t, endedAt) {
    const id = String(t.id);
    const home = api.codexHomeOf(s);
    if (!home) return;
    dirOf.set(id, names.planDir(home));
    let mtime = 0;
    try { mtime = fs.statSync(files.fileOf(id)).mtimeMs; } catch (_) { mtime = 0; }
    if (mtime >= endedAt) return;
    const r = await s.request('thread/turns/list', { threadId: id, itemsView: 'full', sortDirection: 'desc', limit: TURNS });
    const turns = ((r && r.data) || []).slice().reverse();
    const body = bodyOf(historyEvents({ ...t, turns }));
    if (body && files.write(id, body)) log(`wrote the latest reply of ${id}, not open here`);
  }

  function pump() {
    while (running < READS_AT_ONCE && queue.length) {
      const job = queue.shift();
      running++;
      writeOne(job.s, job.t, job.at).catch((e) => log(`${job.t.id}: ${e.message}`)).finally(() => {
        running--;
        queued.delete(String(job.t.id));
        if (!running && !queue.length) release();
        pump();
      });
    }
  }

  return {
    note(s, t, endedAt) {
      const id = String((t && t.id) || '');
      if (!id || !endedAt || queued.has(id) || api.open.has(id) || !personal(t)) return;
      if (!running && !queue.length) settled = new Promise((resolve) => { release = resolve; });
      queued.add(id);
      queue.push({ s, t, at: endedAt });
      pump();
    },
    idle: () => settled,
    dispose() { queue.length = 0; },
  };
}

module.exports = { create, bodyOf, TURNS };
