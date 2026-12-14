// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The conversations a chat page has sent a message in, and the copies made here (fork.js), kept in a file of the
 * engine's storage folder so that the session list keeps them. The program the engine runs writes a conversation's
 * transcript as a `claude -p` run writes one (entry point sdk-cli, prompts marked as given to the SDK), and a copy
 * keeps those records; the list leaves those out (sessions.js kindOf), and a conversation named here is listed all the
 * same.
 *
 * An entry is { [sessionId]: when a message was last sent in it }; only the newest MAX are kept. The windows of one VS
 * Code share the folder, so every change reads the file again and replaces it whole.
 */
const fs = require('fs');
const path = require('path');
const { writeAtomic } = require('../../files');

const FILE = 'claude-sent.json';
const MAX = 2000;

/* dir: the engine's storage folder; without one nothing is kept. */
function createSentIds({ dir = '', now = Date.now, log = () => {} } = {}) {
  const file = dir ? path.join(dir, FILE) : '';
  const read = () => {
    if (!file) return {};
    try {
      const d = JSON.parse(fs.readFileSync(file, 'utf8'));
      return d && typeof d === 'object' && !Array.isArray(d) ? d : {};
    } catch (_) { return {}; }
  };
  return {
    add(id) {
      if (!file || !id) return;
      const all = read();
      all[id] = now();
      const kept = Object.entries(all).filter(([, at]) => Number.isFinite(Number(at))).sort((a, b) => Number(b[1]) - Number(a[1])).slice(0, MAX);
      try {
        fs.mkdirSync(dir, { recursive: true });
        writeAtomic(file, JSON.stringify(Object.fromEntries(kept)));
      } catch (e) { log(`the conversations sent from here could not be kept: ${e.message}`); }
    },
    /* The ids kept, as a Set. */
    all: () => new Set(Object.keys(read())),
  };
}

module.exports = { createSentIds, FILE, MAX };
