// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Codex conversations whose queued follow-ups wait because the user stopped the turn before them, kept in a file of
 * the engine's own folder. A turn is cut by a window reload too when the window runs its own app-server
 * (agentTower.chat.runInBackground off), and Codex then leaves the queue waiting as it does after a stop; this file is
 * what tells the two apart once the conversation opens again (conversation.js restartQueue). A conversation named here
 * stays paused; the queue of any other is started, as Codex's own page sends its queued follow-ups after a reload.
 *
 * The file holds { <thread id>: <time it was paused> }. An entry older than MAX_AGE_MS, or past the newest MAX, is left
 * out. The windows of one machine share the folder, so every change reads the file again and replaces it whole; so do
 * the conversation hosts of two builds, one stopping the other as the extension is updated, which tells by that time
 * whether the stop left a queue paused or the user had (src/agent-host/host.js goOnStoppedQueue()). Without a folder
 * nothing is known (`known` false), and nothing is started.
 */
const fs = require('fs');
const path = require('path');
const { writeAtomic } = require('../../files');

const FILE = 'paused-queues.json';
const MAX = 200;
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

/* dir: the engine's own folder. */
function createPausedQueues({ dir = '', now = Date.now, log = () => {} } = {}) {
  const file = dir ? path.join(dir, FILE) : '';
  const read = () => {
    if (!file) return {};
    try {
      const d = JSON.parse(fs.readFileSync(file, 'utf8'));
      return d && typeof d === 'object' && !Array.isArray(d) ? d : {};
    } catch (_) { return {}; }
  };
  const kept = (all) => {
    const t = now();
    return Object.entries(all).filter(([k, v]) => k && Number.isFinite(Number(v)) && t - Number(v) <= MAX_AGE_MS)
      .sort((a, b) => Number(b[1]) - Number(a[1])).slice(0, MAX);
  };
  const write = (entries) => {
    if (!file) return;
    try {
      fs.mkdirSync(dir, { recursive: true });
      writeAtomic(file, JSON.stringify(Object.fromEntries(entries)));
    } catch (e) { log(`the paused queues could not be kept: ${e.message}`); }
  };
  return {
    known: !!file,
    /* Called when the user's stop leaves the queue of `id` waiting: the time it was paused, 0 with no folder. */
    add(id) {
      if (!file || !id) return 0;
      const all = read();
      const t = now();
      all[id] = t;
      write(kept(all));
      return t;
    },
    /* The time the queue of `id` was paused, 0 when it is not listed. */
    at(id) {
      if (!file || !id) return 0;
      const e = kept(read()).find(([k]) => k === id);
      return e ? Number(e[1]) : 0;
    },
    has(id) { return this.at(id) > 0; },
    /* Called once the queue of `id` goes on, or is empty. */
    drop(id) {
      if (!file || !id) return;
      const all = read();
      if (!Object.prototype.hasOwnProperty.call(all, id)) return;
      delete all[id];
      write(kept(all));
    },
  };
}

module.exports = { createPausedQueues, FILE, MAX, MAX_AGE_MS };
