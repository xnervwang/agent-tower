// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * When the user last wrote in each OpenCode 2 conversation, from whichever program it was sent: the newest message of
 * type 'user' in OpenCode's own database that the user wrote. OpenCode records as such a message both what OpenCode
 * gives the model itself (the end of a background command, whose `metadata` names its source) and a notice an extension
 * sent (notices.js notTyped()), a wake-up's message or a notice of Agent Tower's (tower-turns.js); none of them counts,
 * and a message a supervisor relayed for the user does.
 *
 * And when its last turn ended with a reply (replies()), as a conversation open here counts it: the time its last
 * reply was completed (`time.completed` of the newest message of type 'assistant') before the newest message of type
 * 'idle', which OpenCode writes as a turn ends, whose `outcome` is not 'interrupted'. A turn the user stopped does not
 * count, nor the replies of a turn that has not ended.
 *
 * And when each conversation started (created()): `time_created` of its row in OpenCode 2's table of sessions
 * (session_v2), read by its id. A conversation whose row is not there has no start known (0); it is read again on the
 * next listing, and a start once read is kept.
 *
 * The database is read with node:sqlite, read only, through the index on (session_id, type, seq): a few of a
 * conversation's newest messages of a type, never the whole table. A conversation is read again only once its
 * `updatedAt` (session/list) has changed. Where node:sqlite is missing (Node before 22.13), the database is not
 * OpenCode 2's, or a read fails, a conversation has no such time (0), as before, and the failure is logged once per
 * database.
 */
const fs = require('fs');
const { notTyped } = require('../notices');
const { isTowerTurn } = require('./tower-turns');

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
  /* The statements on the database open now: { user, idle, reply }. */
  let stmts = null;
  /* The database it cannot read, and why, logged once. */
  let failed = '';
  /* Conversation id -> { updatedAt, at }, for the user's messages and for the replies. */
  const known = new Map();
  const knownReplies = new Map();
  /* Conversation id -> when it started, once read. */
  const started = new Map();

  function handle(file) {
    let st;
    try { st = fs.statSync(file); } catch (_) { return null; }
    const key = `${file}\0${st.ino}`;
    if (db && dbKey === key) return stmts;
    if (failed === key) return null;
    try { if (db && typeof db.close === 'function') db.close(); } catch (_) { /* closed */ }
    db = null;
    stmts = null;
    known.clear();
    knownReplies.clear();
    started.clear();
    try {
      db = open(file);
      stmts = {
        user: db.prepare(`SELECT time_created, data FROM session_message WHERE session_id = ? AND type = 'user' ORDER BY seq DESC LIMIT ${LOOK_BACK}`),
        idle: db.prepare(`SELECT seq, data FROM session_message WHERE session_id = ? AND type = 'idle' ORDER BY seq DESC LIMIT ${LOOK_BACK}`),
        reply: db.prepare("SELECT data FROM session_message WHERE session_id = ? AND type = 'assistant' AND seq < ? ORDER BY seq DESC LIMIT 1"),
        created: null,
      };
      dbKey = key;
      /* A database without that table still gives the other times. */
      try { stmts.created = db.prepare('SELECT time_created FROM session_v2 WHERE id = ?'); } catch (e) {
        log(`reading when each conversation started, from OpenCode's database, is not possible: ${(e && e.message) || e}`);
      }
      return stmts;
    } catch (e) {
      db = null;
      stmts = null;
      failed = key;
      log(`reading when the user last wrote and when the last turn ended, from OpenCode's database, is not possible: ${(e && e.message) || e}`);
      return null;
    }
  }

  const parsed = (r) => { try { const v = JSON.parse(String((r && r.data) || '')); return v && typeof v === 'object' ? v : null; } catch (_) { return null; } };

  /* When the last turn of conversation `id` that the user did not stop ended with a reply, as epoch milliseconds, or 0. */
  function newestReply(s, id) {
    for (const r of s.idle.all(id)) {
      const end = parsed(r);
      if (!end || end.outcome === 'interrupted') continue;
      const reply = parsed((s.reply.all(id, Number(r.seq)) || [])[0]);
      const at = reply && reply.time && typeof reply.time === 'object' ? Number(reply.time.completed) || 0 : 0;
      if (at > 0) return at;
    }
    return 0;
  }

  /* `rows` [{ id, updatedAt }] read with `get(stmts, id)`, through cache `kept`: Map<id, epoch ms>, a conversation read
     again only once its updatedAt changed. */
  function readAll(file, rows, kept, get) {
    const out = new Map();
    const s = file ? handle(file) : null;
    if (!s) return out;
    for (const { id, updatedAt } of rows) {
      const hit = kept.get(id);
      if (hit && hit.updatedAt === updatedAt) { if (hit.at) out.set(id, hit.at); continue; }
      let at = 0;
      try { at = get(s, id); } catch (e) {
        /* Busy while OpenCode writes: what was read before stands, and this one is read again next time. */
        if (hit && hit.at) out.set(id, hit.at);
        continue;
      }
      kept.delete(id);
      kept.set(id, { updatedAt, at });
      while (kept.size > KEPT) kept.delete(kept.keys().next().value);
      if (at) out.set(id, at);
    }
    return out;
  }

  /* The newest of `rows` (time_created, data) that the user wrote, as epoch milliseconds, or 0. */
  function newestTyped(rows) {
    for (const r of rows) {
      let v = null;
      try { v = JSON.parse(String(r.data || '')); } catch (_) { v = null; }
      if (!v || typeof v !== 'object') continue;
      if (v.metadata && typeof v.metadata === 'object' && v.metadata.source) continue;
      const text = typeof v.text === 'string' ? v.text : '';
      if (NOTE.test(text) || notTyped(text) || isTowerTurn(text)) continue;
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
      return readAll(file, rows, known, (s, id) => newestTyped(s.user.all(id)));
    },
    /* The same for when each conversation's last turn ended with a reply (see the top of this file). */
    replies(file, rows) {
      return readAll(file, rows, knownReplies, newestReply);
    },
    /* `ids` of database `file`: Map<id, epoch ms> of when those with a start known started. */
    created(file, ids) {
      const out = new Map();
      const s = file ? handle(file) : null;
      if (!s || !s.created) return out;
      for (const id of ids) {
        let at = started.get(id) || 0;
        if (!at) {
          try { at = Number(((s.created.all(id) || [])[0] || {}).time_created) || 0; } catch (_) { at = 0; }
          if (at > 0) {
            started.set(id, at);
            while (started.size > KEPT) started.delete(started.keys().next().value);
          }
        }
        if (at > 0) out.set(id, at);
      }
      return out;
    },
    close() {
      try { if (db && typeof db.close === 'function') db.close(); } catch (_) { /* closed */ }
      db = null;
      stmts = null;
      dbKey = '';
      known.clear();
      knownReplies.clear();
      started.clear();
    },
  };
}

module.exports = { createUserTimes, LOOK_BACK };
