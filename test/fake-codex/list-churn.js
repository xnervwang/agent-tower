// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * For the check of a session list that Codex's own writes do not make read again (test/parts/96zzwb-codex-list-churn.js):
 * each thread/list gives the write-ahead log of the state database in CODEX_HOME a new time, its size the same, as Codex
 * does when it writes a record while it answers a listing. The conversations it lists are those of the JSON file
 * FAKE_CODEX_CHURN_ROWS, [{ id, name, archived }], read at each listing: the archived ones when asked for those, the
 * others when not; none for a folder or a conversation's descendants.
 */
const fs = require('fs');
const path = require('path');

let at = 1797000000;

function handle(method, params, fake) {
  if (method !== 'thread/list') return false;
  const wal = path.join(process.env.CODEX_HOME || '', 'state_5.sqlite-wal');
  at += 1;
  try { fs.utimesSync(wal, at, at); } catch (_) { /* no log */ }
  if (params.ancestorThreadId || params.cwd) { fake.reply({ data: [], nextCursor: null }); return true; }
  const rows = JSON.parse(fs.readFileSync(process.env.FAKE_CODEX_CHURN_ROWS, 'utf8'));
  const data = rows.filter((r) => !!r.archived === !!params.archived).map((r) => ({ ...fake.thread(r.id, '/w'), name: r.name, updatedAt: 1797000100 }));
  fake.reply({ data, nextCursor: null });
  return true;
}

module.exports = { handle };
