// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The conversations an engine started here that have had no message yet, kept in a file of the engine's storage
 * folder. Claude Code and Codex write a conversation down only with its first message, so after the window reloads the
 * tab of such a conversation comes back with an id that only this file knows: the engine owns it from here (owns(),
 * src/engines/contract.js) and opens it with what it was started with.
 *
 * An entry is { cwd, channel, model, effort, temporary, at }, and standby: true for one with no thread made for a page
 * that waits for its first message (Codex's createSession opts.reopens). One older than MAX_AGE_MS, or past the newest
 * MAX, is left out. The windows of one VS Code share the folder, so every change reads the file again and replaces it
 * whole.
 */
const fs = require('fs');
const path = require('path');
const { writeAtomic } = require('../files');

const FILE = 'unsent.json';
const MAX = 200;
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

/* dir: the engine's storage folder; without one nothing is kept. */
function createUnsentIds({ dir = '', now = Date.now, log = () => {} } = {}) {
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
    return Object.entries(all)
      .filter(([, v]) => v && typeof v === 'object' && t - Number(v.at || 0) <= MAX_AGE_MS)
      .sort((a, b) => Number(b[1].at) - Number(a[1].at))
      .slice(0, MAX);
  };
  const write = (entries) => {
    if (!file) return;
    try {
      fs.mkdirSync(dir, { recursive: true });
      writeAtomic(file, JSON.stringify(Object.fromEntries(entries)));
    } catch (e) { log(`the conversations without a message could not be kept: ${e.message}`); }
  };
  return {
    add(id, info = {}) {
      if (!file || !id) return;
      const all = read();
      all[id] = { cwd: String(info.cwd || ''), channel: String(info.channel || ''), model: String(info.model || ''), effort: String(info.effort || ''), temporary: info.temporary === true,
        ...(info.standby === true ? { standby: true } : {}), at: now() };
      write(kept(all));
    },
    /* The entry of `id`, or null. */
    get(id) {
      if (!file || !id) return null;
      const hit = kept(read()).find(([k]) => k === id);
      return hit ? { ...hit[1] } : null;
    },
    drop(id) {
      if (!file || !id) return;
      const all = read();
      if (!Object.prototype.hasOwnProperty.call(all, id)) return;
      delete all[id];
      write(kept(all));
    },
  };
}

module.exports = { createUnsentIds, FILE, MAX, MAX_AGE_MS };
