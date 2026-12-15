// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
'use strict';
/*
 * Writes a stand-in of Codex's state database (<CODEX_HOME>/state_<n>.sqlite) with the threads table columns the Codex
 * engine reads (src/engines/codex/state-db.js), through python3's sqlite3 module or the sqlite3 program, whichever
 * is there. writeThreads(file, rows) adds or replaces the rows, each { id, cwd?, source?, thread_source?, archived?,
 * archived_at?, is_pinned? }, and says whether it could: a check that needs it notes that it cannot run where neither is.
 */
const { execFileSync } = require('child_process');

const CREATE = 'create table if not exists threads (id text primary key, cwd text, source text, thread_source text, archived integer, archived_at integer, is_pinned integer)';
const PYTHON = 'import json,sqlite3,sys\n'
  + 'c=sqlite3.connect(sys.argv[1])\n'
  + `c.execute("${CREATE}")\n`
  + 'for r in json.loads(sys.argv[2]):\n'
  + '    c.execute("insert or replace into threads values (?,?,?,?,?,?,?)", (r["id"], r.get("cwd", ""), r.get("source", "vscode"), r.get("thread_source"), r.get("archived", 0), r.get("archived_at"), r.get("is_pinned", 0)))\n'
  + 'c.commit()\n';

const quote = (v) => (v == null ? 'null' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);

function writeThreads(file, rows) {
  for (const py of process.platform === 'win32' ? ['python', 'python3'] : ['python3', 'python']) {
    try { execFileSync(py, ['-I', '-c', PYTHON, file, JSON.stringify(rows)], { stdio: 'ignore', timeout: 20000 }); return true; } catch (_) { /* another way */ }
  }
  const sql = [CREATE, ...rows.map((r) => `insert or replace into threads values (${[r.id, r.cwd || '', r.source || 'vscode', r.thread_source, r.archived || 0, r.archived_at, r.is_pinned || 0].map(quote).join(', ')})`)].join(';\n');
  try { execFileSync('sqlite3', [file], { input: `${sql};\n`, stdio: ['pipe', 'ignore', 'ignore'], timeout: 20000 }); return true; } catch (_) { return false; }
}

module.exports = { writeThreads };
