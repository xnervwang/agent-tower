// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The rollout file Codex keeps for a thread: <home>/sessions/<year>/<month>/<day>/rollout-<time>-<thread id>.jsonl, or the
 * same under archived_sessions/. Found by walking those folders, at most MAX_DEPTH deep; a path found once is kept
 * while the file is there.
 *
 *   createRolloutFiles({ home }) -> { of(threadId) }   the path, or ''
 */
const fs = require('fs');
const path = require('path');

const MAX_DEPTH = 4;
const NAME = /^rollout-.*\.jsonl$/;

function find(home, want) {
  const walk = (dir, depth) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return ''; }
    for (const e of entries) {
      if (e.isFile() && NAME.test(e.name) && e.name.toLowerCase().includes(want)) return path.join(dir, e.name);
    }
    if (depth >= MAX_DEPTH) return '';
    /* The newest folders first: the dates sort as their names do. */
    for (const e of entries.filter((x) => x.isDirectory()).sort((a, b) => (a.name < b.name ? 1 : -1))) {
      const got = walk(path.join(dir, e.name), depth + 1);
      if (got) return got;
    }
    return '';
  };
  return walk(path.join(home, 'sessions'), 0) || walk(path.join(home, 'archived_sessions'), 0);
}

function createRolloutFiles({ home }) {
  const known = new Map();
  return {
    of(threadId) {
      const id = String(threadId || '').toLowerCase();
      if (!id) return '';
      const had = known.get(id);
      if (had && fs.existsSync(had)) return had;
      let h = '';
      try { h = String(home() || ''); } catch (_) { h = ''; }
      const got = h ? find(h, id) : '';
      if (got) known.set(id, got); else known.delete(id);
      return got;
    },
  };
}

module.exports = { createRolloutFiles };
