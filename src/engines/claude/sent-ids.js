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
 * An entry is { [sessionId]: when a message was last sent in it }. No entry is dropped for its age: a transcript says
 * nothing else of having been written here, and a conversation left out of the file would be listed as a background
 * run, hidden and no longer kept from Claude Code's cleanup. An entry is about 55 bytes, so ten thousand conversations
 * make a file of about half a megabyte; a conversation deleted here leaves it (drop()). The windows of one VS Code
 * share the folder, so every change reads the file again and replaces it whole, and a reading is kept while the file
 * keeps its size and modification time.
 */
const fs = require('fs');
const path = require('path');
const { writeAtomic } = require('../../files');

const FILE = 'claude-sent.json';

/* dir: the engine's storage folder; without one nothing is kept. */
function createSentIds({ dir = '', now = Date.now, log = () => {} } = {}) {
  const file = dir ? path.join(dir, FILE) : '';
  let kept = null;
  /* { data, ids }: the file's entries and their ids as a Set. */
  const read = () => {
    if (!file) return { data: {}, ids: new Set() };
    let st = null;
    try { st = fs.statSync(file); } catch (_) { kept = null; return { data: {}, ids: new Set() }; }
    if (kept && kept.size === st.size && kept.mtimeMs === st.mtimeMs) return kept;
    let d = {};
    try { d = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { d = {}; }
    const data = d && typeof d === 'object' && !Array.isArray(d) ? d : {};
    kept = { size: st.size, mtimeMs: st.mtimeMs, data, ids: new Set(Object.keys(data)) };
    return kept;
  };
  const write = (all) => {
    const list = Object.entries(all).filter(([, at]) => Number.isFinite(Number(at))).sort((a, b) => Number(b[1]) - Number(a[1]));
    try {
      fs.mkdirSync(dir, { recursive: true });
      writeAtomic(file, JSON.stringify(Object.fromEntries(list)));
    } catch (e) { log(`the conversations sent from here could not be kept: ${e.message}`); }
    kept = null;
  };
  return {
    add(id) {
      if (!file || !id) return;
      write({ ...read().data, [id]: now() });
    },
    /* Forgets conversation `id`, once it is deleted. */
    drop(id) {
      if (!file || !id || !read().ids.has(id)) return;
      const all = { ...read().data };
      delete all[id];
      write(all);
    },
    /* The ids kept, as a Set. */
    all: () => new Set(read().ids),
  };
}

module.exports = { createSentIds, FILE };
