// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation's changes as OpenCode 2 keeps them, for the OpenCode page's Review changes
 * (src/host/opencode-changes.js).
 *
 * OpenCode takes a snapshot of the conversation's folder in a Git repository of its own as each step of a reply starts
 * and ends (the reply's `snapshot.start` and `snapshot.end` in its database), but only where the folder is in a Git
 * repository and its `snapshot` setting is not false. `opencode api session.diff` compares the first snapshot of a range
 * of turns with the last: `from` and `to` name the user messages of the first and the last turn, and without `context`
 * each file's patch holds the whole file, from which sidesOf() gives back the file as it was and as it is. A range whose
 * replies have no snapshot gives no files, as one that changed none does; turnsOf() tells the two apart by whether any
 * reply of the conversation has a snapshot.
 *
 * The database is read with node:sqlite, read only, through the index on (session_id, type, seq), as user-times.js
 * reads it; where it cannot be read, turnsOf() gives null.
 */

const fs = require('fs');
const path = require('path');

/* The first OpenCode with `opencode api session.diff` taking `from` and `to`: 2.0.0 has no such operation. The -dev,
   -beta and -snapshot builds (0.0.0) are taken to have it. */
const FIRST = Object.freeze({ major: 2, minor: 0, patch: 10, text: '2.0.10' });
/* The statuses OpenCode gives a changed file. */
const STATUSES = new Set(['added', 'deleted', 'modified']);

/* Whether OpenCode `version` ({ major, minor, patch }) gives a conversation's changes. */
function gives(version) {
  if (!version || typeof version !== 'object') return false;
  const a = [version.major, version.minor, version.patch].map((n) => Number(n) || 0);
  if (a.every((n) => n === 0)) return true;
  const b = [FIRST.major, FIRST.minor, FIRST.patch];
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return true;
}

/* The Git repository folder `dir` is in, whose root session.diff names files from: { root, repository }, the folder
   itself and false where it is in none. */
function repositoryOf(dir, { exists = fs.existsSync } = {}) {
  const start = path.resolve(String(dir || '.'));
  for (let d = start; ; d = path.dirname(d)) {
    if (exists(path.join(d, '.git'))) return { root: d, repository: true };
    if (path.dirname(d) === d) return { root: start, repository: false };
  }
}

/*
 * The two versions of a file from its whole-file unified patch: { before, after }, '' for the side a file added or
 * deleted does not have; null when the patch has no hunk, or its hunks leave lines out (not a whole-file patch), so the
 * versions cannot be known from it.
 */
function sidesOf(patch) {
  const before = [];
  const after = [];
  let hunks = 0;
  let next = 1;
  let last = '';
  let beforeEndsBare = false;
  let afterEndsBare = false;
  for (const line of String(patch || '').split('\n')) {
    const h = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (h) {
      const count = h[2] === undefined ? 1 : Number(h[2]);
      const start = count === 0 ? Number(h[1]) + 1 : Number(h[1]);
      if (start !== next) return null;
      next = start + count;
      hunks++;
      continue;
    }
    if (!hunks) continue;
    /* "\ No newline at end of file" after a line of the side(s) that line belongs to; it holds while that line is the
       side's last. */
    if (line.startsWith('\\')) {
      if (last === ' ' || last === '-') beforeEndsBare = true;
      if (last === ' ' || last === '+') afterEndsBare = true;
      continue;
    }
    const mark = line[0];
    const text = line.slice(1);
    if (mark === ' ' || mark === '-') { before.push(text); beforeEndsBare = false; }
    if (mark === ' ' || mark === '+') { after.push(text); afterEndsBare = false; }
    if (mark !== ' ' && mark !== '-' && mark !== '+') continue;
    last = mark;
  }
  if (!hunks) return null;
  const join = (lines, bare) => (lines.length ? `${lines.join('\n')}${bare ? '' : '\n'}` : '');
  return { before: join(before, beforeEndsBare), after: join(after, afterEndsBare) };
}

/* The files of session.diff's answer ({ data: [{ file, patch, additions, deletions, status }] }), entries without a
   file name left out. */
function filesOf(answer) {
  const data = answer && Array.isArray(answer.data) ? answer.data : [];
  return data.filter((f) => f && typeof f.file === 'string' && f.file).map((f) => ({
    file: f.file,
    status: STATUSES.has(f.status) ? f.status : 'modified',
    additions: Math.max(0, Number(f.additions) || 0),
    deletions: Math.max(0, Number(f.deletions) || 0),
    patch: typeof f.patch === 'string' ? f.patch : '',
  }));
}

/* { count, added, removed } of `files`. */
function totalsOf(files) {
  const list = Array.isArray(files) ? files : [];
  return { count: list.length, added: list.reduce((n, f) => n + (Number(f.additions) || 0), 0), removed: list.reduce((n, f) => n + (Number(f.deletions) || 0), 0) };
}

function nodeSqlite() {
  try { return require('node:sqlite'); } catch (_) { return null; }
}

/*
 * What `file`, OpenCode 2's database, says of conversation `id`: { first, last, users, snapshots }, the ids of its first
 * and last user messages (as session.diff's `from` and `to` take them), how many it has, and whether any of its
 * replies has a snapshot; null when the database cannot be read. `open(file)` gives a database with
 * prepare(sql).all(...args) and close(), by default node:sqlite's, read only.
 */
function turnsOf(file, id, { open } = {}) {
  if (!file || !id) return null;
  const opener = open || ((f) => {
    const sqlite = nodeSqlite();
    if (!sqlite) throw new Error('node:sqlite is not in this Node');
    return new sqlite.DatabaseSync(f, { readOnly: true });
  });
  let db = null;
  try {
    db = opener(file);
    const first = db.prepare("SELECT id FROM session_message WHERE session_id = ? AND type = 'user' ORDER BY seq ASC LIMIT 1").all(id);
    const last = db.prepare("SELECT id FROM session_message WHERE session_id = ? AND type = 'user' ORDER BY seq DESC LIMIT 1").all(id);
    const users = db.prepare("SELECT COUNT(*) AS n FROM session_message WHERE session_id = ? AND type = 'user'").all(id);
    const snapped = db.prepare("SELECT 1 AS one FROM session_message WHERE session_id = ? AND type = 'assistant' AND json_extract(data, '$.snapshot.start') IS NOT NULL LIMIT 1").all(id);
    const idOf = (rows) => (rows && rows[0] && typeof rows[0].id === 'string' ? rows[0].id : '');
    return { first: idOf(first), last: idOf(last), users: Number(users && users[0] && users[0].n) || 0, snapshots: !!(snapped && snapped.length) };
  } finally {
    try { if (db && typeof db.close === 'function') db.close(); } catch (_) { /* closed */ }
  }
}

module.exports = { FIRST, gives, repositoryOf, sidesOf, filesOf, totalsOf, turnsOf };
