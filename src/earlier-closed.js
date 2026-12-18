// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Recently closed lists that the extensions Agent Tower replaces kept in a workspace, which the session list copies
 * once into the machine's history (src/closed-history.js, carryEarlier() in src/session-list.js). Nothing here writes.
 *
 *   Agent Plus         agentPlus.sessions.closed in its workspace state, [{ k, s, id, title, where, at }] newest first, `k`
 *                      being [source id, session id] as JSON. Claude Code Plus and Codex Plus hand their tabs' closings
 *                      to it in their releases that run with Agent Plus.
 *   Claude Code Plus   cce.recentClosed in its workspace state, under its id or its earlier one, [{ id, at }] with Claude
 *                      Code's session ids, from its releases with a Recently closed of its own. Such a row opened where
 *                      Claude Code opens a conversation, so its place is not known.
 *   Codex Plus         codexPlus.recentlyClosed in its workspace state, [{ thread, title, at }], from its releases with a
 *                      session list of its own; their rows opened in a tab.
 *
 * VS Code keeps an extension's workspace state as one JSON text under the extension's id, in table ItemTable of the
 * workspace's state database: state.vscdb in the workspace's storage folder, which also holds each extension's own
 * folder, so the one above Agent Tower's (`storageDir`, ExtensionContext.storageUri). It is read through
 * engines/codex/state-db.js's read-only query. In a remote window VS Code keeps the workspace state on the computer the
 * window runs on, not on the one Agent Tower runs on, so nothing is found there.
 *
 *   read(storageDir)   Promise of { entries: [{ k, at, where }], db }, newest first, one for each conversation, `k` in
 *                      the form the project records write (src/session-store.js storeKey), `db` the database read or ''
 *                      when there is none; null when the database is there and could not be read within WAIT_MS
 */
const fs = require('fs');
const path = require('path');
const { query } = require('./engines/codex/state-db');
const { storeKey } = require('./session-store');

const DB = 'state.vscdb';
/* Names no value from outside: the keys are the extensions' ids. */
const OLD = Object.freeze([
  { ext: 'xnervwang.agent-plus', key: 'agentPlus.sessions.closed', of: (c) => { try { const [s, id] = JSON.parse(c.k); return [s, id, c.where]; } catch (_) { return null; } } },
  { ext: 'xnervwang.claude-code-plus', key: 'cce.recentClosed', of: (c) => ['claude-code', c.id, ''] },
  { ext: 'xnervwang.claude-code-extras', key: 'cce.recentClosed', of: (c) => ['claude-code', c.id, ''] },
  { ext: 'xnervwang.codex-plus', key: 'codexPlus.recentlyClosed', of: (c) => ['codex', c.thread, 'tab'] },
].map((o) => Object.freeze(o)));
const SQL = `select key, value from ItemTable where key in (${OLD.map((o) => `'${o.ext}'`).filter((v, i, a) => a.indexOf(v) === i).join(', ')})`;
/* As many as any of them kept. */
const EACH_MAX = 50;
const WAIT_MS = 3000;
const ID_MAX = 200;

const isFile = (f) => { try { return fs.statSync(f).isFile(); } catch (_) { return false; } };
const usable = (v) => typeof v === 'string' && v.length > 0 && v.length <= ID_MAX && v === v.trim();

/* The closings found in `rows`, the { key, value } rows read from the database. */
function entriesOf(rows) {
  const byExt = new Map();
  for (const r of Array.isArray(rows) ? rows : []) {
    if (!r || typeof r.key !== 'string' || r.value == null) continue;
    try { byExt.set(r.key, JSON.parse(typeof r.value === 'string' ? r.value : Buffer.from(r.value).toString('utf8'))); } catch (_) { /* not JSON */ }
  }
  const best = new Map();
  for (const o of OLD) {
    const state = byExt.get(o.ext);
    const list = state && typeof state === 'object' && Array.isArray(state[o.key]) ? state[o.key] : [];
    for (const c of list.slice(0, EACH_MAX)) {
      if (!c || typeof c !== 'object' || !(Number.isFinite(c.at) && c.at > 0)) continue;
      const got = o.of(c);
      if (!got || !usable(got[0]) || !usable(got[1])) continue;
      const k = storeKey(got[0], got[1]);
      const had = best.get(k);
      if (!had || c.at > had.at) best.set(k, { k, at: c.at, where: got[2] === 'tab' || got[2] === 'sidebar' ? got[2] : '' });
    }
  }
  return [...best.values()].sort((a, b) => b.at - a.at);
}

async function readAll(storageDir) {
  if (!storageDir) return { entries: [], db: '' };
  const db = path.join(path.dirname(path.resolve(String(storageDir))), DB);
  if (!isFile(db)) return { entries: [], db: '' };
  const rows = await query(db, SQL).catch(() => null);
  if (!Array.isArray(rows)) return null;
  return { entries: entriesOf(rows), db };
}

function read(storageDir) {
  let timer = null;
  const late = new Promise((resolve) => { timer = setTimeout(() => resolve(null), WAIT_MS); if (timer.unref) timer.unref(); });
  return Promise.race([readAll(storageDir).catch(() => null), late]).finally(() => clearTimeout(timer));
}

module.exports = { read, entriesOf, OLD, DB, WAIT_MS };
