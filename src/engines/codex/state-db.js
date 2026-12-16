// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Codex's state database, <CODEX_HOME>/state_<n>.sqlite (the highest n is the one in use), read without ever writing
 * it, for what the app-server does not give: when a thread was archived, its pin mark, the folder of every thread, and
 * what kind of thread each is. The session list's import, its reading of the conversations in folders below the
 * window's, and Show Status's count use it (session-list.js).
 *
 * It is read through node:sqlite where the Node running the engine has it, else the sqlite3 program, else python3's
 * sqlite3 module, each opening the file read-only; with none of them, or no database, the answer is null and the
 * callers go on without it. The query names no value from outside: a column a given Codex build lacks is left out of
 * it, and every filter is applied to the rows afterwards. A reading is kept while the database and its write-ahead log
 * keep their size and change time.
 *
 *   threadRows(home)   Promise of [{ id, cwd, archived, archivedMs, pinned, kind }] or null; `kind` is 'user', 'subagent',
 *                      'guardian' (a review of an approval request), 'other' (any other thread Codex starts) or
 *                      'background' (`codex exec`), as Codex's source column says
 *   query(file, sql)   Promise of the rows of `sql` on the SQLite database `file`, read-only in the same ways, or null;
 *                      earlier-colors.js reads VS Code's state databases with it
 */
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const COLUMNS = Object.freeze(['id', 'cwd', 'source', 'thread_source', 'archived', 'archived_at', 'is_pinned']);
const TIMEOUT_MS = 5000;
const MAX_BUFFER = 64 << 20;
/* Reads the query (argv[2]) of the database (argv[1]) read-only and prints its rows as JSON. */
const PYTHON = 'import json,sqlite3,sys,urllib.request\n'
  + 'c=sqlite3.connect("file:"+urllib.request.pathname2url(sys.argv[1])+"?mode=ro",uri=True)\n'
  + 'c.row_factory=sqlite3.Row\n'
  + 'print(json.dumps([dict(r) for r in c.execute(sys.argv[2])]))\n';

/* The state database in `home`: the state_<n>.sqlite with the highest n, or ''. */
function stateDbOf(home) {
  let names = [];
  try { names = fs.readdirSync(home); } catch (_) { return ''; }
  const found = names.map((n) => /^state_(\d+)\.sqlite$/.exec(n)).filter(Boolean).sort((a, b) => Number(b[1]) - Number(a[1]));
  return found.length ? path.join(home, found[0][0]) : '';
}

let sqlite;
function nodeSqlite() {
  if (sqlite !== undefined) return sqlite;
  const warn = process.emitWarning;
  try {
    /* Some Node versions warn that it is experimental the first time it loads; that is not the user's to see. */
    process.emitWarning = () => {};
    sqlite = require('node:sqlite');
  } catch (_) { sqlite = null; } finally { process.emitWarning = warn; }
  return sqlite;
}

const run = (program, args) => new Promise((resolve) => {
  execFile(program, args, { encoding: 'utf8', timeout: TIMEOUT_MS, maxBuffer: MAX_BUFFER, windowsHide: true }, (err, stdout) => {
    if (err) { resolve(null); return; }
    const text = String(stdout || '').trim();
    try { resolve(text ? JSON.parse(text) : []); } catch (_) { resolve(null); }
  });
});

/* The rows of `sql` on database `file`, or null when no way of reading it works. */
async function query(file, sql) {
  const lib = nodeSqlite();
  if (lib && lib.DatabaseSync) {
    let db = null;
    try {
      db = new lib.DatabaseSync(file, { readOnly: true });
      return db.prepare(sql).all().map((r) => ({ ...r }));
    } catch (_) { /* tried another way below */ } finally { try { if (db) db.close(); } catch (_) { /* closed */ } }
  }
  const viaCli = await run('sqlite3', ['-readonly', '-json', file, sql]);
  if (viaCli) return viaCli;
  for (const py of process.platform === 'win32' ? ['python', 'python3'] : ['python3', 'python']) {
    const rows = await run(py, ['-I', '-c', PYTHON, file, sql]);
    if (rows) return rows;
  }
  return null;
}

/* The kind of a thread as Codex's source and thread_source columns give it. */
function kindOf(source, threadSource) {
  if (threadSource === 'guardian_review') return 'guardian';
  if (threadSource === 'subagent') return 'subagent';
  const s = String(source || '');
  if (s.startsWith('{')) {
    try {
      const j = JSON.parse(s);
      const sub = j && (j.subagent || j.subAgent);
      if (sub) return sub.other === 'guardian' ? 'guardian' : sub.thread_spawn ? 'subagent' : 'other';
    } catch (_) { /* as below */ }
    return 'other';
  }
  return s === 'exec' ? 'background' : 'user';
}

const stamp = (file) => [file, `${file}-wal`].map((f) => { try { const st = fs.statSync(f); return `${st.size}:${st.mtimeMs}:${st.ctimeMs}`; } catch (_) { return '-'; } }).join('|');
const kept = new Map();

async function threadRows(home) {
  const file = home ? stateDbOf(home) : '';
  if (!file) return null;
  const key = stamp(file);
  const was = kept.get(file);
  if (was && was.key === key) return was.rows.map((r) => ({ ...r }));
  const info = await query(file, "select name from pragma_table_info('threads')");
  if (!info || !info.length) return null;
  const have = new Set(info.map((r) => r && r.name));
  if (!have.has('id')) return null;
  const raw = await query(file, `select ${COLUMNS.filter((c) => have.has(c)).join(', ')} from threads`);
  if (!raw) return null;
  const rows = raw.filter((r) => r && r.id).map((r) => ({
    id: String(r.id),
    cwd: String(r.cwd || ''),
    archived: !!Number(r.archived),
    /* archived_at is in seconds, as Codex writes it when it archives a thread; 0 when it is not set. */
    archivedMs: Number(r.archived_at) > 0 ? Number(r.archived_at) * 1000 : 0,
    pinned: !!Number(r.is_pinned),
    kind: kindOf(r.source, r.thread_source),
  }));
  kept.set(file, { key, rows });
  while (kept.size > 8) kept.delete(kept.keys().next().value);
  return rows.map((r) => ({ ...r }));
}

module.exports = { threadRows, stateDbOf, kindOf, query };
