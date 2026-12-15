// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * When the user last wrote in each OpenCode 2 conversation, from whichever program it was sent: the newest message of
 * type 'user' in OpenCode's own database that the user wrote. OpenCode records as such a message both what OpenCode
 * gives the model itself (the end of a background command, whose `metadata` names its source) and a notice an extension
 * sent (notices.js notTyped()); neither counts, and a message a supervisor relayed for the user does.
 *
 * The database is read with node:sqlite, read only, through the index on (session_id, type, seq): a few of a
 * conversation's newest user messages, never the whole table. A conversation is read again only once its `updatedAt`
 * (session/list) has changed. Where node:sqlite is missing (Node before 22.13), the database is not OpenCode 2's, or a
 * read fails, a conversation has no such time (0), as before, and the failure is logged once per database.
 */
const fs = require('fs');
const { notTyped } = require('../notices');

/* How many of a conversation's newest user messages are looked at for one the user wrote. */
const LOOK_BACK = 20;
const KEPT = 2000;
const NOTE = /^\s*<system-update>/;

function nodeSqlite() {
  try { return require('node:sqlite'); } catch (_) { return null; }
}

/*
 * opts.open(file) -> a database with prepare(sql).all(...args), or throws; by default node:sqlite's DatabaseSync, read
 * only. opts.log.
 */
function createUserTimes(opts = {}) {
  const log = opts.log || (() => {});
  const open = opts.open || ((file) => {
    const sqlite = nodeSqlite();
    if (!sqlite) throw new Error('node:sqlite is not in this Node');
    return new sqlite.DatabaseSync(file, { readOnly: true });
  });
  let db = null;
  let dbKey = '';
  let stmt = null;
  /* The database it cannot read, and why, logged once. */
  let failed = '';
  /* Conversation id -> { updatedAt, at }. */
  const known = new Map();

  function handle(file) {
    let st;
    try { st = fs.statSync(file); } catch (_) { return null; }
    const key = `${file}\0${st.ino}`;
    if (db && dbKey === key) return stmt;
    if (failed === key) return null;
    try { if (db && typeof db.close === 'function') db.close(); } catch (_) { /* closed */ }
    db = null;
    stmt = null;
    known.clear();
    try {
      db = open(file);
      stmt = db.prepare(`SELECT time_created, data FROM session_message WHERE session_id = ? AND type = 'user' ORDER BY seq DESC LIMIT ${LOOK_BACK}`);
      dbKey = key;
      return stmt;
    } catch (e) {
      db = null;
      failed = key;
      log(`reading when the user last wrote, from OpenCode's database, is not possible: ${(e && e.message) || e}`);
      return null;
    }
  }

  /* The newest of `rows` (time_created, data) that the user wrote, as epoch milliseconds, or 0. */
  function newestTyped(rows) {
    for (const r of rows) {
      let v = null;
      try { v = JSON.parse(String(r.data || '')); } catch (_) { v = null; }
      if (!v || typeof v !== 'object') continue;
      if (v.metadata && typeof v.metadata === 'object' && v.metadata.source) continue;
      const text = typeof v.text === 'string' ? v.text : '';
      if (NOTE.test(text) || notTyped(text)) continue;
      const at = Number(r.time_created) || Number(v.time && v.time.created) || 0;
      if (at > 0) return at;
    }
    return 0;
  }

  return {
    /*
     * `rows` [{ id, updatedAt }] of database `file`: Map<id, epoch ms> of those the user wrote in, read again only for a
     * conversation whose updatedAt changed.
     */
    read(file, rows) {
      const out = new Map();
      const st = file ? handle(file) : null;
      if (!st) return out;
      for (const { id, updatedAt } of rows) {
        const hit = known.get(id);
        if (hit && hit.updatedAt === updatedAt) { if (hit.at) out.set(id, hit.at); continue; }
        let at = 0;
        try { at = newestTyped(st.all(id)); } catch (e) {
          /* Busy while OpenCode writes: what was read before stands, and this one is read again next time. */
          if (hit && hit.at) out.set(id, hit.at);
          continue;
        }
        known.delete(id);
        known.set(id, { updatedAt, at });
        while (known.size > KEPT) known.delete(known.keys().next().value);
        if (at) out.set(id, at);
      }
      return out;
    },
    close() {
      try { if (db && typeof db.close === 'function') db.close(); } catch (_) { /* closed */ }
      db = null;
      stmt = null;
      dbKey = '';
      known.clear();
    },
  };
}

module.exports = { createUserTimes, LOOK_BACK };
