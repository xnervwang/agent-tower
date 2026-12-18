// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude engine's files as they come into its folder for the whole machine (src/engines/data-dir.js) from the
 * storage folders of the VS Code profiles. mergeOnce() copies a file the folder does not have yet and, of two profiles
 * that hold one, the newer: for the files that hold an entry per conversation, job, channel or model (KEYED), and the
 * list of the processes the engine started (LISTED), that would lose what the other profile kept. So before it, each of
 * those files found in two or more of the folder and the profiles not merged yet is merged into the folder entry by
 * entry: of one key, the entry written last (by its own time, its `at` or the entry itself when it is a number, and by
 * its file's modification time when neither entry has one), and every entry of the lists once. mergeOnce then leaves
 * those files as they are, and copies the rest.
 */
const fs = require('fs');
const path = require('path');
const { writeAtomic } = require('../../files');
const { MARK } = require('../data-dir');

/* sent-ids.js, choices.js, processes.js createLaunches, src/engines/unsent-ids.js, index.js MODELS_FILE and
   WINDOWS_FILE. */
const KEYED = Object.freeze(['claude-sent.json', 'claude-choices.json', 'claude-bg-launches.json', 'unsent.json', 'claude-models.json', 'claude-windows.json']);
/* processes.js FILE. */
const LISTED = Object.freeze(['claude-processes.json']);

const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch (_) { return false; } };
const stampOf = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : v && typeof v === 'object' && Number.isFinite(Number(v.at)) ? Number(v.at) : 0);

/* The folders of `from` that mergeOnce() would merge into `to`: those that exist, are not `to` and were not merged
   before. */
function unmerged(to, from) {
  let mark = [];
  try { const m = JSON.parse(fs.readFileSync(path.join(to, MARK), 'utf8')); if (Array.isArray(m.merged)) mark = m.merged; } catch (_) { mark = []; }
  const target = path.resolve(to);
  return [...new Set((Array.isArray(from) ? from : []).filter(Boolean).map((f) => path.resolve(f)))].filter((f) => f !== target && !mark.includes(f) && isDir(f));
}

/* Merges the KEYED and LISTED files of the folders unmerged() gives into `to`; returns how many files it wrote. */
function mergeEntries({ to, from = [], log = () => {} } = {}) {
  if (!to) return 0;
  const sources = unmerged(to, from);
  if (!sources.length) return 0;
  let wrote = 0;
  for (const name of [...KEYED, ...LISTED]) {
    const copies = [];
    for (const dir of [path.resolve(to), ...sources]) {
      const file = path.join(dir, name);
      let st, data;
      try { st = fs.statSync(file); data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { continue; }
      if (data && typeof data === 'object') copies.push({ data, mtimeMs: st.mtimeMs });
    }
    if (copies.length < 2) continue;
    let merged;
    if (LISTED.includes(name)) {
      const seen = new Set();
      merged = [];
      for (const c of copies) for (const e of Array.isArray(c.data) ? c.data : []) { const k = JSON.stringify(e); if (!seen.has(k)) { seen.add(k); merged.push(e); } }
    } else {
      const best = new Map();
      for (const c of copies) {
        if (Array.isArray(c.data)) continue;
        for (const [k, v] of Object.entries(c.data)) {
          const had = best.get(k);
          const at = stampOf(v);
          if (!had || at > had.at || (at === had.at && !at && c.mtimeMs > had.mtimeMs)) best.set(k, { v, at, mtimeMs: c.mtimeMs });
        }
      }
      merged = Object.fromEntries([...best].map(([k, x]) => [k, x.v]));
    }
    try {
      fs.mkdirSync(to, { recursive: true, mode: 0o700 });
      writeAtomic(path.join(to, name), JSON.stringify(merged));
      wrote += 1;
    } catch (e) { log(`merging ${name} into ${to} failed: ${(e && e.message) || e}`); }
  }
  if (wrote) log(`merged the entries of ${wrote} file${wrote === 1 ? '' : 's'} of ${sources.join(', ')} into ${to}`);
  return wrote;
}

module.exports = { mergeEntries, KEYED, LISTED };
