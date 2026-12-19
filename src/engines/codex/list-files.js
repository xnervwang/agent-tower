// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Codex's own files in a CODEX_HOME that the session list comes from: its state database (state_<n>.sqlite and its
 * write-ahead log), its goals database (goals_<n>.sqlite and log) and the index of conversation names
 * (session_index.jsonl). The engine looks at them to know whether the list may have changed without its app-server
 * saying so: a rename in the terminal interface, a conversation archived in another window, a goal `codex exec` set.
 *
 *   stamp(home)     the size and modification time of each of those files, as one string; '' when none is there
 *   content(home)   Promise of what of them the list shows, as one string: the index's size and time, and the rows of
 *                   the databases' tables a listing's rows are made of, by the columns the list reads; null when a
 *                   database is there that cannot be read (state-db.js query)
 *
 * Codex writes its databases for more than what the list shows: an app-server repairs a conversation's record when a
 * listing or a goal read finds its file somewhere else, moves the history of older conversations into a database of
 * its own when it starts, and keeps records the list never reads. Each write gives the write-ahead log a new time, its
 * size often the same. So a new stamp() alone does not say the list changed, and content() is read to know: each
 * database's part only when that database's own files have a new size or time, else as it was last read.
 */
const fs = require('fs');
const path = require('path');
const { query, stateDbOf } = require('./state-db');

const INDEX = 'session_index.jsonl';
const FILES = /^(?:state|goals)_\d+\.sqlite(?:-wal)?$/;
/* The columns of Codex's threads table a row of the list is made of, those a given build has; long texts by their first
   CUT characters. */
const THREAD_COLUMNS = Object.freeze(['id', 'name', 'title', 'preview', 'cwd', 'source', 'thread_source', 'model', 'agent_nickname', 'agent_role',
  'archived', 'archived_at', 'is_pinned', 'thread_section_id', 'section_position', 'project_id', 'attached_thread_parent_id', 'created_at',
  'created_at_ms', 'updated_at', 'updated_at_ms', 'recency_at', 'recency_at_ms']);
const LONG = new Set(['name', 'title', 'preview']);
const CUT = 200;
/* The tables of each database the list reads, with the columns of each (null: all of them). */
const STATE_TABLES = Object.freeze({ threads: THREAD_COLUMNS, thread_read_receipts: null, thread_sections: null });
const GOALS_TABLES = Object.freeze({ thread_goals: null });

/* The size and time of file `f`, '-' when there is none. */
function fileStamp(f) {
  try { const st = fs.statSync(f); return `${st.size}:${st.mtimeMs}`; } catch (_) { return '-'; }
}

function stamp(home) {
  let names = [];
  try { names = fs.readdirSync(home).filter((n) => FILES.test(n) || n === INDEX).sort(); } catch (_) { return ''; }
  return names.map((n) => `${n}:${fileStamp(path.join(home, n))}`).join(',');
}

/* The goals database in `home`: the goals_<n>.sqlite with the highest n, or ''. */
function goalsDbOf(home) {
  let names = [];
  try { names = fs.readdirSync(home); } catch (_) { return ''; }
  const found = names.map((n) => /^goals_(\d+)\.sqlite$/.exec(n)).filter(Boolean).sort((a, b) => Number(b[1]) - Number(a[1]));
  return found.length ? path.join(home, found[0][0]) : '';
}

/* The columns read of each table of each database file, kept while the engine runs: a column a later Codex adds is read
   once the engine starts again. */
const columnsKept = new Map();
async function columnsOf(file, tables) {
  const kept = columnsKept.get(file);
  if (kept) return kept;
  const out = {};
  for (const [table, want] of Object.entries(tables)) {
    const info = await query(file, `select name from pragma_table_info('${table}')`);
    if (!info) return null;
    const have = info.map((r) => r && r.name).filter((n) => typeof n === 'string');
    const cols = want ? want.filter((c) => have.includes(c)) : have;
    if (cols.length) out[table] = cols;
  }
  columnsKept.set(file, out);
  while (columnsKept.size > 16) columnsKept.delete(columnsKept.keys().next().value);
  return out;
}

/* One query for the rows of every table read of database `file`, each row a line: the table's name and its values. */
const sqlOf = (cols) => Object.entries(cols).map(([table, list]) => `select '${table}' as t, ${list.map((c) => (LONG.has(c) ? `quote(substr("${c}", 1, ${CUT}))` : `quote("${c}")`)).join(` || ',' || `)} as v from "${table}"`)
  .join(' union all ');

/* What database `file` holds for the list, as one string; '' without the file; null when it cannot be read. Kept, null
   too, while the database and its log keep their size and time. */
const partsKept = new Map();
const reading = new Map();
async function read(file, tables) {
  const cols = await columnsOf(file, tables);
  if (!cols) return null;
  if (!Object.keys(cols).length) return '';
  const rows = await query(file, sqlOf(cols));
  if (!rows) { columnsKept.delete(file); return null; }
  return rows.map((r) => `${r.t}:${r.v}`).sort().join('\n');
}
async function partOf(file, tables) {
  if (!file) return '';
  const key = `${fileStamp(file)}|${fileStamp(`${file}-wal`)}`;
  const was = partsKept.get(file);
  if (was && was.key === key) return was.part;
  /* One reading at a time for each stamp of the file, however many ask meanwhile. */
  const run = reading.get(file);
  if (run && run.key === key) return run.part;
  const part = read(file, tables);
  reading.set(file, { key, part });
  const got = await part.finally(() => { if (reading.get(file) && reading.get(file).part === part) reading.delete(file); });
  partsKept.set(file, { key, part: got });
  while (partsKept.size > 16) partsKept.delete(partsKept.keys().next().value);
  return got;
}

async function content(home) {
  if (!home) return null;
  const [state, goals] = await Promise.all([partOf(stateDbOf(home), STATE_TABLES), partOf(goalsDbOf(home), GOALS_TABLES)]);
  if (state === null || goals === null) return null;
  return `${fileStamp(path.join(home, INDEX))}\n${state}\n--\n${goals}`;
}

module.exports = { stamp, content, goalsDbOf };
